// Pure binary-mask helpers for the sticker prototype. A mask is a row-major
// Uint8Array of 0 / 1 with explicit width and height. No DOM, no canvas.

export interface Mask {
  width: number;
  height: number;
  data: Uint8Array;
}

export function createMask(width: number, height: number): Mask {
  return { width, height, data: new Uint8Array(width * height) };
}

/** Threshold the alpha channel of RGBA pixel data into a binary mask. */
export function maskFromAlpha(rgba: ArrayLike<number>, width: number, height: number, threshold = 128): Mask {
  const mask = createMask(width, height);
  for (let i = 0; i < width * height; i++) mask.data[i] = rgba[i * 4 + 3] >= threshold ? 1 : 0;
  return mask;
}

/**
 * Dilate a mask with a disc of the given radius (in pixels). Uses a per-row
 * "distance to nearest set pixel" table so the cost is O(w * h * r).
 */
export function dilateMask(mask: Mask, radius: number): Mask {
  const { width: w, height: h, data } = mask;
  const r = Math.max(0, Math.round(radius));
  if (r === 0) return { width: w, height: h, data: data.slice() };

  const INF = 0xffff;
  const dist = new Uint16Array(w * h).fill(INF);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let last = -INF;
    for (let x = 0; x < w; x++) {
      if (data[row + x]) last = x;
      const d = x - last;
      if (d < dist[row + x]) dist[row + x] = Math.min(d, INF);
    }
    last = INF * 2;
    for (let x = w - 1; x >= 0; x--) {
      if (data[row + x]) last = x;
      const d = last - x;
      if (d < dist[row + x]) dist[row + x] = Math.min(d, INF);
    }
  }

  const halfWidth: number[] = [];
  for (let dy = 0; dy <= r; dy++) halfWidth.push(Math.floor(Math.sqrt(r * r - dy * dy) + 1e-9));

  const out = createMask(w, h);
  for (let y = 0; y < h; y++) {
    for (let dy = -r; dy <= r; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= h) continue;
      const hw = halfWidth[Math.abs(dy)];
      const src = yy * w;
      const dst = y * w;
      for (let x = 0; x < w; x++) {
        if (dist[src + x] <= hw) out.data[dst + x] = 1;
      }
    }
  }
  return out;
}

/** Pad a mask with `pad` empty pixels on every side. */
export function padMask(mask: Mask, pad: number): Mask {
  const w = mask.width + pad * 2;
  const h = mask.height + pad * 2;
  const out = createMask(w, h);
  for (let y = 0; y < mask.height; y++) {
    out.data.set(mask.data.subarray(y * mask.width, (y + 1) * mask.width), (y + pad) * w + pad);
  }
  return out;
}

export interface Components {
  /** 0 = background, 1..count = component id. */
  labels: Int32Array;
  /** areas[id] = pixel count (index 0 unused). */
  areas: number[];
  count: number;
}

/** 8-connected component labelling (iterative flood fill). */
export function labelComponents(mask: Mask): Components {
  const { width: w, height: h, data } = mask;
  const labels = new Int32Array(w * h);
  const areas: number[] = [0];
  const stack: number[] = [];
  let count = 0;
  for (let i = 0; i < w * h; i++) {
    if (!data[i] || labels[i]) continue;
    count++;
    let area = 0;
    labels[i] = count;
    stack.push(i);
    while (stack.length) {
      const p = stack.pop() as number;
      area++;
      const px = p % w;
      const py = (p - px) / w;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = py + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = px + dx;
          if (nx < 0 || nx >= w) continue;
          const n = ny * w + nx;
          if (data[n] && !labels[n]) {
            labels[n] = count;
            stack.push(n);
          }
        }
      }
    }
    areas.push(area);
  }
  return { labels, areas, count };
}

