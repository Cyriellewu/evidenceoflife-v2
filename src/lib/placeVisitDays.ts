/**
 * A place page's visits as days: one row per date (several moments on one day
 * are one row), newest first, optionally grouped by month. Pure; display only.
 */
export interface PlaceVisitLike {
  date: string;
  photos: string[];
  text?: string;
  momentId?: string;
}

export interface VisitDay {
  date: string;
  /** Short titles of that day's moments here, in saved order, without repeats. */
  titles: string[];
  /** That day's photos here, without repeats. */
  photos: string[];
}

export interface VisitMonth {
  /** "2026-12"; '' for undated. */
  key: string;
  days: VisitDay[];
}

/** This many days or more get month headings; fewer read fine as one list. */
export const MONTH_GROUP_MIN_DAYS = 7;

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_EN_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function ymd(date: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date ?? '');
  return match ? { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) } : null;
}

export function groupVisitDays(visits: readonly PlaceVisitLike[], titleOf: (text: string) => string): VisitDay[] {
  const byDate = new Map<string, VisitDay>();
  for (const visit of visits) {
    const date = visit.date || '';
    const day = byDate.get(date) ?? { date, titles: [], photos: [] };
    const title = visit.text ? titleOf(visit.text).trim() : '';
    if (title && !day.titles.includes(title)) day.titles.push(title);
    for (const photo of visit.photos) if (!day.photos.includes(photo)) day.photos.push(photo);
    byDate.set(date, day);
  }
  // Newest first; undated last.
  return [...byDate.values()].sort((a, b) => (!a.date ? 1 : !b.date ? -1 : b.date.localeCompare(a.date)));
}

export function groupVisitMonths(days: readonly VisitDay[]): VisitMonth[] {
  const months: VisitMonth[] = [];
  for (const day of days) {
    const key = day.date.slice(0, 7);
    const last = months[months.length - 1];
    if (last && last.key === key) last.days.push(day); else months.push({ key, days: [day] });
  }
  return months;
}

/** "December 2026" / "2026年12月". */
export function formatMonthHeading(key: string, lang: string): string {
  const p = ymd(`${key}-01`);
  if (!p) return lang === 'zh' ? '未标日期' : 'Undated';
  return lang === 'zh' ? `${p.y}年${p.m}月` : `${MONTHS_EN_LONG[p.m - 1]} ${p.y}`;
}

/** Row date: "Dec 25" (year added when it is not `currentYear`), or just "25" under a month heading. zh: "12月25日" / "25日". */
export function formatVisitDay(date: string, lang: string, opts: { underMonth?: boolean; currentYear?: number } = {}): string {
  const p = ymd(date);
  if (!p) return lang === 'zh' ? '未标日期' : 'Undated';
  if (opts.underMonth) return lang === 'zh' ? `${p.d}日` : String(p.d);
  const year = opts.currentYear ?? new Date().getFullYear();
  if (lang === 'zh') return p.y === year ? `${p.m}月${p.d}日` : `${p.y}年${p.m}月${p.d}日`;
  return `${MONTHS_EN[p.m - 1]} ${p.d}${p.y === year ? '' : `, ${p.y}`}`;
}

/** "Mar 2025 – Dec 2026", or one month when first and last share it. zh: "2025年3月 – 2026年12月". */
export function formatVisitSpan(first: string | null, last: string | null, lang: string): string {
  const a = first ? ymd(first) : null;
  const b = last ? ymd(last) : null;
  const one = (p: { y: number; m: number }) => (lang === 'zh' ? `${p.y}年${p.m}月` : `${MONTHS_EN[p.m - 1]} ${p.y}`);
  if (!a && !b) return '';
  if (!a || !b) return one((a ?? b)!);
  if (a.y === b.y && a.m === b.m) return one(a);
  return `${one(a)} – ${one(b)}`;
}
