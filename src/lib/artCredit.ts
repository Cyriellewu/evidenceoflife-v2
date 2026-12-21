/**
 * Where the Day header writes the painting's credit. It sits inside the
 * painting on a soft scrim (owner, 2026-12-21: the credit "used to be inside the
 * painting; now it takes its own space, which is wasteful"). Temporary, so the
 * owner can compare: `?artCredit=inside-bottom|inside-top` (default bottom).
 * The painting keeps its size either way.
 */
export type ArtCreditPlacement = 'inside-bottom' | 'inside-top';

export const DEFAULT_ART_CREDIT: ArtCreditPlacement = 'inside-bottom';

export function getArtCreditPlacement(search: string = typeof window !== 'undefined' ? window.location.search : ''): ArtCreditPlacement {
  try {
    const raw = new URLSearchParams(search).get('artCredit')?.toLowerCase();
    return raw === 'inside-top' || raw === 'top' ? 'inside-top' : DEFAULT_ART_CREDIT;
  } catch {
    return DEFAULT_ART_CREDIT;
  }
}
