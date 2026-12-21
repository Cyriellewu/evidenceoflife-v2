/**
 * Which page layout the stamp album's Travel page uses, and how you leave it.
 * Temporary URL switches so the owner can compare.
 *
 * `?album=`:
 * - (none): the cities under each country, a handwritten country line, the
 *   stamps in a tidy grid with the month under each. No country stamps, no
 *   empty slots, no count line.
 * - `loose`: every city stamp on one page, bigger and a little crooked, like
 *   stamps laid out loose on paper; no captions (the postmark carries the date).
 * - `a`: stock book. One strip per country, the city stamps tucked into it with
 *   the city and month written under each.
 * - `b`: passport pages. Bigger rubber entry stamps pressed on at angles, a
 *   little overlapping, page by page (one per year).
 * - `c`: scrapbook. Bigger stamps taped onto the page with washi tape, a
 *   handwritten caption under each (city, first visit, visits).
 */
export type AlbumLayout = 'default' | 'loose' | 'a' | 'b' | 'c';

const param = (search: string, key: string): string | undefined => {
  try {
    return new URLSearchParams(search).get(key)?.toLowerCase();
  } catch {
    return undefined;
  }
};

const currentSearch = () => (typeof window !== 'undefined' ? window.location.search : '');

export function getAlbumLayout(search: string = currentSearch()): AlbumLayout {
  const raw = param(search, 'album');
  return raw === 'loose' || raw === 'a' || raw === 'b' || raw === 'c' ? raw : 'default';
}

/**
 * How the album shows the way back to the Map (owner, 2026-12-21: no pointed
 * "‹ Map" arrow). Browser Back and the phone's edge swipe close it in every
 * variant (useBackToClose).
 *
 * `?albumBack=`:
 * - `close` (default): a small round hand-drawn × at the top right.
 * - `word`: a quiet handwritten "Map" / "地图" at the top left, no arrow.
 * - `gesture`: nothing drawn; Back or the edge swipe only. A keyboard user
 *   still gets a button that appears on focus.
 */
export type AlbumBack = 'close' | 'word' | 'gesture';

export function getAlbumBack(search: string = currentSearch()): AlbumBack {
  const raw = param(search, 'albumback') ?? param(search, 'albumBack');
  return raw === 'word' || raw === 'gesture' ? raw : 'close';
}
