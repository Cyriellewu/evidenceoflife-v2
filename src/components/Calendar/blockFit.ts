/**
 * Calendar Day / Week blocks: titles wrap over the lines that fit instead of one
 * line cut with "…" (pm audit #6, journal-style "Phone timeline" rule). A block
 * is never shorter than two title lines, and the column layout uses that drawn
 * height, so a short block that grew never sits on the next one.
 */

/** Two title lines plus the block's vertical padding. */
export const MIN_BLOCK_PX = 44;

/** Minutes a block occupies on screen (at least MIN_BLOCK_PX tall). */
export function visualMinutes(durationMinutes: number, hourHeight: number): number {
  return Math.max(durationMinutes, (MIN_BLOCK_PX / hourHeight) * 60);
}

/** Drawn height of a block. */
export function blockHeightPx(durationMinutes: number, hourHeight: number): number {
  return Math.max(MIN_BLOCK_PX, (durationMinutes / 60) * hourHeight);
}

/** Title lines that fit in a block, after its padding and any other line (time) it shows. */
export function titleLinesThatFit(heightPx: number, lineHeightPx: number, reservedPx = 0, paddingPx = 8): number {
  return Math.max(1, Math.floor((heightPx - paddingPx - reservedPx) / lineHeightPx));
}
