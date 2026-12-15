// Background cut-out jobs for the Recap composer.
//
// A cut-out can take a while (a sleeping free server needs up to a minute), so it
// never blocks the composer. A job is either still tied to the draft photo (its
// result swaps the draft photo for the sticker) or, once the person has sent the
// draft, attached to the saved moment (its result updates THAT moment in place).
//
// Jobs live in memory only: close the page mid-job and the moment keeps its normal
// photo. Nothing here talks to the backend; the update goes through the lander the
// Recap registers (its existing "edit moment" path).

import { makeKeepsake } from '@/lib/sticker/keepsake';
import type { SegmentProgress } from '@/lib/sticker/segment';
import { blobToDataUrl, keepsakeMomentId } from '@/lib/keepsakeCapture';

export interface KeptPhoto {
  /** The cut-out as a WebP data URL, ready for the normal photo upload. */
  dataUrl: string;
  /** Deterministic moment id (same photo, same person = same row). */
  id: string;
  /** The draft photo (data URL) this was cut from. */
  sourceUrl: string;
}

export interface JobAttachment {
  momentId: string;
  /** yyyy-MM-dd of the day the moment was saved on, to find it again. */
  dateStr: string;
  settled: boolean;
}

export interface KeepsakeJob {
  /** Deterministic keepsake id: the same photo from the same person is the same job. */
  id: string;
  sourceUrl: string;
  state: 'running' | 'done' | 'failed';
  progress: SegmentProgress | 'reading';
  kept: KeptPhoto | null;
  failure: unknown;
  /** The photo was a scene (a landscape), so it stays a photo. */
  scene: boolean;
  attached: JobAttachment | null;
  abort: AbortController;
  listeners: Set<() => void>;
}

export interface KeepsakeLander {
  /** Put the sticker on the saved moment. Return false when the moment is gone or changed (nothing is touched). */
  land: (att: { momentId: string; dateStr: string }, kept: KeptPhoto) => boolean;
  /** The cut-out did not work for a moment that was already saved: it keeps its normal photo. */
  failed: (att: { momentId: string; dateStr: string }) => void;
}

const jobs = new Map<string, KeepsakeJob>();
let lander: KeepsakeLander | null = null;

function emit(job: KeepsakeJob) {
  job.listeners.forEach((l) => l());
}

function release(job: KeepsakeJob) {
  if (jobs.get(job.id) === job) jobs.delete(job.id);
}

/** Apply a finished job to its saved moment, once. Waits for a lander if none is registered. */
function settle(job: KeepsakeJob) {
  const att = job.attached;
  if (!att || att.settled || job.state === 'running') return;
  if (job.state === 'failed') {
    if (!lander) return;
    att.settled = true;
    lander.failed(att);
    release(job);
    return;
  }
  if (!lander || !job.kept) return;
  att.settled = true;
  lander.land(att, job.kept);
  release(job);
}

export function registerKeepsakeLander(next: KeepsakeLander): () => void {
  lander = next;
  jobs.forEach(settle); // jobs that finished while no Recap was on screen
  return () => {
    if (lander === next) lander = null;
  };
}

export function subscribeKeepsakeJob(job: KeepsakeJob, listener: () => void): () => void {
  job.listeners.add(listener);
  return () => job.listeners.delete(listener);
}

/**
 * Start cutting out `file`. Asking again for the same photo while it is running
 * joins the running job instead of starting a second one.
 */
export async function startKeepsakeJob(opts: { file: Blob; userId: string; sourceUrl: string }): Promise<KeepsakeJob> {
  const id = await keepsakeMomentId(opts.userId, opts.file);
  const existing = jobs.get(id);
  if (existing && existing.state === 'running') return existing;
  const job: KeepsakeJob = {
    id,
    sourceUrl: opts.sourceUrl,
    state: 'running',
    progress: 'reading',
    kept: null,
    failure: null,
    scene: false,
    attached: null,
    abort: new AbortController(),
    listeners: new Set(),
  };
  jobs.set(id, job);
  void (async () => {
    let failure: unknown = null;
    try {
      const out = await makeKeepsake(opts.file, {
        signal: job.abort.signal,
        onProgress: (p) => {
          if (job.abort.signal.aborted) return;
          job.progress = p;
          emit(job);
        },
        onError: (err) => { failure = err; },
        onScene: () => { job.scene = true; },
      });
      if (job.abort.signal.aborted) return;
      if (out) {
        job.kept = { dataUrl: await blobToDataUrl(out), id, sourceUrl: opts.sourceUrl };
        job.state = 'done';
      } else {
        job.failure = failure;
        job.state = 'failed';
      }
    } catch (err) {
      if (job.abort.signal.aborted) return;
      job.failure = err;
      job.state = 'failed';
    }
    emit(job);
    settle(job);
  })();
  return job;
}

/** The draft was sent with the original photo: update that moment when the cut-out is ready. */
export function attachKeepsakeJob(job: KeepsakeJob, att: { momentId: string; dateStr: string }) {
  if (job.abort.signal.aborted || job.attached) return;
  job.attached = { ...att, settled: false };
  emit(job);
  settle(job);
}

/** Stop a job nobody is waiting for any more. */
export function cancelKeepsakeJob(job: KeepsakeJob) {
  job.abort.abort();
  release(job);
}

/** Done or failed job whose result was consumed by the draft. */
export function releaseKeepsakeJob(job: KeepsakeJob) {
  release(job);
}

/** Test helper. */
export function resetKeepsakeJobs() {
  jobs.forEach((j) => j.abort.abort());
  jobs.clear();
  lander = null;
}
