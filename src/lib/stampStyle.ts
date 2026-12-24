/**
 * Which look the Map's travel stamps use. Temporary, so the owner can compare:
 * `?stampStyle=a|b|c` (default `a`).
 *
 * - `a`: classic postage stamp. Perforated paper, landmark window, a round
 *   postmark ring with the city and month overlapping the corner.
 * - `b`: passport entry stamp. Inked rubber-stamp marks (oval or box, from the
 *   name) pressed straight onto one passport page; uneven ink.
 * - `c`: luggage label. A die-cut travel sticker with a coloured band, the
 *   landmark and the city written across it.
 */
export type StampStyle = 'a' | 'b' | 'c';

export const DEFAULT_STAMP_STYLE: StampStyle = 'a';

export function getStampStyle(search: string = typeof window !== 'undefined' ? window.location.search : ''): StampStyle {
  try {
    const raw = new URLSearchParams(search).get('stampStyle')?.toLowerCase();
    return raw === 'a' || raw === 'b' || raw === 'c' ? raw : DEFAULT_STAMP_STYLE;
  } catch {
    return DEFAULT_STAMP_STYLE;
  }
}

/**
 * How the stamp album page lays its stamps out. Temporary, so the owner can
 * compare: `?stamps=a|b|c` (default `a`). Owner, 2026-12-24 (screenshot): every
 * country was a big heading over a single stamp, the right of the page empty.
 *
 * - `a`: album grid. Stamps side by side (2 a row on a phone, 3–4 wider), each a
 *   little crooked as if stuck in by hand; country and month under each.
 * - `b`: grid, grouped only where a country has several cities (its name small,
 *   in handwriting, above them); single cities flow together.
 * - `c`: loose collage. Smaller-gapped rows (3 on a phone) of stamps overlapping a
 *   little at livelier angles, the month pencilled under each.
 */
export type AlbumLayout = 'a' | 'b' | 'c';

export const DEFAULT_ALBUM_LAYOUT: AlbumLayout = 'a';

export function getAlbumLayout(search: string = typeof window !== 'undefined' ? window.location.search : ''): AlbumLayout {
  try {
    const raw = new URLSearchParams(search).get('stamps')?.toLowerCase();
    return raw === 'a' || raw === 'b' || raw === 'c' ? raw : DEFAULT_ALBUM_LAYOUT;
  } catch {
    return DEFAULT_ALBUM_LAYOUT;
  }
}
