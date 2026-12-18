import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const libLoaded = vi.fn();
const pipelineMock = vi.fn();

vi.mock('@huggingface/transformers', () => {
  libLoaded();
  return {
    env: {} as Record<string, unknown>,
    pipeline: (...args: unknown[]) => pipelineMock(...args),
  };
});

import {
  createDownloadTracker,
  DEFAULT_SEGMENT_CONFIG,
  realSegment,
  resetSegmentCache,
  resolveSegmentConfig,
  SegmentError,
  segmentImage,
  canRunLocalModel,
} from '@/lib/sticker/segment';

beforeEach(() => {
  libLoaded.mockClear();
  pipelineMock.mockReset();
  resetSegmentCache();
});
afterEach(() => {
  delete window.__EOL_STICKER_SEGMENT__;
});

describe('sticker segmentation loader', () => {
  it('does not import the ML library until segmentation runs (lazy boundary)', async () => {
    expect(libLoaded).not.toHaveBeenCalled();
    const run = vi.fn(async () => ({ data: new Uint8ClampedArray([1, 2, 3, 200]), width: 1, height: 1, channels: 4 }));
    pipelineMock.mockResolvedValue(run);
    const progress = vi.fn();
    const res = await realSegment({ imageUrl: 'blob:x', onProgress: progress });
    expect(libLoaded).toHaveBeenCalledTimes(1);
    expect(pipelineMock).toHaveBeenCalledWith(
      'background-removal',
      DEFAULT_SEGMENT_CONFIG.modelId,
      expect.objectContaining({ dtype: DEFAULT_SEGMENT_CONFIG.dtype }),
    );
    expect(Array.from(res.alpha)).toEqual([200]);
    expect(progress.mock.calls.map((c) => c[0].phase)).toEqual(['loading-library', 'downloading-model', 'running']);
  });

  it('loads the model once and reuses it for the next photo', async () => {
    const run = vi.fn(async () => ({ data: new Uint8ClampedArray([0, 0, 0, 255]), width: 1, height: 1, channels: 4 }));
    pipelineMock.mockResolvedValue(run);
    await realSegment({ imageUrl: 'a' });
    await realSegment({ imageUrl: 'b' });
    expect(pipelineMock).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('maps a model load failure to a clear error and allows a retry', async () => {
    pipelineMock.mockRejectedValueOnce(new Error('Failed to fetch'));
    await expect(realSegment({ imageUrl: 'a' })).rejects.toBeInstanceOf(SegmentError);
    const run = vi.fn(async () => ({ data: new Uint8ClampedArray([0, 0, 0, 9]), width: 1, height: 1, channels: 4 }));
    pipelineMock.mockResolvedValue(run);
    const res = await realSegment({ imageUrl: 'a' });
    expect(res.alpha[0]).toBe(9);
  });

  it('rejects model output without an alpha channel', async () => {
    pipelineMock.mockResolvedValue(async () => ({ data: new Uint8ClampedArray(3), width: 1, height: 1, channels: 3 }));
    await expect(realSegment({ imageUrl: 'a' })).rejects.toBeInstanceOf(SegmentError);
  });

  it('segmentImage uses the dev/test window hook instead of the library', async () => {
    window.__EOL_STICKER_SEGMENT__ = async () => ({ width: 2, height: 1, alpha: new Uint8ClampedArray([255, 0]) });
    const res = await segmentImage({ imageUrl: 'x' });
    expect(res.width).toBe(2);
    expect(pipelineMock).not.toHaveBeenCalled();
  });

  it('model id, host and dtype are configurable', () => {
    expect(resolveSegmentConfig({})).toEqual({ ...DEFAULT_SEGMENT_CONFIG, host: undefined });
    expect(
      resolveSegmentConfig({ VITE_STICKER_MODEL_ID: 'me/u2netp', VITE_STICKER_MODEL_HOST: 'https://m.example/', VITE_STICKER_MODEL_DTYPE: 'q8' }),
    ).toEqual({ modelId: 'me/u2netp', host: 'https://m.example/', dtype: 'q8' });
  });

  it('download tracker combines per-file progress into one percentage', () => {
    const seen: number[] = [];
    const track = createDownloadTracker((p) => seen.push(p));
    track({ status: 'progress', file: 'a.onnx', loaded: 50, total: 100 });
    track({ status: 'progress', file: 'b.json', loaded: 0, total: 100 });
    track({ status: 'done', file: 'b.json' });
    track({ status: 'done', file: 'a.onnx' });
    expect(seen).toEqual([50, 25, 75, 100]);
  });
});

describe('phone guard (the in-browser model crashed iPhone Safari)', () => {
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  const IPAD_DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
  const DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

  it('only desktop-class devices may load the local model', () => {
    expect(canRunLocalModel({ userAgent: IPHONE, maxTouchPoints: 5 })).toBe(false);
    expect(canRunLocalModel({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari/537.36', maxTouchPoints: 5 })).toBe(false);
    expect(canRunLocalModel({ userAgent: IPAD_DESKTOP_UA, maxTouchPoints: 5 })).toBe(false);
    expect(canRunLocalModel({ userAgent: DESKTOP, maxTouchPoints: 0, deviceMemory: 4 })).toBe(false);
    expect(canRunLocalModel({ userAgent: DESKTOP, maxTouchPoints: 0, deviceMemory: 8 })).toBe(true);
    expect(canRunLocalModel({ userAgent: IPAD_DESKTOP_UA, maxTouchPoints: 0 })).toBe(true);
  });

  it('on an iPhone the model library is never imported', async () => {
    const ua = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE);
    try {
      await expect(realSegment({ imageUrl: 'blob:x' })).rejects.toBeInstanceOf(SegmentError);
      expect(libLoaded).not.toHaveBeenCalled();
      expect(pipelineMock).not.toHaveBeenCalled();
    } finally {
      ua.mockRestore();
    }
  });
});
