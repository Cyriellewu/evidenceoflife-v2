import { describe, expect, it } from 'vitest';
import { fractionAt, paneSwipeFraction, snapFraction, snapIndex, thumbAt } from '@/lib/segmentSnap';

describe('snapIndex', () => {
  it('snaps to the nearest segment when released slowly', () => {
    expect(snapIndex(10, 100, 0, 3)).toBe(0);
    expect(snapIndex(60, 100, 0, 3)).toBe(1);
    expect(snapIndex(149, 100, 0, 3)).toBe(1);
    expect(snapIndex(151, 100, 0, 3)).toBe(2);
  });
  it('lets a flick carry past the halfway point', () => {
    expect(snapIndex(30, 100, 0.6, 3)).toBe(1);
    expect(snapIndex(170, 100, -0.6, 3)).toBe(1);
  });
  it('clamps to the ends', () => {
    expect(snapIndex(-80, 100, -1, 3)).toBe(0);
    expect(snapIndex(900, 100, 1, 3)).toBe(2);
    expect(snapIndex(50, 0, 0, 3)).toBe(0);
  });
});

describe('unequal segments', () => {
  const lefts = [2, 60, 140];
  const widths = [56, 78, 50];
  it('maps a finger position to a fractional index and back to a thumb rect', () => {
    expect(fractionAt(0, lefts, widths)).toBe(0);
    expect(fractionAt(999, lefts, widths)).toBe(2);
    const f = fractionAt(99, lefts, widths); // center of segment 1
    expect(f).toBeCloseTo(1, 5);
    const mid = thumbAt(0.5, lefts, widths);
    expect(mid.x).toBeCloseTo(31, 5);
    expect(mid.w).toBeCloseTo(67, 5);
    expect(thumbAt(2, lefts, widths)).toEqual({ x: 140, w: 50 });
  });
  it('projects velocity in segment units and clamps', () => {
    expect(snapFraction(0.4, 0, 3)).toBe(0);
    expect(snapFraction(0.4, 0.005, 3)).toBe(1);
    expect(snapFraction(1.9, 0.01, 3)).toBe(2);
  });
});

describe('paneSwipeFraction', () => {
  it('moves the thumb opposite to the finger, proportional to the swipe', () => {
    expect(paneSwipeFraction(1, -195, 390, 3)).toBeCloseTo(1.5, 5);
    expect(paneSwipeFraction(1, 195, 390, 3)).toBeCloseTo(0.5, 5);
    expect(paneSwipeFraction(0, 300, 390, 3)).toBe(0);
    expect(paneSwipeFraction(2, -300, 390, 3)).toBe(2);
  });
});
