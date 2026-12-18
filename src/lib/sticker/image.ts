// Browser-only glue for the sticker prototype: decode a photo, draw pixel
// buffers, export PNG, resolve the ink colour from design tokens. Kept apart
// from the pure helpers so those stay testable without a canvas.

import type { PixelBuffer, RGB } from './composite';
import { maskBounds, createMask } from './mask';

export const MAX_PHOTO_EDGE = 1024;

export interface LoadedPhoto {
  pixels: PixelBuffer;
  /** Object URL of the downscaled photo (revoke with URL.revokeObjectURL). */
  url: string;
}

export function fitWithin(width: number, height: number, maxEdge: number): { width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode image'))), 'image/png');
  });
}

export async function loadPhoto(file: Blob): Promise<LoadedPhoto> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const { width, height } = fitWithin(bitmap.width, bitmap.height, MAX_PHOTO_EDGE);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas is not available');
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  const img = ctx.getImageData(0, 0, width, height);
  const blob = await canvasToBlob(canvas);
  return { pixels: { width, height, data: img.data }, url: URL.createObjectURL(blob) };
}

export function drawPixels(canvas: HTMLCanvasElement, buf: PixelBuffer) {
  canvas.width = buf.width;
  canvas.height = buf.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(buf.data), buf.width, buf.height), 0, 0);
}

/** Crop a buffer to the bounding box of its non-transparent pixels. */
export function cropToContent(buf: PixelBuffer, pad = 2): PixelBuffer {
  const m = createMask(buf.width, buf.height);
  for (let i = 0; i < buf.width * buf.height; i++) m.data[i] = buf.data[i * 4 + 3] > 8 ? 1 : 0;
  const b = maskBounds(m);
  if (!b) return buf;
  const x0 = Math.max(0, b.x - pad);
  const y0 = Math.max(0, b.y - pad);
  const x1 = Math.min(buf.width, b.x + b.width + pad);
  const y1 = Math.min(buf.height, b.y + b.height + pad);
  const w = x1 - x0;
  const h = y1 - y0;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const from = ((y0 + y) * buf.width + x0) * 4;
    data.set(buf.data.subarray(from, from + w * 4), y * w * 4);
  }
  return { width: w, height: h, data };
}

export async function pixelsToPngBlob(buf: PixelBuffer): Promise<Blob> {
  const canvas = document.createElement('canvas');
  drawPixels(canvas, buf);
  return canvasToBlob(canvas);
}

/**
 * Encode a pixel buffer as WebP (alpha kept), scaled down so its longest edge
 * is at most `maxEdge`, lowering quality until it is under `maxBytes`. A browser
 * that cannot encode WebP (older Safari) returns a PNG from toBlob: that is
 * returned as is, so check `blob.type`.
 */
export async function pixelsToWebpBlob(buf: PixelBuffer, maxEdge: number, maxBytes: number): Promise<Blob> {
  const full = document.createElement('canvas');
  drawPixels(full, buf);
  let canvas = full;
  const { width, height } = fitWithin(buf.width, buf.height, maxEdge);
  if (width !== buf.width || height !== buf.height) {
    canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is not available');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(full, 0, 0, width, height);
  }
  let out: Blob | null = null;
  for (const quality of [0.85, 0.75, 0.62]) {
    out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', quality));
    if (!out) throw new Error('Could not encode image');
    if (out.type !== 'image/webp' || out.size <= maxBytes) break;
  }
  return out as Blob;
}

function luminance([r, g, b]: RGB) {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function resolveToken(name: string): RGB | null {
  const probe = document.createElement('span');
  probe.style.color = `hsl(var(${name}))`;
  probe.style.display = 'none';
  document.body.appendChild(probe);
  const rgb = getComputedStyle(probe).color.match(/[\d.]+/g);
  probe.remove();
  if (!rgb || rgb.length < 3) return null;
  return [Number(rgb[0]), Number(rgb[1]), Number(rgb[2])];
}

/**
 * Ink colour for the sticker outline, taken from design tokens. The exported
 * PNG sits on any background, so always pick the dark one of foreground /
 * background (in dark mode the foreground token is light).
 */
export function resolveInkColor(): RGB | undefined {
  const fg = resolveToken('--foreground');
  const bg = resolveToken('--background');
  const candidates = [fg, bg].filter((c): c is RGB => c !== null);
  if (candidates.length === 0) return undefined;
  return candidates.reduce((a, b) => (luminance(a) <= luminance(b) ? a : b));
}
