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
