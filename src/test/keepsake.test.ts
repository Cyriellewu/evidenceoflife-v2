import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const segmentImage = vi.fn();
vi.mock('@/lib/sticker/segment', () => ({ segmentImage: (...a: unknown[]) => segmentImage(...a) }));
const pixelsToWebpBlob = vi.fn();
const revoke = vi.fn();
let photoSide = 4;
vi.mock('@/lib/sticker/image', () => ({
  loadPhoto: async () => ({ pixels: { width: photoSide, height: photoSide, data: new Uint8ClampedArray(photoSide * photoSide * 4).fill(200) }, url: 'blob:photo' }),
  cropToContent: (b: unknown) => b,
  pixelsToWebpBlob: (...a: unknown[]) => pixelsToWebpBlob(...a),
  resolveInkColor: () => [10, 10, 10],
}));

import { KEEPSAKE_MAX_BYTES, KEEPSAKE_MAX_EDGE, makeKeepsake } from '@/lib/sticker/keepsake';
import { keepsakeMomentId } from '@/lib/keepsakeCapture';

const photo = () => new Blob(['original-photo'], { type: 'image/png' });
/** A 2x2 subject in the middle of the 4x4 photo (a quarter of the frame). */
const centredSubject = () => {
  const a = new Uint8ClampedArray(16);
  for (const i of [5, 6, 9, 10]) a[i] = 255;
  return a;
};

beforeEach(() => {
  segmentImage.mockReset();
  pixelsToWebpBlob.mockReset();
  pixelsToWebpBlob.mockResolvedValue(new Blob(['webp'], { type: 'image/webp' }));
  revoke.mockReset();
  URL.revokeObjectURL = revoke;
});
afterEach(() => vi.clearAllMocks());

describe('makeKeepsake', () => {
  it('cuts the main object out and returns a small WebP', async () => {
    segmentImage.mockResolvedValue({ width: 4, height: 4, alpha: centredSubject() });
    const onProgress = vi.fn();
    const out = await makeKeepsake(photo(), { onProgress });
    expect(out).not.toBeNull();
    expect(out!.type).toBe('image/webp');
    // The size budget is handed to the encoder (768 px edge, under 300 KB).
    expect(pixelsToWebpBlob).toHaveBeenCalledTimes(1);
    const [buf, edge, bytes] = pixelsToWebpBlob.mock.calls[0] as [{ width: number; height: number }, number, number];
    expect(edge).toBe(KEEPSAKE_MAX_EDGE);
    expect(bytes).toBe(KEEPSAKE_MAX_BYTES);
    // The die-cut edge adds a margin around the 4x4 photo.
    expect(buf.width).toBeGreaterThan(4);
    expect(segmentImage.mock.calls[0][0]).toMatchObject({ imageUrl: 'blob:photo' });
    expect(revoke).toHaveBeenCalledWith('blob:photo');
  });

  it('keeps a landscape as a photo: a cut-out covering the whole frame makes no sticker', async () => {
    segmentImage.mockResolvedValue({ width: 4, height: 4, alpha: new Uint8ClampedArray(16).fill(255) });
    const onScene = vi.fn();
    expect(await makeKeepsake(photo(), { onScene })).toBeNull();
    expect(onScene).toHaveBeenCalledTimes(1);
    expect(pixelsToWebpBlob).not.toHaveBeenCalled();
    expect(revoke).toHaveBeenCalledWith('blob:photo');
  });

  it('a big subject that does not run off every edge is still a sticker (3 of 4 columns)', async () => {
    segmentImage.mockResolvedValue({ width: 4, height: 4, alpha: Uint8ClampedArray.from({ length: 16 }, (_, i) => (i % 4 < 3 ? 255 : 0)) });
    const onScene = vi.fn();
    expect(await makeKeepsake(photo(), { onScene })).not.toBeNull();
    expect(onScene).not.toHaveBeenCalled();
  });

  it('a speck-sized cut-out (most landscapes come back like this) makes no sticker', async () => {
    photoSide = 20;
    try {
      // A 2x2 piece on a 20x20 photo is 1% of the frame.
      const alpha = new Uint8ClampedArray(400);
      for (const i of [42, 43, 62, 63]) alpha[i] = 255;
      segmentImage.mockResolvedValue({ width: 20, height: 20, alpha });
      expect(await makeKeepsake(photo())).toBeNull();
      expect(pixelsToWebpBlob).not.toHaveBeenCalled();
    } finally {
      photoSide = 4;
    }
  });

  it('returns null when the model fails, so the caller can save the photo as it is', async () => {
    segmentImage.mockRejectedValue(new Error('Could not load or run the cut-out model.'));
    expect(await makeKeepsake(photo())).toBeNull();
    expect(pixelsToWebpBlob).not.toHaveBeenCalled();
    expect(revoke).toHaveBeenCalledWith('blob:photo');
  });

  it('reports why a keepsake failed (the caller still gets null)', async () => {
    const boom = new Error('server down');
    segmentImage.mockRejectedValue(boom);
    const onError = vi.fn();
    expect(await makeKeepsake(photo(), { onError })).toBeNull();
    expect(onError).toHaveBeenCalledWith(boom);
  });

  it('returns null when no clear object is found', async () => {
    segmentImage.mockResolvedValue({ width: 4, height: 4, alpha: new Uint8ClampedArray(16) });
    expect(await makeKeepsake(photo())).toBeNull();
    expect(pixelsToWebpBlob).not.toHaveBeenCalled();
  });

  it('returns null when cancelled', async () => {
    const ctrl = new AbortController();
    segmentImage.mockImplementation(async () => {
      ctrl.abort();
      return { width: 4, height: 4, alpha: new Uint8ClampedArray(16).fill(255) };
    });
    expect(await makeKeepsake(photo(), { signal: ctrl.signal })).toBeNull();
    expect(pixelsToWebpBlob).not.toHaveBeenCalled();
  });
});

describe('keepsakeMomentId', () => {
  it('is the same for the same photo and person, different otherwise', async () => {
    const a = await keepsakeMomentId('user-1', photo());
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(await keepsakeMomentId('user-1', photo())).toBe(a);
    expect(await keepsakeMomentId('user-2', photo())).not.toBe(a);
    expect(await keepsakeMomentId('user-1', new Blob(['another photo'], { type: 'image/png' }))).not.toBe(a);
  });
});
