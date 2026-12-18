import { afterEach, describe, expect, it } from 'vitest';
import { haversineKm } from '@/lib/lifeGlobe';
import {
  JOURNEY_DAY_KEY, JOURNEY_DWELL_MS, JOURNEY_START_MS, bearingDeg, buildJourney, greatCirclePoints, handDrawnArc,
  journeyFrame, journeyLabel, journeyPlayedToday, journeyTotalMs, journeyVisitsFromCities, legDurationMs, markJourneyPlayed,
  partialPath, pathPosition,
} from '@/lib/globeJourney';

const SEA = { lat: 47.6, lng: -122.3 };
const TYO = { lat: 35.68, lng: 139.69 };
const v = (cityName: string, date: string, lat = 0, lng = 0) => ({ cityName, lat, lng, date });

describe('buildJourney', () => {
  it('orders visits chronologically regardless of input order', () => {
    const j = buildJourney([v('B', '2026-05-01', 1, 1), v('A', '2026-01-10', 2, 2), v('C', '2026-09-03', 3, 3)]);
    expect(j.map((s) => s.cityName)).toEqual(['A', 'B', 'C']);
    expect(j[0]).toEqual({ cityName: 'A', lat: 2, lng: 2, firstAt: '2026-01-10' });
  });

  it('collapses consecutive visits to the same city, keeping the first date', () => {
    const j = buildJourney([v('Seattle', '2026-03-02'), v('seattle ', '2026-03-09'), v('Tokyo', '2026-04-01'), v('Seattle', '2026-06-01')]);
    expect(j.map((s) => s.cityName)).toEqual(['Seattle', 'Tokyo', 'Seattle']);
    expect(j[0].firstAt).toBe('2026-03-02');
  });

  it('drops visits with no usable date, name or coordinates', () => {
    const j = buildJourney([v('A', ''), v('', '2026-01-01'), v('B', 'soon'), { cityName: 'C', lat: NaN, lng: 0, date: '2026-01-01' }, v('D', '2026-02-01')]);
    expect(j.map((s) => s.cityName)).toEqual(['D']);
  });

  it('caps the number of legs by even sampling, keeping first and last', () => {
    const visits = Array.from({ length: 40 }, (_, i) => v(`City${i}`, `2025-${String((i % 12) + 1).padStart(2, '0')}-01`.replace('2025', String(2020 + Math.floor(i / 12)))));
    const j = buildJourney(visits);
    expect(j.length).toBe(13); // 12 legs
    expect(j[0].cityName).toBe('City0');
    expect(j[j.length - 1].cityName).toBe('City39');
    const dates = j.map((s) => s.firstAt);
    expect([...dates].sort()).toEqual(dates);
    expect(buildJourney(visits, 4).length).toBe(5);
  });

  it('leaves short journeys alone', () => {
    expect(buildJourney([v('A', '2026-01-01'), v('B', '2026-02-01')])).toHaveLength(2);
    expect(buildJourney([])).toEqual([]);
  });
});

describe('journeyVisitsFromCities', () => {
  it('flattens visit dates per city under the displayed name', () => {
    const out = journeyVisitsFromCities([
      { cityName: 'Seattle', centerLat: 1, centerLng: 2, places: [{ visitDetails: [{ date: '2026-01-01' }, { date: '2026-02-01' }] }, { visitDetails: [{ date: '2026-03-01' }] }] },
      { cityName: 'Reno', centerLat: 0, centerLng: 0, places: [{ visitDetails: [{ date: '2026-01-05' }] }] },
    ]);
    expect(out).toHaveLength(4);
    expect(out.filter((x) => x.cityName === 'Seattle' && x.lat === 1 && x.lng === 2)).toHaveLength(3);
  });
});

describe('journeyLabel', () => {
  it('formats month, year and city in English and Chinese', () => {
    expect(journeyLabel('2026-03-15', 'Seattle', 'en')).toBe('Mar 2026 · Seattle');
    expect(journeyLabel('2026-03-15', '西雅图', 'zh')).toBe('2026年3月 · 西雅图');
    expect(journeyLabel('2026-12-31T23:30:00Z', 'Tokyo', 'zh-CN')).toBe('2026年12月 · Tokyo');
  });
  it('does not shift the month with the time zone (first of month)', () => {
    expect(journeyLabel('2026-01-01', 'A', 'en')).toBe('Jan 2026 · A');
  });
  it('falls back to the city name for an unparseable date', () => {
    expect(journeyLabel('later', 'Oslo', 'en')).toBe('Oslo');
  });
});

