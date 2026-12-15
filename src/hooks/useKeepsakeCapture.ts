import { useCallback, useEffect, useRef, useState } from 'react';
import type { SegmentProgress } from '@/lib/sticker/segment';
import { resolveCutoutMode } from '@/lib/sticker/cutoutMode';
import { RemoteCutoutError } from '@/lib/sticker/remoteCutout';
import {
  attachKeepsakeJob,
  cancelKeepsakeJob,
  releaseKeepsakeJob,
  startKeepsakeJob,
  subscribeKeepsakeJob,
  type KeepsakeJob,
  type KeptPhoto,
} from '@/lib/keepsakeJobs';
import {
  hasKeepsakeConsent,
  rememberKeepsakeConsent,
  type KeepsakeConsentKind,
  type KeepsakeNote,
} from '@/lib/keepsakeCapture';

export type { KeptPhoto } from '@/lib/keepsakeJobs';

/**
 * "Cut out" for the one photo attached to the Recap draft. With a cut-out
 * server configured the photo is sent there (first use says so and asks);
 * otherwise, on desktop only, the model runs in this browser (first use asks
 * before the one-time download). On phones and tablets without a server nothing
 * runs and a note says so.
 *
 * The cut-out runs in the background (see keepsakeJobs): the composer stays
 * usable. If it is ready before Send, `onReady` swaps the draft photo for the
 * sticker. If the draft is sent first, `settle` hands the job to the saved
 * moment, which is updated in place when the sticker arrives. When nothing can
 * be cut out the photo stays as it is and a note is shown.
 */
export function useKeepsakeCapture({ userId, onReady }: {
  userId: string;
  onReady: (kept: KeptPhoto) => void;
}) {
  const [pending, setPending] = useState<{ file: Blob; kind: KeepsakeConsentKind; sourceUrl: string } | null>(null);
  const [busy, setBusy] = useState<SegmentProgress | 'reading' | null>(null);
  const [note, setNote] = useState<KeepsakeNote | null>(null);
  const jobRef = useRef<KeepsakeJob | null>(null);
  /** Sent while the job was still being created (a tiny window): applied as soon as it exists. */
  const sentEarlyRef = useRef<{ momentId?: string; dateStr: string; photos: string[] } | null>(null);
  const settleRef = useRef<(sent: { momentId?: string; dateStr: string; photos: string[] }) => void>(() => {});
  const unsubRef = useRef<(() => void) | null>(null);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const unmounted = useRef(false);

  const detach = useCallback(() => {
    unsubRef.current?.();
    unsubRef.current = null;
    jobRef.current = null;
  }, []);

  useEffect(() => {
    unmounted.current = false;
    return () => {
      unmounted.current = true;
      // A job still tied to the draft has nobody to deliver to; one attached to a saved moment carries on.
      const job = jobRef.current;
      if (job && !job.attached) cancelKeepsakeJob(job);
      detach();
    };
  }, [detach]);

  const onJobChange = useCallback((job: KeepsakeJob) => {
    if (unmounted.current || jobRef.current !== job || job.attached) return;
    if (job.state === 'running') {
      setBusy(job.progress);
      return;
    }
    setBusy(null);
    detach();
    if (job.state === 'done' && job.kept) {
      onReadyRef.current(job.kept);
    } else if (job.failure instanceof RemoteCutoutError && job.failure.code !== 'bad-response') {
      setNote('server-down');
    } else {
      setNote(job.failure ? 'failed' : job.scene ? 'scene' : 'no-object');
    }
    releaseKeepsakeJob(job);
  }, [detach]);

  const run = useCallback(async (file: Blob, sourceUrl: string) => {
    setPending(null);
    setNote(null);
    setBusy('reading');
    sentEarlyRef.current = null;
    detach();
    try {
      const job = await startKeepsakeJob({ file, userId, sourceUrl });
      if (unmounted.current) return;
      jobRef.current = job;
      unsubRef.current = subscribeKeepsakeJob(job, () => onJobChange(job));
      const early = sentEarlyRef.current;
      sentEarlyRef.current = null;
      if (early) settleRef.current(early);
      else onJobChange(job);
    } catch {
      if (!unmounted.current) { setBusy(null); setNote('failed'); }
    }
  }, [userId, detach, onJobChange]);

  /** Cut out this photo (the draft's one attached photo, `sourceUrl` is its data URL). */
  const start = useCallback((file: Blob, sourceUrl: string) => {
    const mode = resolveCutoutMode();
    if (mode === 'unavailable') {
      // A phone or tablet with no server: the local model must not load there.
      setPending(null);
      setNote('phone');
      return;
    }
    const kind: KeepsakeConsentKind = mode === 'server' ? 'server' : 'local';
    if (hasKeepsakeConsent(kind)) void run(file, sourceUrl);
    else { setNote(null); setPending({ file, kind, sourceUrl }); }
  }, [run]);

  const confirm = useCallback(() => {
    if (!pending) return;
    rememberKeepsakeConsent(pending.kind);
    void run(pending.file, pending.sourceUrl);
  }, [pending, run]);

  /** Cancel the question or a running cut-out; the photo stays as it is. */
  const cancel = useCallback(() => {
    const job = jobRef.current;
    if (job && !job.attached) cancelKeepsakeJob(job);
    detach();
    setPending(null);
    setBusy(null);
  }, [detach]);

  /**
   * The draft was sent. If a cut-out is still running for the photo that went
   * with it, hand the job to the saved moment (updated in place when it lands);
   * otherwise stop it.
   */
  const settle = useCallback((sent: { momentId?: string; dateStr: string; photos: string[] }) => {
    const job = jobRef.current;
    if (!job) {
      sentEarlyRef.current = sent; // the job is still being created
      return;
    }
    if (sent.momentId && sent.photos.length === 1 && sent.photos[0] === job.sourceUrl) {
      attachKeepsakeJob(job, { momentId: sent.momentId, dateStr: sent.dateStr });
      detach();
    } else {
      cancelKeepsakeJob(job);
      detach();
    }
    setBusy(null);
  }, [detach]);

  settleRef.current = settle;
  return { pending: pending?.file ?? null, pendingKind: pending?.kind ?? null, busy, note, start, confirm, cancel, settle };
}
