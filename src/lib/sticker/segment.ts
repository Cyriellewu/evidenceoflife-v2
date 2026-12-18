// Segmentation entry point for the sticker prototype and keepsakes.
//
// With VITE_CUTOUT_API_URL set, photos are cut out by that server (remoteCutout.ts).
// Otherwise, on desktop-class devices only, the in-browser model runs: nothing
// here imports the ML library at module load; @huggingface/transformers
// (Apache-2.0) is pulled in with a dynamic import only when the local model
// actually runs. Phones and tablets never load it (it exhausts memory in iOS
// Safari and the page crashes).

import { isPhoneClassDevice, resolveCutoutMode } from './cutoutMode';
import { remoteSegment } from './remoteCutout';

export interface SegmentConfig {
  /** Hugging Face style model id, or a path under `host`. */
  modelId: string;
  /** Optional base URL to load models from instead of huggingface.co (self-hosted mirror). */
  host?: string;
  /** ONNX weight precision. Smaller dtypes download less. */
  dtype: string;
}

// BiRefNet-lite ONNX export for transformers.js. BiRefNet is MIT licensed; check
// the model card before swapping in another model (RMBG-1.4 is non-commercial).
export const DEFAULT_SEGMENT_CONFIG: SegmentConfig = {
  modelId: 'onnx-community/BiRefNet_lite-ONNX',
  dtype: 'fp16',
};

export function resolveSegmentConfig(env: Record<string, string | undefined> = import.meta.env): SegmentConfig {
  return {
    modelId: env.VITE_STICKER_MODEL_ID || DEFAULT_SEGMENT_CONFIG.modelId,
    host: env.VITE_STICKER_MODEL_HOST || DEFAULT_SEGMENT_CONFIG.host,
    dtype: env.VITE_STICKER_MODEL_DTYPE || DEFAULT_SEGMENT_CONFIG.dtype,
  };
}

export type SegmentPhase = 'loading-library' | 'downloading-model' | 'uploading' | 'waking-server' | 'running';

export interface SegmentProgress {
  phase: SegmentPhase;
  /** 0..100 for the model download, otherwise null (unknown). */
  percent: number | null;
}

export interface SegmentResult {
  width: number;
  height: number;
  /** One alpha byte per pixel (0..255), row-major, at `width` x `height`. */
  alpha: Uint8ClampedArray;
}

export interface SegmentRequest {
  /** Image URL (an object URL of the picked photo). */
  imageUrl: string;
  config?: Partial<SegmentConfig>;
  onProgress?: (p: SegmentProgress) => void;
}

export type SegmentFn = (req: SegmentRequest) => Promise<SegmentResult>;

declare global {
  interface Window {
    /** Dev/test only: replaces the real segmenter. Ignored in production builds. */
    __EOL_STICKER_SEGMENT__?: SegmentFn;
  }
}

export class SegmentError extends Error {
  constructor(message: string, readonly cause?: unknown, readonly code?: 'phone-unsupported') {
    super(message);
    this.name = 'SegmentError';
  }
}

interface ProgressEvent {
  status?: string;
  file?: string;
  progress?: number;
  loaded?: number;
  total?: number;
}

/** Combine per-file progress events into one overall percentage. */
export function createDownloadTracker(onPercent: (pct: number) => void) {
  const files = new Map<string, { loaded: number; total: number }>();
  return (e: ProgressEvent) => {
    if (!e.file) return;
    if (e.status === 'progress' || e.status === 'done') {
      const total = e.total ?? files.get(e.file)?.total ?? 0;
      const loaded = e.status === 'done' ? total : (e.loaded ?? 0);
      files.set(e.file, { loaded, total });
      let sumLoaded = 0;
      let sumTotal = 0;
      for (const f of files.values()) {
        sumLoaded += f.loaded;
        sumTotal += f.total;
      }
      if (sumTotal > 0) onPercent(Math.max(0, Math.min(100, Math.round((sumLoaded / sumTotal) * 100))));
    }
  };
}