describe('great-circle helpers', () => {
  it('starts and ends on the endpoints and stays on the circle (never shorter hops than direct)', () => {
    const pts = greatCirclePoints(SEA, TYO, 48);
    expect(pts).toHaveLength(49);
    expect(pts[0][0]).toBeCloseTo(SEA.lng, 5);
    expect(pts[0][1]).toBeCloseTo(SEA.lat, 5);
    expect(pts[48][1]).toBeCloseTo(TYO.lat, 5);
    // Seattle to Tokyo bows north of the straight lat line (great circle via the Aleutians).
    expect(Math.max(...pts.map((p) => p[1]))).toBeGreaterThan(50);
    const total = pts.slice(1).reduce((s, p, i) => s + haversineKm(pts[i][1], pts[i][0], p[1], p[0]), 0);
    expect(total).toBeCloseTo(haversineKm(SEA.lat, SEA.lng, TYO.lat, TYO.lng), -1);
  });

  it('unwraps longitudes across the antimeridian (no 360 degree jump)', () => {
    const pts = greatCirclePoints(SEA, TYO, 48);
    for (let i = 1; i < pts.length; i++) expect(Math.abs(pts[i][0] - pts[i - 1][0])).toBeLessThan(20);
    expect(pts[48][0]).toBeCloseTo(139.69 - 360, 1);
  });

  it('handles identical and antipodal points without NaN', () => {
    for (const pts of [greatCirclePoints(SEA, SEA, 8), greatCirclePoints({ lat: 0, lng: 0 }, { lat: 0, lng: 180 }, 8)]) {
      expect(pts.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
    }
  });

  it('computes compass bearings', () => {
    expect(bearingDeg({ lat: 0, lng: 0 }, { lat: 10, lng: 0 })).toBeCloseTo(0, 5);
    expect(bearingDeg({ lat: 0, lng: 0 }, { lat: 0, lng: 10 })).toBeCloseTo(90, 5);
    expect(bearingDeg({ lat: 0, lng: 0 }, { lat: -10, lng: 0 })).toBeCloseTo(180, 5);
    expect(bearingDeg({ lat: 0, lng: 0 }, { lat: 0, lng: -10 })).toBeCloseTo(270, 5);
  });

  it('hand-drawn arc keeps its endpoints, wobbles deterministically, and differs per seed', () => {
    const a = handDrawnArc(SEA, TYO, 1);
    const clean = greatCirclePoints(SEA, TYO, 48);
    expect(a[0]).toEqual(clean[0]);
    expect(a[48]).toEqual(clean[48]);
    expect(a).toEqual(handDrawnArc(SEA, TYO, 1));
    expect(a).not.toEqual(handDrawnArc(SEA, TYO, 2));
    expect(a.some((p, i) => p[1] !== clean[i][1])).toBe(true);
    expect(a.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
  });

  it('partialPath and pathPosition follow progress', () => {
    const line: Array<[number, number]> = [[0, 0], [10, 0], [20, 0]];
    expect(partialPath(line, 0)).toEqual([[0, 0], [0, 0]]);
    expect(partialPath(line, 0.25)).toEqual([[0, 0], [5, 0]]);
    expect(partialPath(line, 1)).toEqual([[0, 0], [10, 0], [20, 0]]);
    const p = pathPosition(line, 0.75);
    expect(p.lng).toBeCloseTo(15);
    expect(p.bearing).toBeCloseTo(90);
  });
});

describe('journey timeline', () => {
  const durations = [1200, 1800];
  it('holds at the first city, flies each leg in order, then finishes', () => {
    expect(journeyFrame(durations, 0)).toMatchObject({ leg: -1, labelStop: 0, atStop: 0, done: false });
    const mid = journeyFrame(durations, JOURNEY_START_MS + 600);
    expect(mid).toMatchObject({ leg: 0, done: false, atStop: null });
    expect(mid.t).toBeCloseTo(0.5, 5);
    const arrived = journeyFrame(durations, JOURNEY_START_MS + 1200 + 100);
    expect(arrived).toMatchObject({ leg: 0, t: 1, labelStop: 1, atStop: 1 });
    const second = journeyFrame(durations, JOURNEY_START_MS + 1200 + JOURNEY_DWELL_MS + 10);
    expect(second.leg).toBe(1);
    expect(second.labelStop).toBe(1); // previous label lingers briefly
    expect(journeyFrame(durations, JOURNEY_START_MS + 1200 + JOURNEY_DWELL_MS + 1000).labelStop).toBeNull();
    const total = journeyTotalMs(durations);
    expect(journeyFrame(durations, total - 1).done).toBe(false);
    expect(journeyFrame(durations, total).done).toBe(true);
  });

  it('keeps every flight within 1.0-1.5 s and the whole 12-leg trip under 24 s', () => {
    expect(legDurationMs(0)).toBe(1000);
    expect(legDurationMs(1e6)).toBe(1500);
    const total = journeyTotalMs(Array.from({ length: 12 }, () => legDurationMs(1e6)));
    expect(total).toBeLessThan(24_000);
  });
});

describe('once-per-day auto-play memory', () => {
  afterEach(() => localStorage.clear());
  it('remembers the day and forgets on the next one', () => {
    const d1 = new Date(2026, 5, 1, 9);
    expect(journeyPlayedToday(d1)).toBe(false);
    markJourneyPlayed(d1);
    expect(localStorage.getItem(JOURNEY_DAY_KEY)).toBe('2026-06-01');
    expect(journeyPlayedToday(new Date(2026, 5, 1, 23))).toBe(true);
    expect(journeyPlayedToday(new Date(2026, 5, 2, 0, 5))).toBe(false);
  });
  it('survives storage that throws', () => {
    const orig = Storage.prototype.getItem;
    const origSet = Storage.prototype.setItem;
    Storage.prototype.getItem = () => { throw new Error('blocked'); };
    Storage.prototype.setItem = () => { throw new Error('blocked'); };
    try {
      expect(journeyPlayedToday()).toBe(false);
      expect(() => markJourneyPlayed()).not.toThrow();
    } finally { Storage.prototype.getItem = orig; Storage.prototype.setItem = origSet; }
  });
});
