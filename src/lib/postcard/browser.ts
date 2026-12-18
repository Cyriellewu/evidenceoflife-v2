import { resolveMomentPhotoUrl } from '@/lib/momentPhotos';
import { POSTCARD_H, POSTCARD_W } from './layout';
import { loadPostcardFonts } from './fonts';
import { renderPostcard } from './render';
import { getPostcardTemplate, type PostcardTemplateId } from './templates';
import type { PostcardImage, PostcardInput } from './types';

export interface LoadedPostcardImage extends PostcardImage {
  release: () => void;
}

/**
 * Load a moment photo for the canvas. Private photos come back as signed URLs
 * from another origin, which would taint the canvas: fetch the bytes and draw
 * from an object URL instead. This is the one network read, and it is the photo
 * the page already shows (the same signed URL, no new query).
 */
export async function loadPostcardImage(src: string): Promise<LoadedPostcardImage> {
  const url = await resolveMomentPhotoUrl(src);
  if (!url) throw new Error('photo unavailable');
  const res = await fetch(url);
  if (!res.ok) throw new Error(`photo ${res.status}`);
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = objectUrl;
    await img.decode();
    return { source: img, width: img.naturalWidth || 240, height: img.naturalHeight || 240, release: () => URL.revokeObjectURL(objectUrl) };
  } catch (e) {
    URL.revokeObjectURL(objectUrl);
    throw e;
  }
}

/** Draw a postcard into a (visible) canvas, after the fonts are in. */
export async function drawPostcardToCanvas(canvas: HTMLCanvasElement, input: PostcardInput, templateId: PostcardTemplateId = 'paper-riso'): Promise<void> {
  await loadPostcardFonts();
  canvas.width = POSTCARD_W;
  canvas.height = POSTCARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  renderPostcard(ctx, input, {
    createCanvas: (w, h) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c;
    },
  }, getPostcardTemplate(templateId));
}

export const canvasToPngBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('export failed'))), 'image/png'));
