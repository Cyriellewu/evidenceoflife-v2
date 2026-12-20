/**
 * Which page layout the stamp album's Travel page uses. Temporary, so the owner
 * can compare: `?album=a|b|c`; no parameter keeps the current page.
 *
 * - `a`: stock book. One strip per country, the city stamps tucked into it with
 *   the city and month written under each.
 * - `b`: passport pages. Bigger rubber entry stamps pressed on at angles, a
 *   little overlapping, page by page (one per year).
 * - `c`: scrapbook. Bigger stamps taped onto the page with washi tape, a
 *   handwritten caption under each (city, first visit, visits).
 */
export type AlbumLayout = 'default' | 'a' | 'b' | 'c';

export function getAlbumLayout(search: string = typeof window !== 'undefined' ? window.location.search : ''): AlbumLayout {
  try {
    const raw = new URLSearchParams(search).get('album')?.toLowerCase();
    return raw === 'a' || raw === 'b' || raw === 'c' ? raw : 'default';
  } catch {
    return 'default';
  }
}
