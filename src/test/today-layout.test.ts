import { describe, expect, it } from 'vitest';
import { DEFAULT_TODAY_LAYOUT, getTodayLayout } from '@/lib/todayLayout';

describe('getTodayLayout (?todayLayout=column|grid|scatter owner comparison)', () => {
  it('reads column, grid or scatter from the query, any case', () => {
    expect(getTodayLayout('?todayLayout=column')).toBe('column');
    expect(getTodayLayout('?todayLayout=GRID')).toBe('grid');
    expect(getTodayLayout('?fixture=stress&todayLayout=scatter')).toBe('scatter');
  });

  it('defaults to the tidy column', () => {
    expect(DEFAULT_TODAY_LAYOUT).toBe('column');
    expect(getTodayLayout('')).toBe('column');
    expect(getTodayLayout('?todayLayout=masonry')).toBe('column');
  });
});
