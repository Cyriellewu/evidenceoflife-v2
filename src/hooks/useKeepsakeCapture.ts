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
 * The "Cut out" mode of the Recap composer. While it is on, the next picked or
 * pasted photo is cut out in this browser (first use asks before the one-time
 * model download) and handed back as a keepsake. When nothing can be cut out
 * (model failed, no clear object) the photo itself is handed back, so it is
 * saved as a normal photo; the original is never uploaded as well.
 */
export function useKeepsakeCapture({ userId, onReady }: {
  userId: string;
  /** `kept` is null when the photo is handed back as it is. */
  onReady: (dataUrl: string, kept: KeptPhoto | null) => void;
}) {
  const [mode, setMode] = useState(false);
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
        onReadyRef.current(dataUrl, { dataUrl, id });
      } else {
        const dataUrl = await blobToDataUrl(file);
        if (ctrl.signal.aborted || unmounted.current) return;
        onReadyRef.current(dataUrl, null);
        setFellBack(true);
      }
      setMode(false);
    } catch {
      if (!ctrl.signal.aborted && !unmounted.current) setFellBack(true);
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null;
      if (!unmounted.current) setBusy(null);
    }
  }, [userId]);

  /** A photo arrived while the mode is on. */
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

  const toggle = useCallback(() => {
    setMode((m) => !m);
    setFellBack(false);
  }, []);

  return { mode, toggle, pending, busy, fellBack, start, confirm, cancel };
}
