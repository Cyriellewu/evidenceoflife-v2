/**
 * Small holiday decorations (owner, 2026-12: "at Christmas and the small
 * holidays, add little decorations"). Pure date logic plus the preference and
 * preview switches; the drawings live in `src/components/HolidayDecor.tsx`.
 *
 * Everything is local-date based and offline: the lunar holidays come from a
 * short table (2026–2030), never a network lookup. Outside the table they are
 * simply not decorated.
 */

export type HolidayId =
  | 'christmas'
  | 'newYear'
  | 'lunarNewYear'
  | 'valentine'
  | 'halloween'
  | 'thanksgiving'
  | 'midAutumn';

/** Spring Festival (正月初一), local date, 2026–2030. */
const LUNAR_NEW_YEAR: Record<number, [month: number, day: number]> = {
  2026: [2, 17],
  2027: [2, 6],
  2028: [1, 26],
  2029: [2, 13],
  2030: [2, 3],
};

/** Mid-Autumn Festival (八月十五), local date, 2026–2030. */
const MID_AUTUMN: Record<number, [month: number, day: number]> = {
  2026: [9, 25],
  2027: [9, 15],
  2028: [10, 3],
  2029: [9, 22],
  2030: [9, 12],
};

const DAY_MS = 86_400_000;

/** Whole local days from a to b (DST-safe: both pinned to local noon). */
function dayDiff(a: Date, b: Date): number {
  const na = new Date(a.getFullYear(), a.getMonth(), a.getDate(), 12);
  const nb = new Date(b.getFullYear(), b.getMonth(), b.getDate(), 12);
  return Math.round((nb.getTime() - na.getTime()) / DAY_MS);
}

/** US Thanksgiving: the fourth Thursday of November. Returns the day of month. */
export function thanksgivingDay(year: number): number {
  const firstWeekday = new Date(year, 10, 1).getDay(); // 0 = Sunday
  const firstThursday = 1 + ((4 - firstWeekday + 7) % 7);
  return firstThursday + 21;
}

/**
 * The holiday a local date falls in, or null. Windows:
 * - Christmas: Dec 20–26
 * - New Year: Dec 31 and Jan 1
 * - Lunar New Year: the eve through 初五 (day −1 to +4), from the table
 * - Valentine's Day: Feb 14 (a Lunar New Year window wins if both apply)
 * - Halloween: Oct 31
 * - Thanksgiving (US): the fourth Thursday of November
 * - Mid-Autumn: the day itself, from the table
 */
export function holidayFor(date: Date): HolidayId | null {
  if (Number.isNaN(date.getTime())) return null;
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();

  if ((m === 12 && d === 31) || (m === 1 && d === 1)) return 'newYear';
  if (m === 12 && d >= 20 && d <= 26) return 'christmas';

  const lny = LUNAR_NEW_YEAR[y];
  if (lny) {
    const offset = dayDiff(new Date(y, lny[0] - 1, lny[1]), date);
    if (offset >= -1 && offset <= 4) return 'lunarNewYear';
  }
  if (m === 2 && d === 14) return 'valentine';
  if (m === 10 && d === 31) return 'halloween';
  if (m === 11 && d === thanksgivingDay(y)) return 'thanksgiving';

  const ma = MID_AUTUMN[y];
  if (ma && m === ma[0] && d === ma[1]) return 'midAutumn';
  return null;
}

/** One language per label (never mixed). Used on the Recap postmark and as the drawings' title. */
export const HOLIDAY_LABELS: Record<HolidayId, { en: string; zh: string }> = {
  christmas: { en: 'Merry Christmas', zh: '圣诞快乐' },
  newYear: { en: 'Happy New Year', zh: '新年快乐' },
  lunarNewYear: { en: 'Lunar New Year', zh: '新春快乐' },
  valentine: { en: "Valentine's Day", zh: '情人节' },
  halloween: { en: 'Halloween', zh: '万圣节' },
  thanksgiving: { en: 'Thanksgiving', zh: '感恩节' },
  midAutumn: { en: 'Mid-Autumn', zh: '中秋快乐' },
};

