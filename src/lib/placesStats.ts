/** Header stats and "last visited" wording for the Life Map. Pure helpers. */

type Lang = string;
const isZh = (lang: Lang) => lang.startsWith('zh');
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parseYmd(value?: string | null): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '');
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
}

/** Earliest valid YYYY-MM-DD in the list, or null. */
export function earliestDate(dates: Array<string | null | undefined>): string | null {
  let best: string | null = null;
  for (const value of dates) {
    if (!parseYmd(value)) continue;
    const day = value!.slice(0, 10);
    if (best === null || day < best) best = day;
  }
  return best;
}

/** "2024–2026", or just "2026" when the records sit in one year. Empty without dates. */
export function formatYearRange(earliest: string | null, latest: string | null): string {
  const a = parseYmd(earliest);
  const b = parseYmd(latest) ?? a;
  if (!a || !b) return '';
  const lo = Math.min(a.y, b.y);
  const hi = Math.max(a.y, b.y);
  return lo === hi ? `${lo}` : `${lo}\u2013${hi}`;
}

/** Latest valid YYYY-MM-DD in the list, or null. */
export function latestDate(dates: Array<string | null | undefined>): string | null {
  let best: string | null = null;
  for (const value of dates) {
    if (!parseYmd(value)) continue;
    const day = value!.slice(0, 10);
    if (best === null || day > best) best = day;
  }
  return best;
}

/** "42 places" / "42 个地点". */
export function formatPlaceCount(count: number, lang: Lang): string {
  if (isZh(lang)) return `${count} 个地点`;
  return `${count} ${count === 1 ? 'place' : 'places'}`;
}

/** "3 countries" / "3 个国家". */
export function formatCountryCount(count: number, lang: Lang): string {
  if (isZh(lang)) return `${count} 个国家`;
  return `${count} ${count === 1 ? 'country' : 'countries'}`;
}

/** "3 cities" / "3 个城市". */
export function formatCityCount(count: number, lang: Lang): string {
  if (isZh(lang)) return `${count} 个城市`;
  return `${count} ${count === 1 ? 'city' : 'cities'}`;
}

/** Map header: "5 cities \u00b7 2 countries" (countries omitted when unknown). */
export function formatCityCountryLine(cities: number, countries: number, lang: Lang): string {
  const parts = [formatCityCount(cities, lang)];
  if (countries > 0) parts.push(formatCountryCount(countries, lang));
  return parts.join(' \u00b7 ');
}

/**
 * Header line: "42 places · 3 countries · 2024–2026". Parts without data are
 * left out (no countries before any is known, no years without dates).
 * Never includes a visit count.
 */
export function formatStatsLine(
  stats: { places: number; countries: number; earliest: string | null; latest: string | null },
  lang: Lang,
): string {
  const parts = [formatPlaceCount(stats.places, lang)];
  if (stats.countries > 0) parts.push(formatCountryCount(stats.countries, lang));
  const years = formatYearRange(stats.earliest, stats.latest);
  if (years) parts.push(years);
  return parts.join(' \u00b7 ');
}

const DAY_MS = 86_400_000;

/**
 * The day on its own: "Today", "3 weeks ago" within ~5 weeks, otherwise "Mar 12"
 * (year added when not the current year). zh: "今天" / "3周前" / "3月12日".
 * The Map city list leads its one meta line with it ("Apr 8 · 2 visits").
 */
export function formatVisitDay(date: string | null | undefined, lang: Lang, now: Date = new Date()): string {
  const p = parseYmd(date);
  if (!p) return '';
  const zh = isZh(lang);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((today - Date.UTC(p.y, p.m - 1, p.d)) / DAY_MS);
  if (days >= 0 && days < 35) {
    if (days === 0) return zh ? '今天' : 'Today';
    if (days === 1) return zh ? '昨天' : 'Yesterday';
    if (days < 7) return zh ? `${days}天前` : `${days} days ago`;
    const weeks = Math.floor(days / 7);
    return zh ? `${weeks}周前` : `${weeks} ${weeks === 1 ? 'week' : 'weeks'} ago`;
  }
  const sameYear = p.y === now.getFullYear();
  if (zh) return sameYear ? `${p.m}月${p.d}日` : `${p.y}年${p.m}月${p.d}日`;
  return `${MONTHS_EN[p.m - 1]} ${p.d}` + (sameYear ? '' : `, ${p.y}`);
}

/**
 * "Last visited 3 weeks ago" within ~5 weeks, otherwise "Last visited Mar 12"
 * (year added when not the current year). zh: "上次 3周前" / "上次 3月12日".
 * `now` is injectable for tests.
 */
export function formatLastVisited(date: string | null | undefined, lang: Lang, now: Date = new Date()): string {
  const day = formatVisitDay(date, lang, now);
  if (!day) return '';
  if (isZh(lang)) return `上次 ${day}`;
  // "Today" / "Yesterday" read lower-case after the prefix.
  return `Last visited ${/^(Today|Yesterday)$/.test(day) ? day.toLowerCase() : day}`;
}
