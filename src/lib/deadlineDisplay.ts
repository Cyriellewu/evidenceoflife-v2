import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import { fillUpcoming, relativeDue } from '@/lib/upcomingGlance';

export type DeadlineBucket = 'overdue' | 'today' | 'week' | 'later' | 'none';

export function deadlineBucket(dueDate: string | null, now: Date = new Date()): DeadlineBucket {
  if (!dueDate) return 'none';
  const days = differenceInCalendarDays(parseISO(dueDate), now);
  if (days < 0) return 'overdue'; // a past calendar day, same rule as the Plan glance
  if (days === 0) return 'today';
  if (days <= 7) return 'week';
  return 'later';
}

/**
 * The one date word for a deadline row, from the Plan dues strip formatter
 * ("today", "tomorrow", "Fri", "Apr 20", "yesterday"). Older past dates are just
 * the date: no "due 3 days ago" (no-shame rule). A timed deadline today adds its 24h time;
 * `withTime: 'always'` (the opened deadline) adds it on any day ("Fri · 21:00").
 * Never a countdown ("1d 12h left").
 */
export function deadlineDateWord(
  dueDate: string,
  now: Date,
  t: (key: string) => string,
  { withTime = 'today' }: { withTime?: 'today' | 'always' } = {},
): string {
  const due = parseISO(dueDate);
  const days = differenceInCalendarDays(due, now);
  const word = days < -1
    ? fillUpcoming(t('upcoming.monthDay'), { mon: format(due, 'MMM'), m: due.getMonth() + 1, d: due.getDate() })
    : relativeDue(dueDate, now, t).text;
  // Date-only deadlines, and the whole-day markers 00:00 / 23:59, have no time to show.
  const time = dueDate.length > 10 ? format(due, 'HH:mm') : null;
  const showTime = time && time !== '23:59' && time !== '00:00' && (withTime === 'always' || days === 0);
  return showTime ? `${word} · ${time}` : word;
}
