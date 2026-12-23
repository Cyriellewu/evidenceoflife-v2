// Plan shows the next few deadlines at a glance (no tap needed). Pure helpers over the
// dues Index already loaded; no query of its own.
import { differenceInCalendarDays, format, parseISO } from 'date-fns';

export const GLANCE_MAX = 3;

export interface GlanceDue {
  id: string;
  title: string;
  due_date: string;
}

interface DueLike {
  id: string;
  title: string;
  due_date: string | null;
  is_completed: boolean;
  habit_category: string | null;
}

/** Open, dated, non-habit deadlines, nearest (or most overdue) first. */
export function pickUpcoming(dues: DueLike[]): GlanceDue[] {
  return dues
    .filter((d): d is DueLike & { due_date: string } => !!d.due_date && !d.is_completed && d.habit_category === null)
    .sort((a, b) => a.due_date.localeCompare(b.due_date))
    .map(d => ({ id: d.id, title: d.title, due_date: d.due_date }));
}

/** yyyy-MM-dd days that carry an open deadline (the week strip flags them). */
export function dueDayKeys(dues: GlanceDue[]): Set<string> {
  return new Set(dues.map(d => d.due_date.slice(0, 10)));
}

/**
 * Open deadlines on or after today, grouped by yyyy-MM-dd (titles in order), for the Calendar month wall.
 * Overdue ones are left out on purpose: the month wall looks back at memories, and an old flag on a past
 * day would read as clutter; overdue items are already surfaced by Plan and the due notifications.
 */
export function dueTitlesByDay(dues: GlanceDue[], now: Date): Map<string, string[]> {
  const today = format(now, 'yyyy-MM-dd');
  const map = new Map<string, string[]>();
  for (const d of dues) {
    const key = d.due_date.slice(0, 10);
    if (key < today) continue;
    map.set(key, [...(map.get(key) ?? []), d.title]);
  }
  return map;
}

const fill = (text: string, vars: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));

/**
 * One date word per deadline: "today", "tomorrow", "Fri", "Apr 20"; overdue reads "yesterday" / "2 days ago".
 * Never weekday plus "in N days" (owner: the date said twice, "这样写好乱").
 */
export function relativeDue(dueDate: string, now: Date, t: (key: string) => string): { text: string; overdue: boolean } {
  const due = parseISO(dueDate);
  const n = differenceInCalendarDays(due, now);
  if (n < 0) return { text: n === -1 ? t('upcoming.yesterday') : fill(t('upcoming.daysAgo'), { n: -n }), overdue: true };
  if (n === 0) return { text: t('upcoming.today'), overdue: false };
  if (n === 1) return { text: t('upcoming.tomorrow'), overdue: false };
  if (n <= 6) return { text: t(`upcoming.wd.${due.getDay()}`), overdue: false };
  return { text: fill(t('upcoming.monthDay'), { mon: format(due, 'MMM'), m: due.getMonth() + 1, d: due.getDate() }), overdue: false };
}

export { fill as fillUpcoming };
