/**
 * The postcard's geometry: pure numbers, no canvas. A 3:4 card; the photo takes
 * the top 55%, the paper margin and the small print sit below the tear.
 */
export const POSTCARD_W = 1200;
export const POSTCARD_H = 1600;
export const PHOTO_FRACTION = 0.55;
/** Ruled lines under a plain photo, like the back of a postcard. */
export const WRITING_LINES = 6;

export interface Rect { x: number; y: number; w: number; h: number }

export interface PostcardLayout {
  width: number;
  height: number;
  /** Where the average tear runs (photo bottom). */
  tearY: number;
  /** The photo is drawn into this rect (it reaches a little below tearY; the tear clips it). */
  photo: Rect;
  /** Left edge and widest extent of the typewriter title. */
  title: { x: number; baselineY: number; maxWidth: number; size: number; align: 'left' | 'center' };
  footer: { x: number; baselineY: number; maxWidth: number; size: number };
  /**
   * Plain photo only: the ruled lines of a postcard back. The note is written on
   * them; the ones it does not reach stay blank. The first line stops short of the
   * postmark. Empty for a keepsake (calm layout).
   */
  writing: { x: number; baselines: number[]; widths: number[] };
  postmark: { cx: number; cy: number; r: number };
}

/**
 * `calm`: no illustration below (a keepsake already shows its sticker above), so
 * the title sits lower and centred in the open paper.
 */
export function computeLayout(width = POSTCARD_W, height = POSTCARD_H, opts: { calm?: boolean; photoFraction?: number } = {}): PostcardLayout {
  const tearY = Math.round(height * (opts.photoFraction ?? PHOTO_FRACTION));
  const lower = height - tearY;
  const margin = Math.round(width * 0.08);
  const r = Math.round(width * 0.1);
  const pm = { cx: Math.round(width * 0.8), cy: tearY + Math.round(r * 0.12), r };
  return {
    width,
    height,
    tearY,
    photo: { x: 0, y: 0, w: width, h: tearY + Math.round(height * 0.02) },
    title: opts.calm
      ? { x: width / 2, baselineY: tearY + Math.round(lower * 0.46), maxWidth: width - margin * 2, size: Math.round(width * 0.034), align: 'center' }
      : {
          x: margin,
          baselineY: tearY + Math.round(lower * 0.16),
          maxWidth: pm.cx - r - margin - Math.round(width * 0.02),
          size: Math.round(width * 0.03),
          align: 'left',
        },
    footer: { x: margin, baselineY: height - Math.round(lower * 0.07), maxWidth: width - margin * 2, size: Math.round(width * 0.0225) },
    writing: opts.calm
      ? { x: margin, baselines: [], widths: [] }
      : {
          x: margin,
          baselines: Array.from({ length: WRITING_LINES }, (_, i) => tearY + Math.round(lower * (0.16 + i * 0.115))),
          widths: Array.from({ length: WRITING_LINES }, (_, i) => (i === 0 ? pm.cx - r - margin - Math.round(width * 0.035) : width - margin * 2)),
        },
    postmark: pm,
  };
}

/** Cover-crop source (sw x sh) into a destination rect: the source rect to sample. */
export function coverCrop(sw: number, sh: number, dw: number, dh: number): Rect {
  const scale = Math.max(dw / sw, dh / sh);
  const w = dw / scale;
  const h = dh / scale;
  return { x: (sw - w) / 2, y: (sh - h) / 2, w, h };
}

/** Fit (contain) source into a box, centred. */
export function containRect(sw: number, sh: number, box: Rect): Rect {
  const scale = Math.min(box.w / sw, box.h / sh);
  const w = sw * scale;
  const h = sh * scale;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}
