import { format } from 'date-fns';

/**
 * The one place that decides how a clock time and a short date read.
 * Times are 24-hour ("06:45", "18:05") and dates are short ("Tue, Apr 7" / "4月7日 周二")
 * on every screen, so the same moment never looks like two different ones.
 */

const WEEKDAYS_CN = ['日', '一', '二', '三', '四', '五', '六'];

const two = (n: number) => String(n).padStart(2, '0');

/** "06:45" for a Date. */
export function formatClockTime(date: Date): string {
  return `${two(date.getHours())}:${two(date.getMinutes())}`;
}

/** "06:45" for a wall-clock hour and minute (wraps past midnight). */
export function formatClockHM(hour: number, minute: number): string {
  const total = (((hour * 60 + minute) % 1440) + 1440) % 1440;
  return `${two(Math.floor(total / 60))}:${two(total % 60)}`;
}

/** "Tue, Apr 7" (en) or "4月7日 周二" (zh). */
export function formatShortDate(date: Date, lang: string = 'en'): string {
  if (lang === 'zh') return `${date.getMonth() + 1}月${date.getDate()}日 周${WEEKDAYS_CN[date.getDay()]}`;
  return format(date, 'EEE, MMM d');
}

/** Short date for a "yyyy-MM-dd" key; returns the key unchanged if it is not one. */
export function formatShortDateKey(key: string, lang: string = 'en'): string {
  const [y, m, d] = key.split('-').map(Number);
  if (!y || !m || !d) return key;
  return formatShortDate(new Date(y, m - 1, d), lang);
}

/** "Wed, April 8, 2026" (en) or "2026年4月8日 周三" (zh): a day heading (Calendar Day). */
export function formatLongDate(date: Date, lang: string = 'en'): string {
  if (lang === 'zh') return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 周${WEEKDAYS_CN[date.getDay()]}`;
  return format(date, 'EEE, MMMM d, yyyy');
}

/** "Apr 6 – 12, 2026" / "Mar 30 – Apr 5, 2026" (en) or "2026年4月6日 – 12日" / "2026年3月30日 – 4月5日" (zh). */
export function formatWeekRange(start: Date, end: Date, lang: string = 'en'): string {
  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  if (lang === 'zh') {
    const head = `${start.getFullYear()}年${start.getMonth() + 1}月${start.getDate()}日`;
    const tail = start.getFullYear() !== end.getFullYear()
      ? `${end.getFullYear()}年${end.getMonth() + 1}月${end.getDate()}日`
      : sameMonth ? `${end.getDate()}日` : `${end.getMonth() + 1}月${end.getDate()}日`;
    return `${head} – ${tail}`;
  }
  if (start.getFullYear() !== end.getFullYear()) return `${format(start, 'MMM d, yyyy')} – ${format(end, 'MMM d, yyyy')}`;
  return `${format(start, 'MMM d')} – ${format(end, sameMonth ? 'd, yyyy' : 'MMM d, yyyy')}`;
}

/**
 * A moment's date or timestamp as a short date. A bare "yyyy-MM-dd" is a local
 * calendar day: `new Date('2026-03-05')` is UTC midnight, which reads as the day
 * before anywhere west of UTC, so keys go through the local-date path.
 */
export function formatShortDateValue(value: string, lang: string = 'en'): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return formatShortDateKey(value, lang);
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) return value;
  return formatShortDate(parsed, lang);
}
