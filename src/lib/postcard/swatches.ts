/**
 * The three colours of the paint chips under a plain photo. Pure.
 *
 * Candidates are the photo's muted palette (2 to 4 colours). Three are chosen to be
 * as different as possible (maximise the smallest pairwise distance in CIE Lab).
 * Fewer than three distinct candidates (a flat or near-mono photo) are topped up by
 * stepping lightness of the existing colours, so there are always three clearly
 * different chips. The result is ordered dark to light.
 */
import { extractPalette, hslToRgb, luma, rgbToHsl, type PixelData, type Rgb } from './palette';

function lab({ r, g, b }: Rgb): [number, number, number] {
  const lin = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const R = lin(r), G = lin(g), B = lin(b);
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047);
  const y = f(0.2126 * R + 0.7152 * G + 0.0722 * B);
  const z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

export function labDistance(a: Rgb, b: Rgb): number {
  const p = lab(a), q = lab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/** Smallest Lab distance between two chips that still reads as different colours. */
export const MIN_SWATCH_DISTANCE = 14;

/**
 * Add lightness-stepped copies of the existing colours (same hue and saturation)
 * until there are three distinct ones: try the larger steps first, up or down.
 */
function topUp(colours: Rgb[]): Rgb[] {
  const out = colours.slice();
  const steps = [0.3, -0.3, 0.2, -0.2, 0.42, -0.42, 0.55, -0.55];
  for (const step of steps) {
    if (out.length >= 3) break;
    for (const base of out.slice()) {
      const { h, s, l } = rgbToHsl(base);
      const nl = l + step;
      if (nl < 0.14 || nl > 0.9) continue;
      const next = hslToRgb(h, s, nl);
      if (out.every((c) => labDistance(c, next) >= MIN_SWATCH_DISTANCE)) { out.push(next); break; }
    }
  }
  // Never fewer than three, whatever the photo.
  const { h, s } = rgbToHsl(out[0]);
  for (const l of [0.78, 0.3, 0.55]) if (out.length < 3) out.push(hslToRgb(h, s, l));
  return out;
}

export function pickSwatches(img: PixelData): [Rgb, Rgb, Rgb] {
  let cand = extractPalette(img, 4);
  if (cand.length < 3) cand = topUp(cand);
  let best: Rgb[] = cand.slice(0, 3);
  let bestScore = -1;
  for (let i = 0; i < cand.length; i++)
    for (let j = i + 1; j < cand.length; j++)
      for (let k = j + 1; k < cand.length; k++) {
        const t = [cand[i], cand[j], cand[k]];
        const score = Math.min(labDistance(t[0], t[1]), labDistance(t[0], t[2]), labDistance(t[1], t[2]));
        if (score > bestScore) { bestScore = score; best = t; }
      }
  const sorted = best.sort((a, b) => luma(a) - luma(b));
  return [sorted[0], sorted[1], sorted[2]];
}