export function holidayLabel(id: HolidayId, lang: string): string {
  return lang === 'zh' ? HOLIDAY_LABELS[id].zh : HOLIDAY_LABELS[id].en;
}

/** Winter holidays get snow on the artwork in variant c; the rest get their motif tucked in the corner. */
export function isSnowyHoliday(id: HolidayId): boolean {
  return id === 'christmas' || id === 'newYear';
}

/**
 * Which look, so the owner can choose: `?holiday=a|b|c` (default `a`).
 * - `a`: one small motif (holly sprig, lantern, ...) written beside the month.
 * - `b`: a string of lights (or lanterns, hearts, ...) along the artwork's top edge.
 * - `c`: a holiday postmark on the Recap plus snow (or the motif) on the artwork.
 * `?holiday=off` hides everything for that visit.
 */
export type HolidayVariant = 'a' | 'b' | 'c';
export const DEFAULT_HOLIDAY_VARIANT: HolidayVariant = 'a';

export interface HolidayParams {
  /** null when the URL does not pick one. */
  variant: HolidayVariant | 'off' | null;
  /** `?holidayDate=YYYY-MM-DD`: pretend today is this local date (preview any holiday). */
  previewDate: Date | null;
}

export function parseHolidayParams(search: string): HolidayParams {
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(search);
  } catch {
    return { variant: null, previewDate: null };
  }
  const raw = params.get('holiday')?.toLowerCase();
  const variant = raw === 'a' || raw === 'b' || raw === 'c' || raw === 'off' ? raw : null;
  const dateRaw = params.get('holidayDate');
  let previewDate: Date | null = null;
  const match = dateRaw ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateRaw) : null;
  if (match) {
    const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const candidate = new Date(y, m - 1, d);
    if (candidate.getFullYear() === y && candidate.getMonth() === m - 1 && candidate.getDate() === d) previewDate = candidate;
  }
  return { variant, previewDate };
}

/**
 * What to draw right now, or null. The device preference turns decorations off;
 * an explicit `?holiday=a|b|c` still shows them (it is a preview the owner asked for).
 */
export function resolveHolidayDecor(
  now: Date,
  params: HolidayParams,
  enabled: boolean,
): { holiday: HolidayId; variant: HolidayVariant } | null {
  if (params.variant === 'off') return null;
  if (!enabled && params.variant === null) return null;
  const holiday = holidayFor(params.previewDate ?? now);
  if (!holiday) return null;
  return { holiday, variant: params.variant ?? DEFAULT_HOLIDAY_VARIANT };
}

/**
 * Christmas in look `a` (owner, 2026-12-21: "圣诞logo好丑弄个小帽子呗"): the holly
 * sprig before the month is replaced by a small Santa hat perched on the day
 * numeral. Temporary `?xmasHat=left|right` so the owner can pick the corner
 * (default `left`).
 */
export type XmasHatSide = 'left' | 'right';
export const DEFAULT_XMAS_HAT_SIDE: XmasHatSide = 'left';

export function parseXmasHatSide(search: string): XmasHatSide {
  try {
    const raw = new URLSearchParams(search).get('xmasHat')?.toLowerCase();
    return raw === 'left' || raw === 'right' ? raw : DEFAULT_XMAS_HAT_SIDE;
  } catch {
    return DEFAULT_XMAS_HAT_SIDE;
  }
}

/* Device preference, the same localStorage pattern as haptics: on unless turned off. */
export const HOLIDAY_DECOR_KEY = 'eol.holidayDecor';
export const HOLIDAY_DECOR_EVENT = 'eol:holiday-decor';

export function isHolidayDecorEnabled(): boolean {
  try {
    return window.localStorage.getItem(HOLIDAY_DECOR_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setHolidayDecorEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(HOLIDAY_DECOR_KEY, enabled ? 'on' : 'off');
  } catch {
    /* storage unavailable: the choice just does not persist */
  }
  try {
    window.dispatchEvent(new Event(HOLIDAY_DECOR_EVENT));
  } catch {
    /* no window */
  }
}
