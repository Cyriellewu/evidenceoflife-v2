/**
 * How the Day header labels its daily painting. Temporary, so the owner can
 * compare: `?artwork=a|b|c` (default `a`). The painting keeps its size in all three.
 *
 * - `a`: a quiet museum label under the painting: "Painting of the day" in
 *   handwriting, then the title and artist on their own line.
 * - `b`: one sentence across the whole header row, under the painting and the
 *   date: "Painting of the day: Title, Artist, Year".
 * - `c`: the painting taped into the page (square corners, one strip of tape),
 *   the label and credit handwritten under it.
 */
export type ArtworkLayout = 'a' | 'b' | 'c';

export const DEFAULT_ARTWORK_LAYOUT: ArtworkLayout = 'a';

export function getArtworkLayout(search: string = typeof window !== 'undefined' ? window.location.search : ''): ArtworkLayout {
  try {
    const raw = new URLSearchParams(search).get('artwork')?.toLowerCase();
    return raw === 'a' || raw === 'b' || raw === 'c' ? raw : DEFAULT_ARTWORK_LAYOUT;
  } catch {
    return DEFAULT_ARTWORK_LAYOUT;
  }
}
