import { useSyncExternalStore } from 'react';
import { isGazetteerLoaded, subscribeGazetteer } from '@/lib/placeGeo';

/**
 * Re-renders the caller once the bundled gazetteer has loaded, so
 * `displayPlaceName` can swap an old coordinate-only name for a town name.
 * It never loads the gazetteer itself (displayPlaceName does, only when needed).
 */
export function useGazetteerReady(): boolean {
  return useSyncExternalStore(subscribeGazetteer, isGazetteerLoaded, () => false);
}
