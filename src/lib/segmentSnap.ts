// Pure helpers for the draggable segmented switcher. Positions are expressed
// as a fractional segment index: 0 = first segment, 1 = second, 1.5 = halfway.

/** How far ahead (ms) a release velocity is projected when choosing a segment. */
export const SNAP_PROJECTION_MS = 140;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/**
 * Segment to settle on for equal-width segments.
 * @param offsetPx  thumb offset from the first segment's start
 * @param segmentWidth  width of one segment
 * @param velocity  release velocity in px/ms (positive = moving right)
 * @param count  number of segments
 */
export function snapIndex(offsetPx: number, segmentWidth: number, velocity: number, count: number): number {
  if (count <= 1 || segmentWidth <= 0) return 0;
  const projected = offsetPx + velocity * SNAP_PROJECTION_MS;
  return clamp(Math.round(projected / segmentWidth), 0, count - 1);
}

/** Fractional index for a finger at `x`, given each segment's [left, width]. Clamped to the ends. */
export function fractionAt(x: number, lefts: number[], widths: number[]): number {
  const n = lefts.length;
  if (n === 0) return 0;
  const centers = lefts.map((l, i) => l + widths[i] / 2);
  if (x <= centers[0]) return 0;
  if (x >= centers[n - 1]) return n - 1;
  for (let i = 0; i < n - 1; i++) {
    if (x <= centers[i + 1]) return i + (x - centers[i]) / (centers[i + 1] - centers[i]);
  }
  return n - 1;
}

/** Thumb left edge and width at fractional index `f` (interpolated between segments). */
export function thumbAt(f: number, lefts: number[], widths: number[]): { x: number; w: number } {
  const n = lefts.length;
  if (n === 0) return { x: 0, w: 0 };
  const c = clamp(f, 0, n - 1);
  const i = Math.min(Math.floor(c), n - 2 < 0 ? 0 : n - 2);
  const t = n === 1 ? 0 : c - i;
  const j = Math.min(i + 1, n - 1);
  return { x: lefts[i] + (lefts[j] - lefts[i]) * t, w: widths[i] + (widths[j] - widths[i]) * t };
}

/** Segment to settle on from a fractional position plus release velocity (fraction units per ms). */
export function snapFraction(f: number, velocityPerMs: number, count: number): number {
  if (count <= 1) return 0;
  return clamp(Math.round(f + velocityPerMs * SNAP_PROJECTION_MS), 0, count - 1);
}

/** Fractional index while swiping pane content `dx` px (finger right = negative progress) across `pageWidth`. */
export function paneSwipeFraction(currentIndex: number, dx: number, pageWidth: number, count: number): number {
  if (pageWidth <= 0) return currentIndex;
  return clamp(currentIndex - dx / pageWidth, 0, count - 1);
}
