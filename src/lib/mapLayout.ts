/**
 * Which whole-page layout the Map's world view uses. Temporary, so the owner
 * can compare: `?mapLayout=a|b|c` (default `a`). Every layout puts the place
 * search on top, then the globe, then one section where each visited city
 * carries its own travel stamp (the old separate stamp shelf is gone).
 *
 * - `a`: stamp list. One line per city: its stamp, the name, country and
 *   places, the visit count and when you first went.
 * - `b`: stamp album. A grid of larger stamps, the name and visits under each.
 * - `c`: stamp shelf. One sideways row of stamps under the globe; the globe
 *   keeps the page to itself.
 */
export type MapLayout = 'a' | 'b' | 'c';

export const DEFAULT_MAP_LAYOUT: MapLayout = 'a';

export function getMapLayout(search: string = typeof window !== 'undefined' ? window.location.search : ''): MapLayout {
  try {
    const raw = new URLSearchParams(search).get('mapLayout')?.toLowerCase();
    return raw === 'a' || raw === 'b' || raw === 'c' ? raw : DEFAULT_MAP_LAYOUT;
  } catch {
    return DEFAULT_MAP_LAYOUT;
  }
}
