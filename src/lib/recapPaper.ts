/**
 * How the Today Recap's paper is drawn. Temporary, so the owner can compare:
 * `?paper=a|b|c`. Without the param (or with any other value) the Recap looks
 * exactly as before (`off`).
 *
 * - `a`: paper sheet. A very faint paper grain on the slips and print frames,
 *   and a matte two-layer "lifted sheet" shadow (contact + ambient). 3px radius.
 * - `b`: `a`, plus the photos become die-cut prints: a thick even paper edge,
 *   their own small contact shadow and a tiny alternating lean (±0.6°).
 * - `c`: `b`, plus a moment with 4+ photos is an accordion-folded strip.
 */
export type RecapPaper = 'off' | 'a' | 'b' | 'c';

/** A moment needs this many photos before option `c` folds them into an accordion strip. */
export const ACCORDION_MIN_PHOTOS = 4;

export function getRecapPaper(search: string = typeof window !== 'undefined' ? window.location.search : ''): RecapPaper {
  try {
    const raw = new URLSearchParams(search).get('paper')?.toLowerCase();
    return raw === 'a' || raw === 'b' || raw === 'c' ? raw : 'off';
  } catch {
    return 'off';
  }
}
