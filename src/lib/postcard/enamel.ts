/**
 * Enamel-badge maths: flat colours from the palette, a dilated gold rim and the
 * badge pixels. Pure (arrays in, arrays out): the template only blits the result.
 */
import { hslToRgb, luma, rgbToHsl, type PixelData, type Rgb } from './palette';
import { labelComponents } from '../sticker/mask';

const dist2 = (a: Rgb, b: Rgb) => (a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2;

/** A muted antique gold (never bright yellow). */
export const GOLD: Rgb = { r: 164, g: 138, b: 90 };
const GOLD_HI: Rgb = { r: 214, g: 190, b: 132 };
const GOLD_LO: Rgb = { r: 104, g: 80, b: 44 };

/**
 * The 3 to 5 flat enamel colours: the muted palette itself, plus one soft cream
 * (a tint of the lightest colour) when the palette has fewer than three. Darkest first.
 */
export function enamelColours(palette: Rgb[]): Rgb[] {
  const base = palette.length ? palette.slice(0, 5) : [{ r: 110, g: 100, b: 90 }];
  const out = base.slice();
  const lightest = out.reduce((a, c) => (luma(c) > luma(a) ? c : a));
  const { h } = rgbToHsl(lightest);
  const cream = hslToRgb(h, 0.22, 0.8);
  while (out.length < 3) {
    out.push(out.length === 1 ? cream : hslToRgb(h, 0.3, 0.34));
  }
  return out.sort((a, b) => luma(a) - luma(b)).slice(0, 5);
}

/** Index of the nearest enamel colour. */
function nearestIndex(c: Rgb, colours: Rgb[]): number {
  let best = 0, bd = Infinity;
  colours.forEach((q, i) => {
    const d = dist2(c, q);
    if (d < bd) { bd = d; best = i; }
  });
  return best;
}

export const NO_COLOUR = 255;

/**
 * Snap every opaque pixel to its nearest enamel colour, then smooth with two
 * 3x3 majority passes so each colour is one flat region, not speckle.
 * Transparent pixels stay NO_COLOUR.
 */
export function quantiseToEnamel(img: PixelData, colours: Rgb[]): Uint8Array {
  const { data, width: w, height: h } = img;
  let idx = new Uint8Array(w * h).fill(NO_COLOUR);
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    if (data[o + 3] >= 128) idx[i] = nearestIndex({ r: data[o], g: data[o + 1], b: data[o + 2] }, colours);
  }
  const counts = new Uint16Array(colours.length);
  for (let pass = 0; pass < 2; pass++) {
    const next = idx.slice();
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (idx[i] === NO_COLOUR) continue;
        counts.fill(0);
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const v = idx[i + dy * w + dx];
            if (v !== NO_COLOUR) counts[v]++;
          }
        let best = idx[i];
        for (let k = 0; k < colours.length; k++) if (counts[k] > counts[best]) best = k;
        next[i] = best;
      }
    idx = next;
  }
  return idx;
}

/** Opaque-pixel mask from RGBA. */
export function alphaMask(img: PixelData): Uint8Array {
  const m = new Uint8Array(img.width * img.height);
  for (let i = 0; i < m.length; i++) m[i] = img.data[i * 4 + 3] >= 128 ? 1 : 0;
  return m;
}

/**
 * Grow a mask by a disc of `radius` pixels (a rim around the alpha edge). Only
 * edge pixels stamp the disc, so it stays cheap. The result contains the input.
 */
export function dilateMask(mask: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  const out = mask.slice();
  const r = Math.max(0, Math.round(radius));
  const offsets: Array<[number, number]> = [];
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r) offsets.push([dx, dy]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1 || !mask[y * w + x - 1] || !mask[y * w + x + 1] || !mask[(y - 1) * w + x] || !mask[(y + 1) * w + x];
      if (!edge) continue;
      for (const [dx, dy] of offsets) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h) out[ny * w + nx] = 1;
      }
    }
  return out;
}

/** Bounding box of the opaque pixels as fractions of the image (0..1), or null when nothing is opaque. */
export function alphaBounds(img: PixelData, minAlpha = 128): { x0: number; y0: number; x1: number; y1: number } | null {
  const { data, width: w, height: h } = img;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3] >= minAlpha) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return x1 < 0 ? null : { x0: x0 / w, y0: y0 / h, x1: (x1 + 1) / w, y1: (y1 + 1) / h };
}

export const countSet = (m: Uint8Array) => m.reduce((n, v) => n + (v ? 1 : 0), 0);

