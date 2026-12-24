import { useCallback, useRef, useState } from 'react';
import type { BatchGroup } from '@/lib/photoBatch';

/** Picked photos sorted into proposed moments, with the files they came from. */
export interface PhotoBatch {
  files: ReadonlyMap<string, File>;
  groups: BatchGroup[];
}

/** Read each file's EXIF locally (never uploaded) and propose moments. */
export async function preparePhotoBatch(files: File[], ctx: { now: number; fallbackDateKey: string }): Promise<PhotoBatch> {
  const [{ readPhotoExif }, { clusterPhotos, describePhoto }] = await Promise.all([import('@/lib/photoExif'), import('@/lib/photoBatch')]);
  const exifs = await Promise.all(files.map(f => readPhotoExif(f)));
  const byId = new Map<string, File>();
  const photos = files.map((file, i) => {
    const id = `p${i}-${file.name}-${file.size}`;
    byId.set(id, file);
    return describePhoto({ id, exif: exifs[i], lastModified: file.lastModified }, ctx);
  });
  return { files: byId, groups: clusterPhotos(photos) };
}

/**
 * The composer's "these look like N moments" offer. `consider` reads a fresh
 * pick in the background; only the newest pick counts. `openNow` goes straight
 * to the review sheet (a pick too big for one moment).
 */
export function usePhotoBatchOffer(fallbackDateKey: string) {
  const [batch, setBatch] = useState<PhotoBatch | null>(null);
  const [open, setOpen] = useState(false);
  const seq = useRef(0);

  const consider = useCallback((files: File[], opts?: { openNow?: boolean }) => {
    const mine = ++seq.current;
    void preparePhotoBatch(files, { now: Date.now(), fallbackDateKey })
      .then(next => {
        if (seq.current !== mine) return;
        setBatch(next);
        if (opts?.openNow) setOpen(true);
      })
      .catch(() => { /* nothing to offer: the photos stay in the composer */ });
  }, [fallbackDateKey]);

  const clear = useCallback(() => {
    seq.current++;
    setBatch(null);
    setOpen(false);
  }, []);

  /** After a save only the moments that failed stay, so reopening never saves one twice. */
  const keepOnly = useCallback((remaining: BatchGroup[]) => {
    setBatch(prev => (prev && remaining.length ? { ...prev, groups: remaining } : null));
  }, []);

  return { batch, open, setOpen, consider, clear, keepOnly };
}
