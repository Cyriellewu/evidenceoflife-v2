/**
 * The one period set every page switches by: Week / Month / Year, plus Day only
 * where a single day makes sense (Calendar, Day route). No Quarter anywhere.
 */
export type Period = 'day' | 'week' | 'month' | 'year';

export const PERIODS: readonly Exclude<Period, 'day'>[] = ['week', 'month', 'year'];
export const PERIODS_WITH_DAY: readonly Period[] = ['day', 'week', 'month', 'year'];

export const PERIOD_LABEL: Record<Period, { en: string; zh: string }> = {
  day: { en: 'Day', zh: '日' },
  week: { en: 'Week', zh: '周' },
  month: { en: 'Month', zh: '月' },
  year: { en: 'Year', zh: '年' },
};