/** The linen panel's colour: the darkest palette colour, darkened further and slightly calmed. */
export function linenColour(palette: Rgb[]): Rgb {
  const darkest = palette.reduce((a, c) => (luma(c) < luma(a) ? c : a), palette[0] ?? { r: 90, g: 84, b: 76 });
  const { h, s, l } = rgbToHsl(darkest);
  let c = hslToRgb(h, Math.min(0.3, s * 0.7), Math.min(0.15, l * 0.42));
  let guard = 0;
  while (luma(c) >= luma(darkest) * 0.7 && guard++ < 8) c = { r: c.r * 0.85, g: c.g * 0.85, b: c.b * 0.85 };
  return c;
}

/**
 * Clear opaque specks and hair-thin strokes (steam, stray fragments): connected
 * components under `minShare` of the subject's area. They would only balloon
 * once the rim is grown. Returns a copy; the input is untouched.
 */
export function dropSmallComponents(img: PixelData, minShare = 0.015): PixelData {
  const { width: w, height: h } = img;
  const comp = labelComponents({ width: w, height: h, data: alphaMask(img) });
  const total = comp.areas.reduce((a, b) => a + b, 0);
  const data = Uint8ClampedArray.from(img.data as ArrayLike<number>);
  for (let i = 0; i < w * h; i++) {
    const id = comp.labels[i];
    if (id && comp.areas[id] < total * minShare) data[i * 4 + 3] = 0;
  }
  return { data, width: w, height: h };
}

/** Crop to the opaque bounds so the badge is centred on what is left. */
export function trimToSubject(img: PixelData): PixelData {
  const b = alphaBounds(img);
  if (!b) return img;
  const x0 = Math.floor(b.x0 * img.width), y0 = Math.floor(b.y0 * img.height);
  const x1 = Math.ceil(b.x1 * img.width), y1 = Math.ceil(b.y1 * img.height);
  const w = x1 - x0, h = y1 - y0;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const s = ((y + y0) * img.width + x + x0) * 4;
      data.set([img.data[s], img.data[s + 1], img.data[s + 2], img.data[s + 3]], (y * w + x) * 4);
    }
  return { data, width: w, height: h };
}

export interface BadgePixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  /** The enamel colour index per pixel (NO_COLOUR outside the subject). */
  colourIndex: Uint8Array;
  /** The dilated rim mask (rim + subject). */
  rimMask: Uint8Array;
  alpha: Uint8Array;
  rimWidth: number;
}

/**
 * Build the badge: `inner` is the cut-out (RGBA); the result is padded by the rim
 * so nothing is clipped. Flat enamel fills, a gold rim, a highlight on the rim's upper-left inner edge and a shadow on its
 * lower-right. No gradients inside any fill, no extra lines or highlights.
 */
export function buildBadge(source: PixelData, colours: Rgb[], rimWidth: number): BadgePixels {
  const inner = trimToSubject(dropSmallComponents(source));
  const pad = Math.round(rimWidth) + 2;
  const w = inner.width + pad * 2;
  const h = inner.height + pad * 2;
  const padded = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < inner.height; y++)
    for (let x = 0; x < inner.width; x++) {
      const s = (y * inner.width + x) * 4, d = ((y + pad) * w + x + pad) * 4;
      padded[d] = inner.data[s]; padded[d + 1] = inner.data[s + 1]; padded[d + 2] = inner.data[s + 2]; padded[d + 3] = inner.data[s + 3];
    }
  const px: PixelData = { data: padded, width: w, height: h };
  const alpha = alphaMask(px);
  const colourIndex = quantiseToEnamel(px, colours);
  const rimMask = dilateMask(alpha, w, h, rimWidth);

  const out = new Uint8ClampedArray(w * h * 4);
  const put = (i: number, c: Rgb, a = 255) => { out[i * 4] = c.r; out[i * 4 + 1] = c.g; out[i * 4 + 2] = c.b; out[i * 4 + 3] = a; };
  const t = Math.max(2, Math.round(rimWidth * 0.18)); // bevel thickness
  const inAlpha = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && alpha[y * w + x] === 1;
  const idxAt = (x: number, y: number) => (x >= 0 && y >= 0 && x < w && y < h ? colourIndex[y * w + x] : NO_COLOUR);

  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!rimMask[i]) continue;
      if (alpha[i]) {
        put(i, colours[idxAt(x, y)]);
      } else {
        let g = GOLD;
        // The enamel sits below the rim: its upper-left inner edge catches light, its lower-right is in shade.
        if (inAlpha(x + t, y + t)) g = GOLD_HI;
        else if (inAlpha(x - t, y - t)) g = GOLD_LO;
        put(i, g);
      }
    }

  return { data: out, width: w, height: h, colourIndex, rimMask, alpha, rimWidth };
}
