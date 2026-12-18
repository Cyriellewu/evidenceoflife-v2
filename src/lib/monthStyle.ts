/**
 * Which look the Calendar month wall uses for a day's photos. Temporary: read
 * once from `?monthStyle=a|b|c` so the owner can compare the three, then cached
 * (in-app navigation drops the query string).
 *
 * - `a` (default): the photo is the day. The cover fills a small tile, the date
 *   sits on a paper corner of it, more photos peek out as print edges behind,
 *   and the picked day is one hand-drawn loop around the whole tile.
 * - `b`: a stack of up to three tiny prints under the circled date.
 * - `c`: ink only. Dates with small hand-drawn dots in activity colours and
 *   photo corners on a photo day; the photos live on the day page below.
 */
export type MonthStyle = 'a' | 'b' | 'c';

export const DEFAULT_MONTH_STYLE: MonthStyle = 'a';

export function parseMonthStyle(raw: string | null | undefined): MonthStyle {
  const v = (raw ?? '').trim().toLowerCase();
  return v === 'a' || v === 'b' || v === 'c' ? v : DEFAULT_MONTH_STYLE;
}

let cached: MonthStyle | null = null;

export function getMonthStyle(): MonthStyle {
  if (cached) return cached;
  let raw: string | null = null;
  try {
    raw = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('monthStyle');
  } catch {
    raw = null;
  }
  cached = parseMonthStyle(raw);
  return cached;
}

/** Tests only: forget the cached value so the next read sees the URL again. */
export function resetMonthStyleForTests(): void {
  cached = null;
}
