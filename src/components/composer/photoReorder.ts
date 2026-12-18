import { arrayMove } from '@dnd-kit/sortable';

/** Returns a new list with the photo at `from` moved to `to`. Out-of-range or no-op moves return the input list. */
export function reorderPhotos(photos: string[], from: number, to: number): string[] {
  if (from === to || from < 0 || to < 0 || from >= photos.length || to >= photos.length) return photos;
  return arrayMove(photos, from, to);
}

/** Stable per-item ids: the photo URL, with a suffix only if the same URL appears twice. */
export function photoIds(photos: string[]): string[] {
  const seen = new Map<string, number>();
  return photos.map(photo => {
    const n = seen.get(photo) ?? 0;
    seen.set(photo, n + 1);
    return n === 0 ? photo : `${photo}#${n}`;
  });
}

/** Makes the photo at `index` the main (first) one; the others keep their order. Out of range returns the input. */
export function photoToFront(photos: string[], index: number): string[] {
  return reorderPhotos(photos, index, 0);
}

/** Swaps two photos (a long-press drop of one print on another). Out of range or same slot returns the input. */
export function swapPhotos(photos: string[], a: number, b: number): string[] {
  if (a === b || a < 0 || b < 0 || a >= photos.length || b >= photos.length) return photos;
  const next = photos.slice();
  [next[a], next[b]] = [next[b], next[a]];
  return next;
}

/**
 * True when an edit only changes the order of the same photos. Such a save is a
 * single `moments` update: the place/visit sync (a geocode call, a visit upsert
 * and a refetch) is skipped, since nothing it stores changed but the order.
 */
export function isPhotoReorderOnly(existing: string[], updates: { photos?: string[] } & Record<string, unknown>): boolean {
  const keys = Object.keys(updates);
  if (keys.length !== 1 || keys[0] !== 'photos' || !updates.photos) return false;
  const next = updates.photos;
  if (next.length !== existing.length || next.every((p, i) => p === existing[i])) return false;
  const a = [...existing].sort();
  const b = [...next].sort();
  return a.every((p, i) => p === b[i]);
}
