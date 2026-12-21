/**
 * How Today (Day › Recap) lays out the day's entries on a wide page. Temporary,
 * so the owner can choose: `?todayLayout=column|grid|scatter` (default `column`).
 * Phones always use layout C (owner, 2026-12-17), whichever is picked.
 *
 * - `column`: one column in time order, every entry written on the page like
 *   the phone's layout C: the time on a small line above the words, one
 *   hand-drawn margin rule, no paper box, no side-by-side columns or offsets.
 * - `grid`: the same written entries in two equal columns, read left to right
 *   then down, every row top-aligned; no random offsets or tilts of the slips.
 * - `scatter`: the previous scrapbook (paper slips in staggered masonry
 *   columns, small sections packed side by side, an hour ruler).
 */
export type TodayLayout = 'column' | 'grid' | 'scatter';

export const DEFAULT_TODAY_LAYOUT: TodayLayout = 'column';

export function getTodayLayout(search: string = typeof window !== 'undefined' ? window.location.search : ''): TodayLayout {
  try {
    const raw = new URLSearchParams(search).get('todayLayout')?.toLowerCase();
    return raw === 'column' || raw === 'grid' || raw === 'scatter' ? raw : DEFAULT_TODAY_LAYOUT;
  } catch {
    return DEFAULT_TODAY_LAYOUT;
  }
}
