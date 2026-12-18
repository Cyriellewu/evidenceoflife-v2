import { format } from 'date-fns';

/** The public demo is pinned to this day: all demo data lives on it, and it counts as "today" there. */
export const DEMO_DAY_STR = '2026-04-08';

/** Noon on the demo day (noon keeps the local calendar day stable across time zones). */
export const demoAnchorDate = (): Date => new Date(`${DEMO_DAY_STR}T12:00:00`);

/** The day that counts as "today": the demo's pinned day in the public demo, the real date otherwise. */
export function anchoredToday(demo: boolean, now: Date = new Date()): Date {
  return demo ? demoAnchorDate() : now;
}

/** `anchoredToday` as yyyy-MM-dd. */
export const anchoredTodayStr = (demo: boolean, now: Date = new Date()): string => format(anchoredToday(demo, now), 'yyyy-MM-dd');
