import { describe, expect, it } from 'vitest';
import {
  collectTravelStamps, latestStamps, stampInkFor, stampTiltFor, STAMP_INKS,
  travelSourcesFromCities, travelSourcesFromMoments, type TravelSource,
} from '@/lib/travelStamps';
import type { Moment } from '@/types';

const src = (id: string, name: string, country: string | null, dates: string[], lat?: number, lng?: number): TravelSource =>
  ({ id, name, country, visitDates: dates, lat, lng });

describe('collectTravelStamps', () => {
  it('dedupes the same city and keeps its earliest date and all visits', () => {
    const out = collectTravelStamps([
      src('a', 'Paris', 'France', ['2025-06-03', '2025-06-04']),
      src('b', ' paris ', 'France', ['2024-02-01']),
    ]);
    expect(out.cities).toHaveLength(1);
    expect(out.cities[0]).toMatchObject({ id: 'a', city: 'Paris', firstVisit: '2024-02-01', visitCount: 3 });
  });

  it('groups cities by country, counting cities, with the first visit of any of them', () => {
    const out = collectTravelStamps([
      src('1', 'Tokyo', 'Japan', ['2025-03-10']),
      src('2', 'Kyoto', 'Japan', ['2025-03-15']),
      src('3', 'Lyon', 'France', ['2024-09-01']),
    ]);
    expect(out.countries.map((c) => [c.code, c.cityCount, c.firstVisit])).toEqual([
      ['FR', 1, '2024-09-01'],
      ['JP', 2, '2025-03-10'],
    ]);
  });

  it('treats English, Chinese and code spellings of a country as one', () => {
    const out = collectTravelStamps([
      src('1', 'Tokyo', 'Japan', ['2025-01-01']),
      src('2', '大阪', '日本', ['2025-02-01']),
      src('3', 'Nara', 'JP', ['2025-03-01']),
    ]);
    expect(out.countries).toHaveLength(1);
    expect(out.countries[0].cityCount).toBe(3);
  });

  it('keeps a city with no country but counts it in no country; falls back to coordinates', () => {
    const out = collectTravelStamps([
      src('1', 'Somewhere', null, ['2025-01-01']),
      src('2', 'Paris', null, ['2025-02-01'], 48.85, 2.35),
    ]);
    expect(out.cities.map((c) => c.city)).toEqual(['Somewhere', 'Paris']);
    expect(out.countries.map((c) => c.code)).toEqual(['FR']);
  });

  it('sorts oldest first, undated last, and skips nameless rows', () => {
    const out = collectTravelStamps([
      src('1', 'Late', 'France', ['2026-01-01']),
      src('2', 'Undated', 'France', []),
      src('3', 'Early', 'France', ['2020-05-05T10:00:00Z']),
      src('4', '  ', 'France', ['2019-01-01']),
    ]);
    expect(out.cities.map((c) => c.city)).toEqual(['Early', 'Late', 'Undated']);
    expect(out.cities[0].firstVisit).toBe('2020-05-05');
    expect(out.cities[2].firstVisit).toBeNull();
    expect(latestStamps(out, 2).map((c) => c.city)).toEqual(['Undated', 'Late']);
  });

  it('empty in, empty out', () => {
    expect(collectTravelStamps([])).toEqual({ countries: [], cities: [] });
  });
});

