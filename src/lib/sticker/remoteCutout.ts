// Cut-out on a server (a free Hugging Face Gradio Space, see services/cutout-space).
// The photo is downscaled to <=1024 px and re-encoded as JPEG here, sent once,
// and the PNG that comes back is turned into the same one-byte-per-pixel alpha
// the rest of the keepsake pipeline already consumes. Nothing is cached or kept.
//
// The Gradio HTTP API is called directly (no client library, so nothing extra
// in the bundle):
//   POST /gradio_api/upload              multipart `files`        -> ["<server path>"]
//   POST /gradio_api/call/cutout         {data:[FileData]}        -> {event_id}
//   GET  /gradio_api/call/cutout/<id>    server-sent events       -> `complete` carries the output file
//   GET  /gradio_api/file=<server path>                           -> the PNG

import { cutoutApiUrl } from './cutoutMode';
import type { SegmentRequest, SegmentResult } from './segment';

/** Longest edge sent to the server. */
export const UPLOAD_MAX_EDGE = 1024;
/** Whole request budget, including waking a sleeping free Space. */
export const REMOTE_TIMEOUT_MS = 60_000;

export type RemoteCutoutCode = 'not-configured' | 'timeout' | 'server' | 'network' | 'bad-response';

export class RemoteCutoutError extends Error {
  constructor(message: string, readonly code: RemoteCutoutCode, readonly cause?: unknown) {
    super(message);
    this.name = 'RemoteCutoutError';
  }
}

export interface EncodedUpload {
  blob: Blob;
  width: number;
  height: number;
}

export interface RemoteDeps {
  apiUrl?: string;
  fetch?: typeof fetch;
  /** Photo URL -> JPEG/WebP blob of at most UPLOAD_MAX_EDGE, plus its size. */
  encode?: (imageUrl: string) => Promise<EncodedUpload>;
  /** Returned PNG -> alpha bytes at exactly width x height. */
  decodeAlpha?: (png: Blob, width: number, height: number) => Promise<Uint8ClampedArray>;
  timeoutMs?: number;
  /** Show "waking the server" when /health has not answered after this long. */
  wakeAfterMs?: number;
  /** Pause between /health attempts while the server is waking. */
  retryMs?: number;
}

async function encodeUpload(imageUrl: string): Promise<EncodedUpload> {
  const source = await (await fetch(imageUrl)).blob();
  const bitmap = await createImageBitmap(source);
  const scale = Math.min(1, UPLOAD_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available');
  ctx.fillStyle = '#fff'; // JPEG has no alpha
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode image'))), 'image/jpeg', 0.88);
  });
  return { blob, width, height };
}

async function decodeAlpha(png: Blob, width: number, height: number): Promise<Uint8ClampedArray> {
  const bitmap = await createImageBitmap(png);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas is not available');
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  const rgba = ctx.getImageData(0, 0, width, height).data;
  const alpha = new Uint8ClampedArray(width * height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3];
  return alpha;
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
  });

const API = '/gradio_api';

/** Poll the API description until the Space answers (a sleeping free Space takes up to a minute). */
async function waitUntilAwake(base: string, doFetch: typeof fetch, signal: AbortSignal, onSlow: () => void, wakeAfterMs: number, retryMs: number) {
  const slow = setTimeout(onSlow, wakeAfterMs);
  try {
    while (!signal.aborted) {
      try {
        const res = await doFetch(`${base}${API}/info`, { signal, cache: 'no-store' });
        const body = res.ok ? await res.json().catch(() => null) : null;
        // A sleeping Space answers with an HTML page, not this JSON.
        if (body && body.named_endpoints && body.named_endpoints['/cutout']) return;
      } catch {
        /* still waking up (or briefly offline): try again until the deadline */
      }
      await sleep(retryMs, signal);
    }
  } finally {
    clearTimeout(slow);
  }
}

interface GradioFile {
  path?: string;
  url?: string;
}

