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
