import { describe, expect, it } from 'vitest';
import { format } from 'date-fns';
import { monthGridBounds, orderWeekdayLabels, weekdayColumn, weekEndOf, weekStartOf, WEEK_STARTS_ON } from '@/lib/weekStart';
import { rangeBounds } from '@/lib/rangeRoute';
import { formatLongDate, formatWeekRange } from '@/lib/timeFormat';
import { blockHeightPx, MIN_BLOCK_PX, titleLinesThatFit, visualMinutes } from '@/components/Calendar/blockFit';

const key = (d: Date) => format(d, 'yyyy-MM-dd');

// pm audit #2: the Day strip and Revisit started weeks on Monday, Calendar on Sunday.
describe('one week start', () => {
  it('is Monday', () => {
    expect(WEEK_STARTS_ON).toBe(1);
  });

  it('puts Wed Apr 8 2026 in the week Mon Apr 6 – Sun Apr 12, like Revisit', () => {
    const wed = new Date(2026, 3, 8, 15);
    expect(key(weekStartOf(wed))).toBe('2026-04-06');
    expect(key(weekEndOf(wed))).toBe('2026-04-12');
    expect(rangeBounds('week', '2026-04-08')).toEqual({ start: '2026-04-06', end: '2026-04-12' });
  });

  it('keeps a Sunday in the week that started the Monday before', () => {
    expect(key(weekStartOf(new Date(2026, 3, 12)))).toBe('2026-04-06');
    expect(rangeBounds('week', '2026-04-12').start).toBe('2026-04-06');
  });

  it('starts the April 2026 month grid on Monday Mar 30 and ends it on Sunday May 3', () => {
    const { start, end } = monthGridBounds(new Date(2026, 3, 15));
    expect(key(start)).toBe('2026-03-30');
    expect(start.getDay()).toBe(1);
    expect(key(end)).toBe('2026-05-03');
    expect(end.getDay()).toBe(0);
  });

  it('orders weekday labels and columns Monday first', () => {
    expect(orderWeekdayLabels(['S', 'M', 'T', 'W', 'T', 'F', 'S']).join('')).toBe('MTWTFSS');
    expect(orderWeekdayLabels(['日', '一', '二', '三', '四', '五', '六'])[0]).toBe('一');
    expect(weekdayColumn(new Date(2026, 3, 6))).toBe(0); // Monday
    expect(weekdayColumn(new Date(2026, 3, 12))).toBe(6); // Sunday
  });
});

// pm audit #12: Calendar Day / Week headings printed "April 8, 2026" on zh pages.
describe('Calendar headings', () => {
  it('writes the day heading in the page language with one weekday form', () => {
    const d = new Date(2026, 3, 8);
    expect(formatLongDate(d, 'zh')).toBe('2026年4月8日 周三');
    expect(formatLongDate(d, 'en')).toBe('Wed, April 8, 2026');
  });

  it('writes the week range in the page language', () => {
    expect(formatWeekRange(new Date(2026, 3, 6), new Date(2026, 3, 12), 'zh')).toBe('2026年4月6日 – 12日');
    expect(formatWeekRange(new Date(2026, 3, 6), new Date(2026, 3, 12), 'en')).toBe('Apr 6 – 12, 2026');
    expect(formatWeekRange(new Date(2026, 2, 30), new Date(2026, 3, 5), 'zh')).toBe('2026年3月30日 – 4月5日');
    expect(formatWeekRange(new Date(2026, 2, 30), new Date(2026, 3, 5), 'en')).toBe('Mar 30 – Apr 5, 2026');
    expect(formatWeekRange(new Date(2026, 11, 28), new Date(2027, 0, 3), 'en')).toBe('Dec 28, 2026 – Jan 3, 2027');
  });
});

// pm audit #6: Calendar blocks cut titles to "Morning r…" / "Stopp…".
describe('Calendar block fit', () => {
  it('never draws a block shorter than two title lines, and lays it out at that height', () => {
    expect(blockHeightPx(0, 72)).toBe(MIN_BLOCK_PX);
    expect(blockHeightPx(60, 72)).toBe(72);
    expect(visualMinutes(0, 72)).toBeCloseTo((MIN_BLOCK_PX / 72) * 60);
    expect(visualMinutes(90, 72)).toBe(90);
  });

  it('wraps the title over the lines that fit', () => {
    expect(titleLinesThatFit(MIN_BLOCK_PX, 17.5)).toBe(2);
    expect(titleLinesThatFit(72, 17.25, 18)).toBe(2);
    expect(titleLinesThatFit(144, 17.25, 18)).toBe(6);
    expect(titleLinesThatFit(10, 17.25)).toBe(1);
  });
});