/**
 * The in-browser model needs hundreds of MB of memory; phones and tablets
 * (iOS Safari above all) kill the page instead ("this webpage repeatedly had a
 * problem"). Only desktop-class devices may load it.
 */
export function canRunLocalModel(nav: Pick<Navigator, 'userAgent' | 'maxTouchPoints'> & { deviceMemory?: number } | undefined =
  typeof navigator !== 'undefined' ? navigator : undefined): boolean {
  if (!nav) return false;
  const ua = nav.userAgent || '';
  if (/iPhone|iPad|iPod|Android|Mobile/i.test(ua)) return false;
  // iPadOS reports a Mac user agent; it is the Mac with a touch screen.
  if (/Macintosh/.test(ua) && (nav.maxTouchPoints ?? 0) > 1) return false;
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4) return false;
  return true;
}

let cached: { key: string; promise: Promise<(url: string) => Promise<{ data: ArrayLike<number>; width: number; height: number; channels: number }>> } | null = null;

export const realSegment: SegmentFn = async ({ imageUrl, config, onProgress }) => {
  // Never load the local model on a phone or tablet: it crashes the page there.
  if (isPhoneClassDevice()) {
    throw new SegmentError('Cut out is not available on phones yet.', undefined, 'phone-unsupported');
  }
  const cfg = { ...resolveSegmentConfig(), ...config };
  const key = JSON.stringify(cfg);
  if (!canRunLocalModel()) {
    throw new SegmentError('Cut-out is not available on this device yet.');
  }
  try {
    if (!cached || cached.key !== key) {
      onProgress?.({ phase: 'loading-library', percent: null });
      const promise = (async () => {
        const tf = await import('@huggingface/transformers');
        if (cfg.host) tf.env.remoteHost = cfg.host;
        tf.env.allowLocalModels = false;
        const track = createDownloadTracker((percent) => onProgress?.({ phase: 'downloading-model', percent }));
        onProgress?.({ phase: 'downloading-model', percent: 0 });
        const device = typeof navigator !== 'undefined' && 'gpu' in navigator ? 'webgpu' : 'wasm';
        // The pipeline's option types are very large unions; the options used here are stable.
        const pipe = await (tf.pipeline as (task: string, model: string, opts: object) => Promise<unknown>)(
          'background-removal',
          cfg.modelId,
          { dtype: cfg.dtype, device, progress_callback: track },
        );
        return pipe as (url: string) => Promise<{ data: ArrayLike<number>; width: number; height: number; channels: number }>;
      })();
      cached = { key, promise };
      promise.catch(() => {
        if (cached?.promise === promise) cached = null;
      });
    }
    const run = await cached.promise;
    onProgress?.({ phase: 'running', percent: null });
    const img = await run(imageUrl);
    const { data, width, height, channels } = img;
    if (channels < 4) throw new Error('Model output has no alpha channel');
    const alpha = new Uint8ClampedArray(width * height);
    for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * channels + 3];
    return { width, height, alpha };
  } catch (err) {
    throw new SegmentError(
      'Could not load or run the cut-out model. Check your connection (it downloads once, then is cached) and try again.',
      err,
    );
  }
};

/** Whether the UI should offer cut-out at all on this device. */
export function cutOutAvailable(): boolean {
  const mode = resolveCutoutMode();
  if (mode === 'hook' || mode === 'server') return true;
  return mode === 'local' && canRunLocalModel();
}

/** Entry point used by the UI. In dev/test builds a window hook can stand in for the model. */
export const segmentImage: SegmentFn = (req) => {
  const mode = resolveCutoutMode();
  if (mode === 'hook' && window.__EOL_STICKER_SEGMENT__) return window.__EOL_STICKER_SEGMENT__(req);
  if (mode === 'server') return remoteSegment(req);
  return realSegment(req);
};

/** Test helper: forget the cached pipeline. */
export function resetSegmentCache() {
  cached = null;
}