/** Component ids worth offering as separate objects: at least `minShare` of the largest one. */
export function significantComponents(c: Components, minShare = 0.05): number[] {
  const largest = Math.max(0, ...c.areas.slice(1));
  const ids: number[] = [];
  for (let id = 1; id <= c.count; id++) if (c.areas[id] >= largest * minShare && c.areas[id] > 0) ids.push(id);
  return ids;
}

/** A main piece smaller than this share of the frame is a speck, not a subject. */
export const MIN_SUBJECT_SHARE = 0.02;

/**
 * True when the largest cut-out piece is too small to be a subject. Measured on
 * real photos: the cut-out model returns almost nothing (well under 2% of the
 * frame) for most landscapes and wide city views, and 15%+ for real subjects.
 */
export function tooSmallForSubject(c: Components, width: number, height: number): boolean {
  const total = width * height;
  if (total <= 0) return true;
  const largest = Math.max(0, ...c.areas.slice(1));
  return largest / total < MIN_SUBJECT_SHARE;
}

/** A cut-out this much of the frame or more, touching all four edges, is the whole scene. */
export const SCENE_COVER_SHARE = 0.85;

function touchesAllEdges(labels: Int32Array, width: number, height: number): boolean {
  let top = false, bottom = false, left = false, right = false;
  for (let x = 0; x < width && !(top && bottom); x++) {
    if (labels[x]) top = true;
    if (labels[(height - 1) * width + x]) bottom = true;
  }
  for (let y = 0; y < height && !(left && right); y++) {
    if (labels[y * width]) left = true;
    if (labels[y * width + width - 1]) right = true;
  }
  return top && bottom && left && right;
}

/**
 * True when the cut-out is a scene rather than one subject (typical of
 * landscapes): it covers almost the whole frame and runs off every edge, or it
 * is only scattered fragments (4+ pieces, none of them half the cut-out). Such
 * a photo is kept as it is instead of becoming a sticker. A close-up that fills
 * most of the frame but leaves a margin (a plate, a cup) is still a subject.
 */
export function looksLikeScene(c: Components, width: number, height: number): boolean {
  const total = width * height;
  if (total <= 0) return false;
  let fg = 0;
  for (let id = 1; id <= c.count; id++) fg += c.areas[id];
  if (fg === 0) return false;
  if (fg / total >= SCENE_COVER_SHARE && touchesAllEdges(c.labels, width, height)) return true;
  const pieces = significantComponents(c);
  const largest = Math.max(0, ...c.areas.slice(1));
  return pieces.length >= 4 && largest / fg < 0.5;
}

/** Keep only pixels belonging to the selected component ids. */
export function selectComponents(c: Components, width: number, height: number, selected: ReadonlySet<number>): Mask {
  const out = createMask(width, height);
  for (let i = 0; i < width * height; i++) if (selected.has(c.labels[i])) out.data[i] = 1;
  return out;
}

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function maskBounds(mask: Mask): Bounds | null {
  let minX = mask.width;
  let minY = mask.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < mask.height; y++) {
    for (let x = 0; x < mask.width; x++) {
      if (!mask.data[y * mask.width + x]) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

/**
 * An image that is already cut out (e.g. a subject copied from Photos, or a
 * transparent PNG) carries its own alpha: some clearly see-through pixels and
 * some solid ones. Returns that alpha so the AI cut-out can be skipped, or null
 * for an ordinary opaque photo.
 */
export function alphaIfAlreadyCutOut(rgba: ArrayLike<number>, minClearShare = 0.03, minSolidShare = 0.02): Uint8ClampedArray | null {
  const n = Math.floor(rgba.length / 4);
  if (n === 0) return null;
  const alpha = new Uint8ClampedArray(n);
  let clear = 0;
  let solid = 0;
  for (let i = 0; i < n; i++) {
    const a = rgba[i * 4 + 3];
    alpha[i] = a;
    if (a < 16) clear++;
    else if (a > 200) solid++;
  }
  return clear / n >= minClearShare && solid / n >= minSolidShare ? alpha : null;
}
