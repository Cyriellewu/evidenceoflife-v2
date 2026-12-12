import { describe, expect, it, vi } from 'vitest';

vi.mock('leaflet', () => ({ default: {} }));
vi.mock('leaflet/dist/leaflet.css', () => ({}));

import { groupStops, stopPinWidth } from '@/components/views/DayRouteSheet';

const A = { lat: 40.8, lng: -73.96 };
const B = { lat: 40.75, lng: -73.99 }; // ~5 km away

describe('groupStops', () => {
  it('labels separate places with their own number', () => {
    expect(groupStops([A, B]).map(g => g.label)).toEqual(['1', '2']);
  });

  it('shows every stop number at a shared spot', () => {
    expect(groupStops([B, A, A]).map(g => g.label)).toEqual(['1', '2·3']);
  });

  it('does not hide a return visit behind a range', () => {
    // 1 and 3 at A, 2 elsewhere: a "1–3" range would wrongly include 2.
    expect(groupStops([A, B, A]).map(g => g.label)).toEqual(['1·3', '2']);
  });

  it('collapses long runs', () => {
    expect(groupStops([B, A, A, A, A, A])[1].label).toBe('2–6');
    expect(groupStops([A, B, A, A, B, A])[0].label).toBe('1·3+2');
  });
});

describe('stopPinWidth', () => {
  it('grows with the label so grouped pins never clip', () => {
    expect(stopPinWidth('2')).toBe(24);
    expect(stopPinWidth('2·3')).toBeGreaterThan(stopPinWidth('2'));
    expect(stopPinWidth('1·3+2')).toBeGreaterThanOrEqual(12 + 5 * 7);
  });
});
