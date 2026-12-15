import { coverCrop, containRect, type Rect } from './layout';
import { extractPalette, type PixelData, type Rgb } from './palette';
import type { MiniCanvas, PostcardDeps, PostcardImage } from './types';

export const FONT_TYPEWRITER = '"Special Elite", "Courier Prime", "LXGW WenKai TC", ui-monospace, "Courier New", monospace';
export const FONT_SERIF = '"Source Serif 4", "LXGW WenKai TC", Georgia, serif';

/** Draw an image cover-cropped into a rect. */
export function drawCover(ctx: CanvasRenderingContext2D, img: PostcardImage, dest: Rect) {
  const s = coverCrop(img.width, img.height, dest.w, dest.h);
  ctx.drawImage(img.source, s.x, s.y, s.w, s.h, dest.x, dest.y, dest.w, dest.h);
}

/** Draw an image contained (whole, centred) in a rect. */
export function drawContain(ctx: CanvasRenderingContext2D, img: PostcardImage, box: Rect) {
  const r = containRect(img.width, img.height, box);
  ctx.drawImage(img.source, r.x, r.y, r.w, r.h);
}

/** Downsample (cover or contain) into an offscreen canvas and read its pixels. */
export function readPixels(
  deps: PostcardDeps,
  img: PostcardImage,
  w: number,
  h: number,
  mode: 'cover' | 'contain',
): PixelData | null {
  const c: MiniCanvas = deps.createCanvas(w, h);
  const g = c.getContext('2d');
  if (!g) return null;
  const box = { x: 0, y: 0, w, h };
  if (mode === 'cover') drawCover(g, img, box);
  else drawContain(g, img, box);
  const d = g.getImageData(0, 0, w, h);
  return { data: d.data, width: w, height: h };
}

/** The palette of a whole photo, from a tiny downsample. */
export function photoPalette(deps: PostcardDeps, img: PostcardImage): Rgb[] {
  const px = readPixels(deps, img, 64, Math.max(8, Math.round((64 * img.height) / Math.max(1, img.width))), 'contain');
  return px ? extractPalette(px) : [{ r: 90, g: 84, b: 76 }, { r: 150, g: 140, b: 126 }];
}

export const rgba = (c: Rgb, a = 1) => `rgba(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)},${a})`;

/** Shrink a line (down to 60%) until it fits `maxWidth`; returns the size used. */
export function fitText(ctx: CanvasRenderingContext2D, text: string, size: number, maxWidth: number, weight = ''): number {
  let s = size;
  ctx.font = `${weight}${s}px ${FONT_TYPEWRITER}`;
  while (s > size * 0.6 && ctx.measureText(text).width > maxWidth) {
    s -= 1;
    ctx.font = `${weight}${s}px ${FONT_TYPEWRITER}`;
  }
  return s;
}
