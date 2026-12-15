import { makeRng } from './prng';
import { luma, type PixelData, type Rgb } from './palette';

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export interface PosterizeOptions {
  seed: number;
  /** Light halftone dither (0..1). */
  halftone?: number;
  /** Random grain (0..1). */
  grain?: number;
  /** Anything lighter than this stays unprinted paper. */
  paperLuma?: number;
  /** Soft irregular edge for photos without a cut-out. */
  softEdge?: boolean;
}

export interface Posterized {
  width: number;
  height: number;
  /** Palette index per pixel, or 255 for unprinted (paper / transparent). */
  index: Uint8Array;
}

/** Smooth noisy radius around the centre: an irregular blob edge. */
function blobRadius(seed: number): (angle: number) => number {
  const rng = makeRng(seed ^ 0x51ed270b);
  const k = Array.from({ length: 5 }, (_, i) => ({ a: (rng() - 0.5) * 0.2 / (1 + i * 0.35), p: rng() * Math.PI * 2, f: i + 2 }));
  return (t) => 0.84 + k.reduce((s, c) => s + c.a * Math.sin(c.f * t + c.p), 0);
}

/**
 * Map every pixel to its nearest palette colour (after a small halftone and grain
 * nudge), leaving light or transparent pixels as bare paper. Pure: pixels in, indices out.
 */
export function posterize(img: PixelData, palette: Rgb[], opts: PosterizeOptions): Posterized {
  const { width, height, data } = img;
  const rng = makeRng(opts.seed);
  const halftone = (opts.halftone ?? 0.5) * 34;
  const grain = (opts.grain ?? 0.5) * 26;
  const paperLuma = opts.paperLuma ?? 0.93;
  const radius = opts.softEdge ? blobRadius(opts.seed) : null;
  const index = new Uint8Array(width * height).fill(255);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const o = i * 4;
      if (data[o + 3] < 128) continue;
      if (radius) {
        const dx = (x + 0.5 - width / 2) / (width / 2);
        const dy = (y + 0.5 - height / 2) / (height / 2);
        const d = Math.hypot(dx, dy);
        const edge = radius(Math.atan2(dy, dx));
        // Feathered, speckled rim instead of a hard rectangle.
        if (d > edge + (rng() - 0.5) * 0.12) continue;
      }
      const nudge = (BAYER4[(y & 3) * 4 + (x & 3)] / 15 - 0.5) * halftone + (rng() - 0.5) * grain;
      const c = { r: data[o] + nudge, g: data[o + 1] + nudge, b: data[o + 2] + nudge };
      if (luma(c) > paperLuma) continue;
      let best = 0, bd = Infinity;
      for (let p = 0; p < palette.length; p++) {
        const q = palette[p];
        const d = (c.r - q.r) ** 2 + (c.g - q.g) ** 2 + (c.b - q.b) ** 2;
        if (d < bd) { bd = d; best = p; }
      }
      index[i] = best;
    }
  }
  return { width, height, index };
}

/** RGBA pixels for one ink layer: `pick` says which palette index each pixel prints in this layer. */
export function layerPixels(p: Posterized, palette: Rgb[], pick: (idx: number) => number | null): Uint8ClampedArray {
  const out = new Uint8ClampedArray(p.width * p.height * 4);
  for (let i = 0; i < p.index.length; i++) {
    const idx = p.index[i];
    if (idx === 255) continue;
    const use = pick(idx);
    if (use === null) continue;
    const c = palette[use];
    out[i * 4] = c.r; out[i * 4 + 1] = c.g; out[i * 4 + 2] = c.b; out[i * 4 + 3] = 255;
  }
  return out;
}
