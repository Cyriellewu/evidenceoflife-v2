import { describe, expect, it } from 'vitest';
import {
  MAX_RANGE_DOTS,
  rangeBounds,
  rangeLabel,
  rangeMapData,
  shiftRange,
  stopsByDay,
  summarizeRange,
} from '@/lib/rangeRoute';
import type { Moment } from '@/types';

let n = 0;
/** A moment on local day `date` at local `hh:mm`, at lat/lng. */
function m(date: string, hh: number, mm: number, place: string, lat: number, lng: number, extra: Partial<Moment> = {}): Moment {
  const [y, mo, d] = date.split('-').map(Number);
  return {
    id: `m${n++}`,
    date,
    text: place,
    createdAt: new Date(y, mo - 1, d, hh, mm).toISOString(),
    location: { name: place, lat, lng },
    ...extra,
  } as unknown as Moment;
}

describe('rangeBounds', () => {
  it('month: first to last day, including leap February', () => {
    expect(rangeBounds('month', '2026-04-17')).toEqual({ start: '2026-04-01', end: '2026-04-30' });
    expect(rangeBounds('month', '2026-02-10')).toEqual({ start: '2026-02-01', end: '2026-02-28' });
    expect(rangeBounds('month', '2028-02-10')).toEqual({ start: '2028-02-01', end: '2028-02-29' });
  });
  it('week: Monday to Sunday, across a month and a year edge', () => {
    expect(rangeBounds('week', '2026-04-08')).toEqual({ start: '2026-04-06', end: '2026-04-12' });
    expect(rangeBounds('week', '2026-04-12')).toEqual({ start: '2026-04-06', end: '2026-04-12' });
    expect(rangeBounds('week', '2026-04-06')).toEqual({ start: '2026-04-06', end: '2026-04-12' });
    expect(rangeBounds('week', '2026-12-31')).toEqual({ start: '2026-12-28', end: '2027-01-03' });
  });
  it('year: January 1 to December 31', () => {
    expect(rangeBounds('year', '2026-08-08')).toEqual({ start: '2026-01-01', end: '2026-12-31' });
  });
});

describe('shiftRange', () => {
  it('moves by one period and rolls over the year', () => {
    expect(shiftRange('month', '2026-01-15', -1)).toBe('2025-12-01');
    expect(shiftRange('month', '2026-12-15', 1)).toBe('2027-01-01');
    expect(shiftRange('week', '2026-04-08', -1)).toBe('2026-03-30');
    expect(shiftRange('week', '2026-12-30', 1)).toBe('2027-01-04');
    expect(shiftRange('year', '2026-06-01', -1)).toBe('2025-01-01');
  });
});

describe('rangeLabel', () => {
  const name = (y: number, mo: number) => `${y}/${mo}`;
  it('names the period in both languages', () => {
    expect(rangeLabel('week', '2026-04-08', false, name)).toBe('Apr 6 – 12');
    expect(rangeLabel('week', '2026-04-30', false, name)).toBe('Apr 27 – May 3');
    expect(rangeLabel('week', '2026-04-08', true, name)).toBe('4月6日–12日');
    expect(rangeLabel('year', '2026-05-01', false, name)).toBe('2026');
    expect(rangeLabel('month', '2026-05-09', false, name)).toBe('2026/5');
  });
});

describe('stopsByDay', () => {
  const moments = [
    m('2026-03-31', 23, 0, 'Before', 1, 1),
    m('2026-04-01', 9, 0, 'First', 2, 2),
    m('2026-04-10', 18, 0, 'Late', 3, 3),
    m('2026-04-10', 8, 0, 'Early', 4, 4),
    m('2026-04-30', 12, 0, 'Last', 5, 5),
    m('2026-05-01', 0, 5, 'After', 6, 6),
    { ...m('2026-04-12', 10, 0, 'No place', 0, 0), location: undefined } as Moment,
  ];

  it('keeps only the range, days ascending, stops in time order', () => {
    const days = stopsByDay(moments, '2026-04-01', '2026-04-30');
    expect(days.map(d => d.day)).toEqual(['2026-04-01', '2026-04-10', '2026-04-30']);
    expect(days[1].stops.map(s => s.place)).toEqual(['Early', 'Late']);
  });

  it('a week is seven days; a year spans months', () => {
    const w = rangeBounds('week', '2026-04-10');
    expect(stopsByDay(moments, w.start, w.end).flatMap(d => d.stops).map(s => s.place)).toEqual(['Early', 'Late']);
    const y = rangeBounds('year', '2026-04-15');
    expect(stopsByDay(moments, y.start, y.end).flatMap(d => d.stops)).toHaveLength(6);
  });

  it('uses the moment\'s local day, not the UTC day of its timestamp', () => {
    // 23:30 local on Apr 30 is already May 1 in UTC for any zone east of UTC-0.5; the day is still Apr 30.
    const late = m('2026-04-30', 23, 30, 'Night', 7, 7, { createdAt: '2026-05-01T05:30:00.000Z' });
    const days = stopsByDay([late], '2026-04-01', '2026-04-30');
    expect(days).toHaveLength(1);
    expect(days[0].day).toBe('2026-04-30');
    expect(stopsByDay([late], '2026-05-01', '2026-05-31')).toEqual([]);
  });

  it('skips non-finite coordinates and an empty range', () => {
    expect(stopsByDay([m('2026-04-02', 9, 0, 'Bad', NaN, 1)], '2026-04-01', '2026-04-30')).toEqual([]);
    expect(stopsByDay([], '2026-04-01', '2026-04-30')).toEqual([]);
  });
});

