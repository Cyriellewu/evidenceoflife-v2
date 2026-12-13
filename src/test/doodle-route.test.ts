import { describe, expect, it } from 'vitest';
import { wobblePath, wobbleSegment } from '@/lib/doodleRoute';

const a = { lat: 40.7, lng: -74.0 };
const b = { lat: 40.8, lng: -73.9 };

describe('wobbleSegment', () => {
  it('keeps both endpoints exactly and samples the requested count', () => {
    const pts = wobbleSegment(a, b, 3, 16);
    expect(pts).toHaveLength(17);
    expect(pts[0]).toEqual(a);
    expect(pts[16]).toEqual(b);
  });

  it('is deterministic per seed and differs between seeds', () => {
    expect(wobbleSegment(a, b, 2)).toEqual(wobbleSegment(a, b, 2));
    expect(wobbleSegment(a, b, 2)).not.toEqual(wobbleSegment(a, b, 3));
  });

  it('bows to opposite sides for even and odd seeds, and stays near the straight line', () => {
    const len = Math.hypot(b.lat - a.lat, (b.lng - a.lng) * Math.cos(40.75 * Math.PI / 180));
    const cross = (p: { lat: number; lng: number }) => (b.lng - a.lng) * (p.lat - a.lat) - (b.lat - a.lat) * (p.lng - a.lng);
    const even = wobbleSegment(a, b, 0)[8];
    const odd = wobbleSegment(a, b, 1)[8];
    expect(Math.sign(cross(even))).toBe(-Math.sign(cross(odd)));
    for (const p of wobbleSegment(a, b, 4)) {
      const dist = Math.abs(cross(p)) / Math.hypot(b.lng - a.lng, b.lat - a.lat);
      expect(dist).toBeLessThan(len * 0.2);
    }
  });

  it('returns the two points for a zero-length segment', () => {
    expect(wobbleSegment(a, a, 1)).toEqual([a, a]);
  });
});

describe('wobblePath', () => {
  it('joins segments without duplicating shared stops', () => {
    const c = { lat: 40.9, lng: -74.1 };
    const pts = wobblePath([a, b, c], 10);
    expect(pts).toHaveLength(21);
    expect(pts[0]).toEqual(a);
    expect(pts[10]).toEqual(b);
    expect(pts[20]).toEqual(c);
  });
});

import { dayRouteLine, dedupeNearby } from '@/lib/doodleRoute';

describe('dayRouteLine', () => {
  it('merges standing-still jitter so it cannot pile up into scribbles', () => {
    const jitter = Array.from({ length: 12 }, (_, i) => ({ lat: 40.7 + (i % 2) * 0.00005, lng: -74 + (i % 3) * 0.00004 }));
    expect(dedupeNearby(jitter)).toHaveLength(1);
    expect(dayRouteLine(jitter)).toEqual([]);
  });
  it('wobbles a short path between distinct places and keeps its endpoints', () => {
    const line = dayRouteLine([a, b]);
    expect(line.length).toBeGreaterThan(2);
    expect(line[0]).toEqual(a);
    expect(line[line.length - 1]).toEqual(b);
  });
  it('leaves a dense recorded track as recorded', () => {
    const track = Array.from({ length: 60 }, (_, i) => ({ lat: 40 + i * 0.001, lng: -74 + i * 0.001 }));
    expect(dayRouteLine(track)).toEqual(track);
  });
});
