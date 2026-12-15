import type { PostcardLayout } from './layout';
import type { PostcardLang } from './labels';

/** A decoded image the renderer can draw (an HTMLImageElement, ImageBitmap or canvas in the browser). */
export interface PostcardImage {
  source: CanvasImageSource;
  width: number;
  height: number;
}

export interface PostcardInput {
  /** The moment id: seeds the torn edge and every other random touch. */
  id: string;
  lang: PostcardLang;
  /** The moment's title / subject name; the line is left out when empty. */
  title?: string;
  /** The moment's own named place; omitted when unknown. */
  place?: string;
  /** Short date, already formatted for the reader ("Apr 8" / "4月8日"). */
  dateText: string;
  /** The moment's year, the only text inside the postmark. */
  year?: string;
  /** The photo, or the keepsake cut-out when `isCutout`. */
  photo: PostcardImage;
  /** True when `photo` is a transparent cut-out (a keepsake) rather than a full photo. */
  isCutout: boolean;
}

export interface MiniCanvas {
  width: number;
  height: number;
  getContext(type: '2d'): CanvasRenderingContext2D | null;
}

export interface PostcardDeps {
  /** Offscreen canvas factory (injected so tests need no real canvas). */
  createCanvas: (w: number, h: number) => MiniCanvas;
}

/**
 * A look for the bottom half and the seam. The shared composer owns the 3:4
 * card, the photo-on-top plus panel-below structure and the image/palette
 * helpers; a template draws everything that gives the card its character
 * (tear, label, illustration, postmark). The enamel badge plugs in here
 * without touching the sheet, export or share code.
 */
export interface PostcardTemplate {
  id: string;
  /** Share of the card height the photo takes (default 0.55). */
  photoFraction?: number;
  draw(ctx: CanvasRenderingContext2D, layout: PostcardLayout, input: PostcardInput, deps: PostcardDeps): void;
}
