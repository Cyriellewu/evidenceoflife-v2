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
