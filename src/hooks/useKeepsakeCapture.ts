import { useCallback, useEffect, useRef, useState } from 'react';
import { makeKeepsake } from '@/lib/sticker/keepsake';
import type { SegmentProgress } from '@/lib/sticker/segment';
import { blobToDataUrl, hasKeepsakeConsent, keepsakeMomentId, rememberKeepsakeConsent } from '@/lib/keepsakeCapture';

export interface KeptPhoto {
  /** The cut-out as a WebP data URL, ready for the normal photo upload. */
  dataUrl: string;
  /** Deterministic moment id (same photo, same person = same row). */
  id: string;
}

/**
 * "Cut out" for the one photo attached to the Recap draft: the photo is cut out
 * in this browser (first use asks before the one-time model download) and
 * handed back as a keepsake that replaces the draft photo. When nothing can be
 * cut out (model failed, no clear object) the draft photo stays as it is and
 * a note is shown; the original is never uploaded as well.
 */
export function useKeepsakeCapture({ userId, onReady }: {
  userId: string;
  onReady: (kept: KeptPhoto) => void;
}) {
  const [pending, setPending] = useState<Blob | null>(null);
  const [busy, setBusy] = useState<SegmentProgress | 'reading' | null>(null);
  const [fellBack, setFellBack] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const unmounted = useRef(false);
  useEffect(() => {
    unmounted.current = false;
    return () => {
      unmounted.current = true;
      abortRef.current?.abort();
    };
  }, []);

  const run = useCallback(async (file: Blob) => {
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setPending(null);
    setFellBack(false);
    setBusy('reading');
    try {
      const out = await makeKeepsake(file, { signal: ctrl.signal, onProgress: (p) => { if (!ctrl.signal.aborted) setBusy(p); } });
      if (ctrl.signal.aborted || unmounted.current) return;
      if (out) {
        const [dataUrl, id] = await Promise.all([blobToDataUrl(out), keepsakeMomentId(userId, file)]);
        if (ctrl.signal.aborted || unmounted.current) return;
        onReadyRef.current({ dataUrl, id });
      } else {
        setFellBack(true);
      }
    } catch {
      if (!ctrl.signal.aborted && !unmounted.current) setFellBack(true);
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null;
      if (!unmounted.current) setBusy(null);
    }
  }, [userId]);

  /** Cut out this photo (the draft's one attached photo). */
  const start = useCallback((file: Blob) => {
    if (hasKeepsakeConsent()) void run(file);
    else setPending(file);
  }, [run]);

  const confirm = useCallback(() => {
    rememberKeepsakeConsent();
    if (pending) void run(pending);
  }, [pending, run]);

  /** Cancel the question or a running cut-out; nothing is saved. */
  const cancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setPending(null);
    setBusy(null);
  }, []);

  return { pending, busy, fellBack, start, confirm, cancel };
}
