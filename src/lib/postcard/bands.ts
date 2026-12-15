import { rgbToHsl, hslToRgb, type PixelData, type Rgb } from './palette';

export interface Band {
  /** Start and end as fractions of the height (0..1). */
  from: number;
  to: number;
  /** Index into the palette. */
  colour: number;
}

const BAND_COUNT = 6;

function nearest(c: Rgb, palette: Rgb[]): number {
  let best = 0, bd = Infinity;
  palette.forEach((q, i) => {
    const d = (c.r - q.r) ** 2 + (c.g - q.g) ** 2 + (c.b - q.b) ** 2;
    if (d < bd) { bd = d; best = i; }
  });
  return best;
}

/**
 * The photo's structure as a few flat horizontal bands (sky, horizon, ground...):
 * split into six, average each band's colour, snap it to the palette and merge
 * neighbours that snapped to the same colour. Always 2 to 6 bands. Pure.
 */
export function extractBands(img: PixelData, palette: Rgb[]): Band[] {
  const { data, width, height } = img;
  const raw: number[] = [];
  for (let b = 0; b < BAND_COUNT; b++) {
    const y0 = Math.floor((b * height) / BAND_COUNT);
    const y1 = Math.max(y0 + 1, Math.floor(((b + 1) * height) / BAND_COUNT));
    let r = 0, g = 0, bl = 0, n = 0;
    for (let y = y0; y < Math.min(y1, height); y++)
      for (let x = 0; x < width; x++) {
        const o = (y * width + x) * 4;
        if (data[o + 3] < 128) continue;
        r += data[o]; g += data[o + 1]; bl += data[o + 2]; n++;
      }
    raw.push(n ? nearest({ r: r / n, g: g / n, b: bl / n }, palette) : raw[b - 1] ?? 0);
  }
  const bands: Band[] = [];
  raw.forEach((colour, i) => {
    const last = bands[bands.length - 1];
    if (last && last.colour === colour) last.to = (i + 1) / BAND_COUNT;
    else bands.push({ from: i / BAND_COUNT, to: (i + 1) / BAND_COUNT, colour });
  });
  if (bands.length < 2) {
    // A flat photo still gets a quiet horizon: the lower half takes the next palette colour.
    const c = bands[0].colour;
    const other = palette.length > 1 ? (c + 1) % palette.length : c;
    return [{ from: 0, to: 0.55, colour: c }, { from: 0.55, to: 1, colour: other }];
  }
  return bands;
}

export interface Accent {
  /** Position as fractions of width and height. */
  x: number;
  y: number;
  colour: Rgb;
}

const GRID = 16;
const chroma = (r: number, g: number, b: number) => Math.max(r, g, b) - Math.min(r, g, b);

/**
 * The one small saturated spot of a photo (a sun, a red cup): the most colourful
 * grid cell, kept only if it is clearly more colourful than the rest. Its colour
 * comes back slightly softened. Null for a flat or evenly coloured photo. Pure.
 */
export function findAccent(img: PixelData): Accent | null {
  const { data, width, height } = img;
  const sum = new Float64Array(GRID * GRID * 3);
  const cnt = new Float64Array(GRID * GRID);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (data[o + 3] < 128) continue;
      const c = Math.min(GRID - 1, Math.floor((y / height) * GRID)) * GRID + Math.min(GRID - 1, Math.floor((x / width) * GRID));
      sum[c * 3] += data[o]; sum[c * 3 + 1] += data[o + 1]; sum[c * 3 + 2] += data[o + 2]; cnt[c]++;
    }
  const cells: Array<{ i: number; ch: number }> = [];
  for (let i = 0; i < GRID * GRID; i++) {
    if (!cnt[i]) continue;
    cells.push({ i, ch: chroma(sum[i * 3] / cnt[i], sum[i * 3 + 1] / cnt[i], sum[i * 3 + 2] / cnt[i]) });
  }
  if (!cells.length) return null;
  const mean = cells.reduce((a, c) => a + c.ch, 0) / cells.length;
  const best = cells.reduce((a, c) => (c.ch > a.ch ? c : a));
  if (best.ch < 55 || best.ch < mean * 1.5 + 15) return null;
  const n = cnt[best.i];
  const { h, s, l } = rgbToHsl({ r: sum[best.i * 3] / n, g: sum[best.i * 3 + 1] / n, b: sum[best.i * 3 + 2] / n });
  const colour = hslToRgb(h, Math.min(0.62, s * 0.85), Math.min(0.62, Math.max(0.34, l)));
  return { x: ((best.i % GRID) + 0.5) / GRID, y: (Math.floor(best.i / GRID) + 0.5) / GRID, colour };
}
