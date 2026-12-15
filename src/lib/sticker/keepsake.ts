// Keepsake maker: photo -> in-browser cut-out -> hand-drawn die-cut sticker ->
// a small transparent WebP. Shared by the Sticker lab and the Recap composer.
// The cut-out runs on the cut-out server when one is configured, else in this tab
// (desktop only); the die-cut border and encoding always run here.

import { buildSticker, stickerMargin, DEFAULT_STICKER_OPTIONS, type PixelBuffer } from './composite';
import {
  alphaIfAlreadyCutOut,
  labelComponents,
  looksLikeScene,
  tooSmallForSubject,
  maskFromAlpha,
  significantComponents,
  type Components,
} from './mask';
import { segmentImage, type SegmentProgress } from './segment';
import { cropToContent, loadPhoto, pixelsToWebpBlob, resolveInkColor, type LoadedPhoto } from './image';

/** Longest edge of a stored keepsake. A keepsake is never shown larger than ~200 CSS px. */
export const KEEPSAKE_MAX_EDGE = 768;
/** Size goal for a stored keepsake, well under the upload re-encode threshold. */
export const KEEPSAKE_MAX_BYTES = 300 * 1024;

export interface Cutout {
  photo: PixelBuffer;
  alpha: Uint8ClampedArray;
  components: Components;
  /** Component ids the user can toggle. */
  choices: number[];
}

export type AnalyzeResult =
  | { status: 'ok'; cutout: Cutout; loaded: LoadedPhoto }
  | { status: 'no-object'; loaded: LoadedPhoto }
  /** A landscape or whole-frame scene: kept as a photo, not a sticker. */
  | { status: 'scene'; loaded: LoadedPhoto };

function rgbaFromAlpha(alpha: Uint8ClampedArray): Uint8ClampedArray {
  const out = new Uint8ClampedArray(alpha.length * 4);
  for (let i = 0; i < alpha.length; i++) out[i * 4 + 3] = alpha[i];
  return out;
}

export function largestOf(c: Components, ids: number[]): number {
  return ids.reduce((best, id) => (c.areas[id] > c.areas[best] ? id : best), ids[0]);
}

/**
 * Decode the photo and find its objects (the model runs here, unless the photo
 * is already cut out). The caller owns `loaded.url` and must revoke it.
 * Throws when the photo cannot be read or the model fails.
 */
export async function analyzePhoto(
  file: Blob,
  opts: { onProgress?: (p: SegmentProgress) => void; onLoaded?: (photo: LoadedPhoto) => void } = {},
): Promise<AnalyzeResult> {
  const loaded = await loadPhoto(file);
  opts.onLoaded?.(loaded);
  const { pixels } = loaded;
  // Already cut out (a subject copied from Photos, a transparent PNG): keep its own edges, skip the model.
  const own = alphaIfAlreadyCutOut(pixels.data);
  const result = own
    ? { width: pixels.width, height: pixels.height, alpha: own }
    : await segmentImage({ imageUrl: loaded.url, onProgress: opts.onProgress });
  if (result.width !== pixels.width || result.height !== pixels.height) {
    throw new Error('The model returned a different image size');
  }
  const components = labelComponents(maskFromAlpha(rgbaFromAlpha(result.alpha), result.width, result.height));
  const choices = significantComponents(components);
  if (choices.length === 0) return { status: 'no-object', loaded };
  // Only a speck came out (most landscapes): nothing to make a sticker of.
  if (!own && tooSmallForSubject(components, result.width, result.height)) return { status: 'no-object', loaded };
  // A landscape or a whole-frame scene: keep the photo, no sticker. A photo
  // that is already cut out keeps its own edges.
  if (!own && looksLikeScene(components, result.width, result.height)) return { status: 'scene', loaded };
  return { status: 'ok', cutout: { photo: pixels, alpha: result.alpha, components, choices }, loaded };
}

/** Plain cut-out: the object on a transparent canvas, same layout as the sticker. */
function padPixels(src: PixelBuffer, pad: number): PixelBuffer {
  const width = src.width + pad * 2;
  const height = src.height + pad * 2;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < src.height; y++) {
    data.set(src.data.subarray(y * src.width * 4, (y + 1) * src.width * 4), ((y + pad) * width + pad) * 4);
  }
  return { width, height, data };
}

export function composeSticker(cutout: Cutout, selected: ReadonlySet<number>, seed: number, border: boolean): PixelBuffer {
  const { photo, alpha, components } = cutout;
  const data = new Uint8ClampedArray(photo.data);
  for (let i = 0; i < photo.width * photo.height; i++) {
    const label = components.labels[i];
    // Selected objects keep the model's alpha; others are hidden here and shown as a ghost by the page.
    data[i * 4 + 3] = selected.has(label) ? alpha[i] : 0;
  }
  const cut = { width: photo.width, height: photo.height, data };
  return border ? buildSticker(cut, { seed, ink: resolveInkColor() }) : padPixels(cut, stickerMargin(DEFAULT_STICKER_OPTIONS));
}

export interface MakeKeepsakeOptions {
  onProgress?: (p: SegmentProgress) => void;
  /** Told why a keepsake could not be made (the caller still gets null). */
  onError?: (err: unknown) => void;
  /** Abort the work (e.g. the user cancelled). makeKeepsake then returns null. */
  signal?: AbortSignal;
  /** Told when the photo is a scene (a landscape) and stays a photo (the caller still gets null). */
  onScene?: () => void;
}

/**
 * Turn a photo into a keepsake: its main object, cut out, with a die-cut edge,
 * as a small transparent WebP (check `blob.type`; Safari without WebP encoding
 * gives a PNG). Returns null when there is nothing to keep (the model failed,
 * no clear object, cancelled), so the caller can save the photo as it is.
 */
export async function makeKeepsake(file: Blob, opts: MakeKeepsakeOptions = {}): Promise<Blob | null> {
  let loaded: LoadedPhoto | null = null;
  try {
    const analyzed = await analyzePhoto(file, {
      onProgress: opts.onProgress,
      onLoaded: (p) => { loaded = p; },
    });
    if (opts.signal?.aborted) return null;
    if (analyzed.status === 'scene') opts.onScene?.();
    if (analyzed.status !== 'ok') return null;
    const { cutout } = analyzed;
    // The main object only: a receipt next to a cup is two keepsakes, not one.
    const selected = new Set([largestOf(cutout.components, cutout.choices)]);
    const sticker = cropToContent(composeSticker(cutout, selected, 1, true));
    const blob = await pixelsToWebpBlob(sticker, KEEPSAKE_MAX_EDGE, KEEPSAKE_MAX_BYTES);
    return opts.signal?.aborted ? null : blob;
  } catch (err) {
    opts.onError?.(err);
    return null;
  } finally {
    const url = (loaded as LoadedPhoto | null)?.url;
    if (url) URL.revokeObjectURL(url);
  }
}
