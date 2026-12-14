// Pure sticker compositing: cutout RGBA -> die-cut sticker RGBA with a wobbly
// white border and a thin ink stroke. Works on plain pixel buffers, so it runs
// (and is tested) without a canvas.

import { buildOutlineLoops, type Point } from './contour';
import { dilateMask, maskFromAlpha, padMask } from './mask';

export interface PixelBuffer {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export type RGB = readonly [number, number, number];

export interface StickerOptions {
  /** How far the white border extends past the object, in px. */
  border: number;
  /** Ink stroke width in px. */
  stroke: number;
  /** Peak wobble of the hand-drawn edge in px. */
  wobble: number;
  /** Same seed = same wobble. */
  seed: number;
  /** Ink colour of the thin outline. */
  ink: RGB;
  /** Border fill colour. */
  paper?: RGB;
  alphaThreshold?: number;
}

export const DEFAULT_STICKER_OPTIONS: StickerOptions = {
  border: 12,
  stroke: 2,
  wobble: 1.6,
  seed: 1,
  ink: [40, 36, 32],
  paper: [255, 255, 255],
};

const SUBROWS = 4;

/** Anti-aliased even-odd polygon coverage in [0,1] per pixel. */
export function rasterizeLoops(loops: Point[][], width: number, height: number): Float32Array {
  const cov = new Float32Array(width * height);
  const edges: { x0: number; y0: number; x1: number; y1: number }[] = [];
  for (const loop of loops) {
    for (let i = 0; i < loop.length; i++) {
      const p = loop[i];
      const q = loop[(i + 1) % loop.length];
      if (p.y !== q.y) edges.push({ x0: p.x, y0: p.y, x1: q.x, y1: q.y });
    }
  }
  const weight = 1 / SUBROWS;
  const xs: number[] = [];
  for (let y = 0; y < height; y++) {
    for (let s = 0; s < SUBROWS; s++) {
      const sy = y + (s + 0.5) / SUBROWS;
      xs.length = 0;
      for (const e of edges) {
        if ((e.y0 <= sy && sy < e.y1) || (e.y1 <= sy && sy < e.y0)) {
          xs.push(e.x0 + ((sy - e.y0) * (e.x1 - e.x0)) / (e.y1 - e.y0));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const a = Math.max(0, xs[k]);
        const b = Math.min(width, xs[k + 1]);
        if (b <= a) continue;
        const first = Math.floor(a);
        const last = Math.min(width - 1, Math.ceil(b) - 1);
        for (let x = first; x <= last; x++) {
          const overlap = Math.min(b, x + 1) - Math.max(a, x);
          if (overlap > 0) cov[y * width + x] += overlap * weight;
        }
      }
    }
  }
  for (let i = 0; i < cov.length; i++) if (cov[i] > 1) cov[i] = 1;
  return cov;
}

/** Anti-aliased coverage of a stroke of the given width centred on the closed loops. */
export function strokeLoops(loops: Point[][], width: number, height: number, strokeWidth: number): Float32Array {
  const cov = new Float32Array(width * height);
  const half = strokeWidth / 2;
  const reach = Math.ceil(half + 1);
  for (const loop of loops) {
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i];
      const b = loop[(i + 1) % loop.length];
      const minX = Math.max(0, Math.floor(Math.min(a.x, b.x)) - reach);
      const maxX = Math.min(width - 1, Math.ceil(Math.max(a.x, b.x)) + reach);
      const minY = Math.max(0, Math.floor(Math.min(a.y, b.y)) - reach);
      const maxY = Math.min(height - 1, Math.ceil(Math.max(a.y, b.y)) + reach);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy;
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const px = x + 0.5;
          const py = y + 0.5;
          const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / len2));
          const d = Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
          const c = Math.max(0, Math.min(1, half + 0.5 - d));
          const idx = y * width + x;
          if (c > cov[idx]) cov[idx] = c;
        }
      }
    }
  }
  return cov;
}

/** Margin (px) added on every side of the cutout to hold the border, wobble and stroke. */
export function stickerMargin(opts: StickerOptions): number {
  return Math.ceil(opts.border + opts.wobble * 1.2 + opts.stroke + 2);
}

/**
 * Build the sticker. The result is larger than the cutout by `stickerMargin`
 * on every side; the cutout pixels are drawn on top, unchanged.
 */
export function buildSticker(cutout: PixelBuffer, partial: Partial<StickerOptions> = {}): PixelBuffer {
  const opts: StickerOptions = { ...DEFAULT_STICKER_OPTIONS, ...partial };
  const paper = opts.paper ?? [255, 255, 255];
  const margin = stickerMargin(opts);
  const width = cutout.width + margin * 2;
  const height = cutout.height + margin * 2;

  const mask = padMask(maskFromAlpha(cutout.data, cutout.width, cutout.height, opts.alphaThreshold ?? 128), margin);
  const grown = dilateMask(mask, opts.border);
  const loops = buildOutlineLoops(grown, {
    simplify: 1.2,
    smoothing: 2,
    spacing: 3,
    minArea: 24,
    wobble: { amplitude: opts.wobble, wavelength: 46, seed: opts.seed },
  });

  const fill = rasterizeLoops(loops, width, height);
  const ink = strokeLoops(loops, width, height, opts.stroke);

  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      // Layer 1: paper-white border. Layer 2: ink edge over it.
      const aFill = fill[i];
      const aInk = ink[i];
      let a = aFill;
      let r = paper[0];
      let g = paper[1];
      let b = paper[2];
      if (aInk > 0) {
        const outA = aInk + a * (1 - aInk);
        r = (opts.ink[0] * aInk + r * a * (1 - aInk)) / outA;
        g = (opts.ink[1] * aInk + g * a * (1 - aInk)) / outA;
        b = (opts.ink[2] * aInk + b * a * (1 - aInk)) / outA;
        a = outA;
      }
      // Layer 3: the cutout itself.
      const cx = x - margin;
      const cy = y - margin;
      if (cx >= 0 && cy >= 0 && cx < cutout.width && cy < cutout.height) {
        const ci = (cy * cutout.width + cx) * 4;
        const ca = cutout.data[ci + 3] / 255;
        if (ca > 0) {
          const outA = ca + a * (1 - ca);
          r = (cutout.data[ci] * ca + r * a * (1 - ca)) / outA;
          g = (cutout.data[ci + 1] * ca + g * a * (1 - ca)) / outA;
          b = (cutout.data[ci + 2] * ca + b * a * (1 - ca)) / outA;
          a = outA;
        }
      }
      const o = i * 4;
      out[o] = r;
      out[o + 1] = g;
      out[o + 2] = b;
      out[o + 3] = a * 255;
    }
  }
  return { width, height, data: out };
}
