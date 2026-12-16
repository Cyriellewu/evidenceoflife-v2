// Plan shows the next few deadlines at a glance (no tap needed). Pure helpers
// plus a TEMPORARY dev-only variant switch so the owner can compare three looks.
import { differenceInCalendarDays, format, parseISO } from 'date-fns';

export type UpcomingVariant = 'a' | 'b' | 'c';

function readParam(): string | null {
  try {
    return typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('upcoming');
  } catch {
    return null;
  }
}

const RAW = readParam();
/** Read once at module load (like the stress fixture) so in-app navigation keeps it. Default a. */
export const UPCOMING_VARIANT: UpcomingVariant = RAW === 'b' || RAW === 'c' ? RAW : 'a';
/** The public demo seeds sample deadlines only when the switch is present, so the
 *  "Nothing due" empty-state e2e keeps its meaning. Drop with the switch. */
export const UPCOMING_DEMO_SEED: boolean = RAW === 'a' || RAW === 'b' || RAW === 'c';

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

/** Open, dated, non-habit deadlines, nearest (or most overdue) first. Reuses the dues already loaded. */
export function pickUpcoming(dues: DueLike[], max = 3): GlanceDue[] {
  return dues
    .filter((d): d is DueLike & { due_date: string } => !!d.due_date && !d.is_completed && d.habit_category === null)
    .sort((a, b) => a.due_date.localeCompare(b.due_date))
    .slice(0, max)
    .map(d => ({ id: d.id, title: d.title, due_date: d.due_date }));
}

export function daysUntil(dueDate: string, now: Date): number {
  return differenceInCalendarDays(parseISO(dueDate), now);
}

const WEEKDAY_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

/** "today", "tomorrow", "Fri · in 3 days", "Apr 20"; overdue reads "yesterday" / "2 days ago". */
export function relativeDue(dueDate: string, now: Date, lang: string, short = false): { text: string; overdue: boolean } {
  const zh = lang === 'zh';
  const due = parseISO(dueDate);
  const n = differenceInCalendarDays(due, now);
  if (n < 0) {
    const k = -n;
    return { text: zh ? (k === 1 ? '昨天' : `逾期${k}天`) : (k === 1 ? 'yesterday' : `${k} days ago`), overdue: true };
  }
  if (n === 0) return { text: zh ? '今天' : 'today', overdue: false };
  if (n === 1) return { text: zh ? '明天' : 'tomorrow', overdue: false };
  if (n <= 6) {
    const wd = zh ? WEEKDAY_ZH[due.getDay()] : format(due, 'EEE');
    if (short) return { text: wd, overdue: false };
    return { text: zh ? `${wd} · ${n}天后` : `${wd} · in ${n} days`, overdue: false };
  }
  return { text: zh ? format(due, 'M月d日') : format(due, 'MMM d'), overdue: false };
}