/** Last `complete` (or `error`) event of a Gradio server-sent-event stream. */
export function parseGradioEvents(text: string): { event: string; data: unknown } | null {
  let result: { event: string; data: unknown } | null = null;
  for (const block of text.split(/\r?\n\r?\n/)) {
    const event = /^event:\s*(.+)$/m.exec(block)?.[1]?.trim();
    const raw = /^data:\s*(.*)$/m.exec(block)?.[1];
    if (event !== 'complete' && event !== 'error') continue;
    let data: unknown = null;
    try { data = raw ? JSON.parse(raw) : null; } catch { /* keep null */ }
    result = { event, data };
  }
  return result;
}

export async function remoteSegment({ imageUrl, onProgress }: SegmentRequest, deps: RemoteDeps = {}): Promise<SegmentResult> {
  const base = (deps.apiUrl ?? cutoutApiUrl() ?? '').replace(/\/+$/, '');
  if (!base) throw new RemoteCutoutError('The cut-out server is not configured.', 'not-configured');
  const doFetch = deps.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const ctrl = new AbortController();
  let timedOut = false;
  const deadline = setTimeout(() => { timedOut = true; ctrl.abort(); }, deps.timeoutMs ?? REMOTE_TIMEOUT_MS);
  const timeoutError = () => new RemoteCutoutError('The cut-out server did not answer in time.', 'timeout');
  try {
    onProgress?.({ phase: 'uploading', percent: null });
    const { blob, width, height } = await (deps.encode ?? encodeUpload)(imageUrl);
    await waitUntilAwake(base, doFetch, ctrl.signal, () => onProgress?.({ phase: 'waking-server', percent: null }), deps.wakeAfterMs ?? 2500, deps.retryMs ?? 2000);
    if (timedOut) throw timeoutError();

    onProgress?.({ phase: 'uploading', percent: null });
    const form = new FormData();
    form.append('files', blob, 'photo.jpg');
    const up = await doFetch(`${base}${API}/upload`, { method: 'POST', body: form, signal: ctrl.signal });
    if (!up.ok) throw new RemoteCutoutError(`The cut-out server answered ${up.status}.`, 'server');
    const uploaded = (await up.json().catch(() => null)) as unknown;
    const serverPath = Array.isArray(uploaded) && typeof uploaded[0] === 'string' ? (uploaded[0] as string) : null;
    if (!serverPath) throw new RemoteCutoutError('The cut-out server returned an unreadable answer.', 'bad-response');

    onProgress?.({ phase: 'running', percent: null });
    const call = await doFetch(`${base}${API}/call/cutout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: [{ path: serverPath, meta: { _type: 'gradio.FileData' } }] }),
      signal: ctrl.signal,
    });
    if (!call.ok) throw new RemoteCutoutError(`The cut-out server answered ${call.status}.`, 'server');
    const eventId = ((await call.json().catch(() => null)) as { event_id?: string } | null)?.event_id;
    if (!eventId) throw new RemoteCutoutError('The cut-out server returned an unreadable answer.', 'bad-response');

    const stream = await doFetch(`${base}${API}/call/cutout/${encodeURIComponent(eventId)}`, { signal: ctrl.signal });
    if (!stream.ok) throw new RemoteCutoutError(`The cut-out server answered ${stream.status}.`, 'server');
    const outcome = parseGradioEvents(await stream.text());
    if (!outcome || outcome.event === 'error') throw new RemoteCutoutError('The cut-out server could not cut this photo out.', 'server');
    const file = Array.isArray(outcome.data) ? (outcome.data[0] as GradioFile | null) : null;
    if (!file?.path) throw new RemoteCutoutError('The cut-out server returned an unreadable answer.', 'bad-response');

    // Built from the origin we were configured with, never from a URL in the reply.
    const res = await doFetch(`${base}${API}/file=${file.path}`, { signal: ctrl.signal });
    if (!res.ok) throw new RemoteCutoutError(`The cut-out server answered ${res.status}.`, 'server');
    const png = await res.blob();
    const alpha = await (deps.decodeAlpha ?? decodeAlpha)(png, width, height);
    if (alpha.length !== width * height) throw new RemoteCutoutError('The cut-out server returned an unreadable image.', 'bad-response');
    return { width, height, alpha };
  } catch (err) {
    if (err instanceof RemoteCutoutError) throw err;
    if (timedOut) throw timeoutError();
    throw new RemoteCutoutError('Could not reach the cut-out server.', 'network', err);
  } finally {
    clearTimeout(deadline);
  }
}
