/**
 * Palette extraction: median-cut on a downsampled image, then muted (lower
 * saturation, clamped lightness) so the print looks like soft riso ink. Pure.
 */
export interface Rgb { r: number; g: number; b: number }
export interface PixelData { data: ArrayLike<number>; width: number; height: number }

export const hex = ({ r, g, b }: Rgb) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

export function rgbToHsl({ r, g, b }: Rgb): { h: number; s: number; l: number } {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === R ? ((G - B) / d + (G < B ? 6 : 0)) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return { h: h / 6, s, l };
}

export function hslToRgb(h: number, s: number, l: number): Rgb {
  if (s === 0) return { r: l * 255, g: l * 255, b: l * 255 };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    const x = (t + 1) % 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  return { r: f(h + 1 / 3) * 255, g: f(h) * 255, b: f(h - 1 / 3) * 255 };
}

export const luma = ({ r, g, b }: Rgb) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

const MAX_SAT = 0.42;
const MIN_L = 0.24;
const MAX_L = 0.74;

/** Soften one colour into riso territory: capped saturation, never black, never paper. */
export function muteColour(c: Rgb): Rgb {
  const { h, s, l } = rgbToHsl(c);
  return hslToRgb(h, Math.min(s * 0.75, MAX_SAT), Math.min(MAX_L, Math.max(MIN_L, l)));
}

const dist2 = (a: Rgb, b: Rgb) => (a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2;

/** Opaque, not-quite-paper pixels, subsampled to at most ~maxSamples. */
function samplePixels({ data, width, height }: PixelData, maxSamples = 6000): Rgb[] {
  const total = width * height;
  const stride = Math.max(1, Math.floor(total / maxSamples));
  const out: Rgb[] = [];
  for (let i = 0; i < total; i += stride) {
    const o = i * 4;
    if (data[o + 3] < 128) continue;
    const c = { r: data[o], g: data[o + 1], b: data[o + 2] };
    if (luma(c) > 0.95) continue; // paper white / die-cut edge
    out.push(c);
  }
  return out;
}

function medianCut(samples: Rgb[], k: number): Rgb[] {
  let boxes: Rgb[][] = [samples];
  while (boxes.length < k) {
    let bi = -1, best = 0, axis: keyof Rgb = 'r';
    boxes.forEach((box, i) => {
      if (box.length < 2) return;
      for (const ax of ['r', 'g', 'b'] as const) {
        let lo = 255, hi = 0;
        for (const p of box) { lo = Math.min(lo, p[ax]); hi = Math.max(hi, p[ax]); }
        const range = (hi - lo) * Math.sqrt(box.length);
        if (range > best) { best = range; bi = i; axis = ax; }
      }
    });
    if (bi < 0 || best === 0) break;
    const box = boxes[bi].slice().sort((a, b) => a[axis] - b[axis]);
    const mid = box.length >> 1;
    boxes = [...boxes.slice(0, bi), box.slice(0, mid), box.slice(mid), ...boxes.slice(bi + 1)];
  }
  return boxes.filter((b) => b.length).map((box) => {
    const sum = box.reduce((a, p) => ({ r: a.r + p.r, g: a.g + p.g, b: a.b + p.b }), { r: 0, g: 0, b: 0 });
    return { r: sum.r / box.length, g: sum.g / box.length, b: sum.b / box.length };
  });
}

/** 2 to 4 muted colours from the photo, darkest first. Deterministic. */
export function extractPalette(img: PixelData, maxColours = 4): Rgb[] {
  const k = Math.min(4, Math.max(2, maxColours));
  const samples = samplePixels(img);
  const base = samples.length ? medianCut(samples, k) : [{ r: 110, g: 100, b: 90 }];
  const muted: Rgb[] = [];
  for (const c of base.map(muteColour)) {
    if (muted.every((m) => dist2(m, c) > 22 ** 2)) muted.push(c);
  }
  // A flat image yields one colour: add a deeper ink of the same hue so there are always two layers.
  if (muted.length < 2) {
    const { h, s, l } = rgbToHsl(muted[0]);
    muted.push(hslToRgb(h, s, l > 0.45 ? Math.max(MIN_L, l - 0.28) : Math.min(MAX_L, l + 0.3)));
  }
  return muted.sort((a, b) => luma(a) - luma(b)).slice(0, k);
}

/** A warm, very light tint of the palette for card backgrounds when the photo is only a cut-out. */
export function paperTint(palette: Rgb[]): Rgb {
  const { h } = rgbToHsl(palette[palette.length - 1]);
  return hslToRgb(h, 0.28, 0.86);
}
