import { endOfMonth, endOfWeek, startOfMonth, startOfWeek } from 'date-fns';

/**
 * The one first day of the week for every screen: the Day week strip, Revisit,
 * Calendar Month / Week / Year and the Profile heatmap. Monday, as the Day strip
 * and Revisit already used (pm audit #2: Calendar started on Sunday, so "this
 * week" meant two different ranges in one app).
 */
export const WEEK_STARTS_ON = 1 as const;

export const WEEK_OPTIONS = { weekStartsOn: WEEK_STARTS_ON } as const;

/** First day (00:00) of the week holding `date`. */
export const weekStartOf = (date: Date): Date => startOfWeek(date, WEEK_OPTIONS);

/** Last day (23:59:59.999) of the week holding `date`. */
export const weekEndOf = (date: Date): Date => endOfWeek(date, WEEK_OPTIONS);

/** First and last day shown by a month grid: whole weeks around the month. */
export function monthGridBounds(date: Date): { start: Date; end: Date } {
  return { start: weekStartOf(startOfMonth(date)), end: weekEndOf(endOfMonth(date)) };
}

/** `Date.getDay()` values (0 = Sunday) in the order a week row shows them. */
export const WEEKDAY_ORDER: readonly number[] = Array.from({ length: 7 }, (_, i) => (i + WEEK_STARTS_ON) % 7);

/** Column (0-6) of `date` in a week row. */
export const weekdayColumn = (date: Date): number => (date.getDay() - WEEK_STARTS_ON + 7) % 7;

/** Reorder a Sunday-first list of seven weekday labels to the app's week order. */
export function orderWeekdayLabels<T>(sundayFirst: readonly T[]): T[] {
  return WEEKDAY_ORDER.map((d) => sundayFirst[d]);
}