describe('adapters and look', () => {
  it('reads dates from the visits of every place in a saved city', () => {
    const out = travelSourcesFromCities([
      { id: 'c1', name: 'Rome', country: 'Italy', lat: 41.9, lng: 12.5, places: [{ visits: [{ date: '2025-05-02' }] }, { visits: [{ date: '2025-05-01' }, { date: '2025-05-03' }] }] },
    ]);
    expect(out[0].visitDates).toHaveLength(3);
    expect(collectTravelStamps(out).cities[0]).toMatchObject({ firstVisit: '2025-05-01', visitCount: 3 });
  });

  it('groups nearby moment locations into one town', () => {
    const m = (id: string, date: string, name: string, lat: number, lng: number) => ({ id, date, location: { name, lat, lng } }) as unknown as Moment;
    const out = travelSourcesFromMoments([
      m('1', '2026-04-08', 'Cafe, Springfield', 40.0, -90.0),
      m('2', '2026-04-06', 'Park, Springfield', 40.01, -90.01),
      m('3', '2026-04-07', 'Pier, Elsewhere', 10, 10),
    ]);
    expect(out.filter((s) => s.name === 'Springfield')).toHaveLength(1);
    expect(out.find((s) => s.name === 'Springfield')?.visitDates).toHaveLength(2);
  });

  it('ink and tilt are deterministic, from the fixed set, and never flat', () => {
    for (const n of ['Paris', 'paris', '东京', 'x', '']) {
      expect(stampInkFor(n)).toBe(stampInkFor(n));
      expect(STAMP_INKS).toContain(stampInkFor(n));
      const t = stampTiltFor(n);
      expect(t).not.toBe(0);
      expect(Math.abs(t)).toBeLessThanOrEqual(6);
    }
    expect(stampTiltFor('Paris')).toBe(stampTiltFor('PARIS'));
  });
});

// Owner (2026-12-21): "my cities" in the stamp album had an "unknown" stamp while the
// Map's city list was right. A saved city row named "Unknown" (a reverse geocode that
// failed when the place was saved) went into the album verbatim; the list never uses
// that name and names the places by their neighbours instead.
describe('placeholder city rows ("Unknown") in the album', () => {
  const place = (name: string, lat: number, lng: number, dates: string[]) => ({ name, lat, lng, visits: dates.map((date) => ({ date })) });
  const row = (id: string, name: string, country: string | null, lat: number, lng: number, places: ReturnType<typeof place>[]) =>
    ({ id, name, country, lat, lng, places });

  it('folds an "Unknown" row into the saved city it sits in, like the Map list', () => {
    const out = collectTravelStamps(travelSourcesFromCities([
      row('ny', 'New York', 'United States', 40.7128, -74.006, [place('Joe Coffee', 40.73, -73.99, ['2026-04-02'])]),
      row('u1', 'Unknown', null, 40.75, -73.98, [place('Bryant Park', 40.7536, -73.9832, ['2026-04-05', '2026-04-06'])]),
    ]));
    expect(out.cities.map((c) => c.city)).toEqual(['New York']);
    expect(out.cities[0].visitCount).toBe(3);
    expect(out.countries).toHaveLength(1);
  });

  it('names a lone "Unknown" / "未知" row from its places, and drops one nothing can name', () => {
    const out = collectTravelStamps(travelSourcesFromCities([
      row('u1', 'Unknown', null, 38.94, -119.97, [place('Heavenly Village Coffee, South Lake Tahoe', 38.95, -119.94, ['2026-04-10'])]),
      row('u2', '未知', null, 0.5, -30, [place('Somewhere at sea', 0.5, -30, ['2026-04-11'])]),
      row('u3', 'unknown', null, 0, 0, [place('No coordinate', 0, 0, ['2026-04-12'])]),
    ]));
    expect(out.cities.map((c) => c.city)).toEqual(['South Lake Tahoe']);
    expect(out.cities.some((c) => /unknown|未知/i.test(c.city))).toBe(false);
  });

  it('never makes an "Unknown" stamp from any source', () => {
    const out = collectTravelStamps([
      { id: 'a', name: 'Unknown', visitDates: ['2026-01-01'] },
      { id: 'b', name: ' 未知 ', visitDates: ['2026-01-02'] },
      { id: 'c', name: 'Paris', country: 'France', visitDates: ['2026-01-03'] },
    ]);
    expect(out.cities.map((c) => c.city)).toEqual(['Paris']);
  });
});
