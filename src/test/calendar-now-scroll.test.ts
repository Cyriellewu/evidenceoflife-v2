import { describe, expect, it } from 'vitest';
import { nowScrollTop, NOW_LINE_VIEWPORT_FRACTION } from '@/components/Calendar/nowScroll';

const H = 56;
describe('nowScrollTop', () => {
  it('puts the real current hour in view, e.g. the 1pm line at 1pm', () => {
    const top = nowScrollTop(new Date(2026, 3, 8, 13, 0), H, 600);
    const linePx = 13 * H;
    expect(linePx - top).toBe(Math.round(600 * NOW_LINE_VIEWPORT_FRACTION));
    expect(linePx).toBeGreaterThanOrEqual(top);
    expect(linePx).toBeLessThan(top + 600);
  });
  it('is not pinned to a 6am start: at 2am the 2am line is still visible', () => {
    const top = nowScrollTop(new Date(2026, 3, 8, 2, 30), H, 600);
    const linePx = 2.5 * H;
    expect(linePx).toBeGreaterThanOrEqual(top);
    expect(linePx).toBeLessThan(top + 600);
  });
  it('never scrolls above the top', () => {
    expect(nowScrollTop(new Date(2026, 3, 8, 0, 5), H, 600)).toBe(0);
  });
});
