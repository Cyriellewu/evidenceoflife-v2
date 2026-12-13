import { describe, expect, it } from 'vitest';
import { filterValidCoordinates, isValidCoordinate, planCityFit } from '@/lib/mapFit';

const NYC = { lat: 40.7128, lng: -74.006 };
const size = { width: 360, height: 300 };

describe('coordinate filter', () => {
  it('rejects null, NaN, out-of-range and (0, 0)', () => {
    expect(isValidCoordinate(NYC.lat, NYC.lng)).toBe(true);
    expect(isValidCoordinate(0, 0)).toBe(false);
    expect(isValidCoordinate(null, -74)).toBe(false);
    expect(isValidCoordinate(Number.NaN, -74)).toBe(false);
    expect(isValidCoordinate(91, 10)).toBe(false);
    expect(isValidCoordinate(10, 181)).toBe(false);
    expect(isValidCoordinate(0, 12)).toBe(true); // on the equator is fine
  });
  it('drops invalid points and keeps the rest', () => {
    expect(filterValidCoordinates([NYC, { lat: 0, lng: 0 }, { lat: Number.NaN, lng: 1 }])).toEqual([NYC]);
  });
});

describe('planCityFit', () => {
  it('waits while the container has no size', () => {
    expect(planCityFit([NYC], { width: 0, height: 300 })).toEqual({ kind: 'wait' });
    expect(planCityFit([NYC], { width: 360, height: 0 })).toEqual({ kind: 'wait' });
  });
  it('ignores a (0, 0) point instead of stretching the bounds to the Atlantic', () => {
    const plan = planCityFit([NYC, { lat: 0, lng: 0 }, { lat: 40.73, lng: -73.99 }], size);
    expect(plan).toEqual({ kind: 'bounds', south: 40.7128, west: -74.006, north: 40.73, east: -73.99 });
  });
  it('centres a single valid point', () => {
    expect(planCityFit([NYC, { lat: 0, lng: 0 }], size)).toEqual({ kind: 'center', ...NYC, zoom: 15 });
  });
  it('falls back to the city centre when nothing is valid, and to none without one', () => {
    expect(planCityFit([{ lat: 0, lng: 0 }], size, NYC)).toEqual({ kind: 'center', ...NYC, zoom: 13 });
    expect(planCityFit([], size, { lat: 0, lng: 0 })).toEqual({ kind: 'none' });
    expect(planCityFit([], size)).toEqual({ kind: 'none' });
  });
});
