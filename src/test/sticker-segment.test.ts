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
