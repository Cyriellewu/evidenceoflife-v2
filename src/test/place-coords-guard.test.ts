import { describe, it, expect } from 'vitest';
import { resolvePlaceCoords } from '@/hooks/usePlaces';

const old = { lat: 40.7, lng: -74.0 };

describe('resolvePlaceCoords', () => {
  it('accepts a small correction within the snap radius', () => {
    const near = { lat: 40.70020, lng: -74.0 }; // ~22 m
    expect(resolvePlaceCoords(old, near)).toEqual(near);
  });
  it('keeps the old pin when re-saved from across town', () => {
    expect(resolvePlaceCoords(old, { lat: 40.75, lng: -73.95 })).toEqual(old);
  });
});