describe('summarizeRange', () => {
  const days = stopsByDay([
    m('2026-04-01', 9, 0, 'Corner Cafe, Reno', 39.5, -119.8),
    m('2026-04-01', 13, 0, 'Library, Reno', 39.6, -119.8),
    m('2026-04-05', 9, 5, 'Corner Cafe, Reno', 39.5001, -119.8001),
    m('2026-04-05', 9, 40, 'Corner Cafe, Reno', 39.5, -119.8),
    m('2026-04-20', 10, 0, 'Marina, Dubai', 25.08, 55.14),
  ], '2026-04-01', '2026-04-30');
  const s = summarizeRange(days);

  it('counts distinct places and days out', () => {
    expect(s.places).toBe(3);
    expect(s.days).toBe(3);
  });
  it('most visited counts distinct days, not stops', () => {
    expect(s.top).toMatchObject({ name: 'Corner Cafe, Reno', days: 2 });
  });
  it('farthest is measured from the most visited place', () => {
    expect(s.farthest?.name).toBe('Marina, Dubai');
    expect(s.farthest!.km).toBeGreaterThan(10000);
  });
  it('reads towns from place names', () => {
    expect(s.cities).toBe(2);
  });
  it('has no most-visited place when nothing repeats, and no farthest within 1 km', () => {
    const one = summarizeRange(stopsByDay([m('2026-04-01', 9, 0, 'Only', 1, 1)], '2026-04-01', '2026-04-30'));
    expect(one.top).toBeNull();
    expect(one.farthest).toBeNull();
    expect(one.cities).toBe(0);
    const empty = summarizeRange([]);
    expect(empty).toMatchObject({ places: 0, days: 0, top: null, farthest: null });
  });
});

describe('rangeMapData', () => {
  it('draws one line per day with two or more places, fainter earlier, never joining days', () => {
    const days = stopsByDay([
      m('2026-04-01', 9, 0, 'A', 10, 10), m('2026-04-01', 10, 0, 'B', 10.1, 10.1),
      m('2026-04-02', 9, 0, 'C', 11, 11),
      m('2026-04-03', 9, 0, 'D', 12, 12), m('2026-04-03', 10, 0, 'E', 12.1, 12.1),
      m('2026-04-04', 9, 0, 'F', 13, 13), m('2026-04-04', 10, 0, 'G', 13.1, 13.1),
    ], '2026-04-01', '2026-04-30');
    const { lines, dots } = rangeMapData(days);
    expect(lines.map(l => l.day)).toEqual(['2026-04-01', '2026-04-03', '2026-04-04']);
    expect(lines[0].opacity).toBeLessThan(lines[1].opacity);
    expect(lines[1].opacity).toBeLessThan(lines[2].opacity);
    // Day 1's line stays on day 1's places.
    expect(Math.max(...lines[0].pts.map(p => p.lat))).toBeLessThan(10.5);
    expect(dots).toHaveLength(7);
  });

  it('caps the pins for a year of moments', () => {
    const many = Array.from({ length: MAX_RANGE_DOTS + 60 }, (_, i) => m('2026-06-01', 8, i % 60, `P${i}`, 10 + i * 0.01, 20));
    const { dots } = rangeMapData(stopsByDay(many, '2026-01-01', '2026-12-31'));
    expect(dots).toHaveLength(MAX_RANGE_DOTS);
  });
});
