import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shrinkPhoto } from '@/lib/momentPhotos';

// jsdom has no canvas: fake the two calls shrinkPhoto uses and record the
// encoder type it asks for.
let requested: string[] = [];
let encode: (type: string) => Blob | null;
const big = (type: string) => new Blob([new Uint8Array(600 * 1024)], { type });

beforeEach(() => {
  requested = [];
  encode = (type) => new Blob([new Uint8Array(50 * 1024)], { type });
  vi.stubGlobal('createImageBitmap', async () => ({ width: 3000, height: 2000, close: () => {} }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: () => {} } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (cb: BlobCallback, type?: string) {
    requested.push(type ?? '');
    cb(encode(type ?? ''));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('shrinkPhoto', () => {
  it('keeps a PNG as WebP (transparency survives), never JPEG', async () => {
    const out = await shrinkPhoto(big('image/png'), 'image/png');
    expect(requested).toEqual(['image/webp']);
    expect(out?.type).toBe('image/webp');
  });

  it('keeps a WebP as WebP', async () => {
    const out = await shrinkPhoto(big('image/webp'), 'image/webp');
    expect(requested).toEqual(['image/webp']);
    expect(out?.type).toBe('image/webp');
  });

  it('uploads the original when the browser cannot encode WebP (returns a PNG)', async () => {
    encode = () => new Blob([new Uint8Array(50 * 1024)], { type: 'image/png' });
    expect(await shrinkPhoto(big('image/png'), 'image/png')).toBeNull();
  });

  it('still turns a large JPEG into a smaller JPEG', async () => {
    const out = await shrinkPhoto(big('image/jpeg'), 'image/jpeg');
    expect(requested).toEqual(['image/jpeg']);
    expect(out?.type).toBe('image/jpeg');
  });

  it('leaves small files alone', async () => {
    expect(await shrinkPhoto(new Blob(['x'], { type: 'image/png' }), 'image/png')).toBeNull();
    expect(requested).toEqual([]);
  });
});
