import { describe, expect, it } from 'vitest';
import {
  FLICK_MIN_PX, resolveSwipe, stepMonth, stepViewMode, SWIPE_MIN_PX, viewSlideDirection, VIEW_ORDER,
} from '@/lib/calendarSwipe';

describe('resolveSwipe', () => {
  it('recognises a long sideways drag as left or right', () => {
    expect(resolveSwipe(-120, 10, 300, 'x')).toBe('left');
    expect(resolveSwipe(120, -10, 300, 'x')).toBe('right');
  });

  it('recognises a long vertical drag as up or down', () => {
    expect(resolveSwipe(5, -140, 300, 'y')).toBe('up');
    expect(resolveSwipe(-5, 140, 300, 'y')).toBe('down');
  });

  it('ignores a drag on the other axis', () => {
    expect(resolveSwipe(-200, 5, 300, 'y')).toBeNull();
    expect(resolveSwipe(5, 200, 300, 'x')).toBeNull();
  });

  it('ignores diagonal drags that do not clearly favour one axis', () => {
    expect(resolveSwipe(-100, 90, 300, 'x')).toBeNull();
  });

  it('ignores short, slow drags (taps and scroll jitter)', () => {
    expect(resolveSwipe(-(FLICK_MIN_PX - 1), 0, 20, 'x')).toBeNull();
    expect(resolveSwipe(-(SWIPE_MIN_PX - 8), 0, 600, 'x')).toBeNull();
  });

  it('accepts a short but fast flick', () => {
    expect(resolveSwipe(-(SWIPE_MIN_PX - 8), 0, 60, 'x')).toBe('left');
  });
});

describe('stepViewMode', () => {
  it('moves left to the next view and right to the previous one', () => {
    expect(stepViewMode('day', 'left')).toBe('week');
    expect(stepViewMode('week', 'left')).toBe('month');
    expect(stepViewMode('month', 'right')).toBe('week');
    expect(stepViewMode('week', 'right')).toBe('day');
  });

  it('clamps at both ends instead of wrapping', () => {
    expect(stepViewMode('day', 'right')).toBe('day');
    expect(stepViewMode(VIEW_ORDER[VIEW_ORDER.length - 1], 'left')).toBe(VIEW_ORDER[VIEW_ORDER.length - 1]);
  });

  it('ignores vertical swipes', () => {
    expect(stepViewMode('week', 'up')).toBe('week');
  });
});

describe('stepMonth', () => {
  it('swipe up is the next month, swipe down the previous one', () => {
    const d = new Date(2026, 3, 8);
    expect(stepMonth(d, 'up')).toEqual(new Date(2026, 4, 8));
    expect(stepMonth(d, 'down')).toEqual(new Date(2026, 2, 8));
  });

  it('crosses year boundaries and clamps short months', () => {
    expect(stepMonth(new Date(2026, 11, 15), 'up').getFullYear()).toBe(2027);
    expect(stepMonth(new Date(2026, 0, 31), 'up')).toEqual(new Date(2026, 1, 28));
  });

  it('leaves the date alone for sideways swipes', () => {
    const d = new Date(2026, 3, 8);
    expect(stepMonth(d, 'left')).toBe(d);
  });
});

describe('viewSlideDirection', () => {
  it('slides in from the right when moving forward along the switcher', () => {
    expect(viewSlideDirection('day', 'month')).toBe('next');
    expect(viewSlideDirection('month', 'day')).toBe('prev');
  });
});
