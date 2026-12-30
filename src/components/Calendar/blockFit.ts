/**
 * Calendar Day / Week blocks: titles wrap over the lines that fit instead of one
 * line cut with "…" (pm audit #6, journal-style "Phone timeline" rule). A block
 * is never shorter than two title lines, and the column layout uses that drawn
 * height, so a short block that grew never sits on the next one.
 */

import { fitTitlesInColumns } from '@/lib/titleFit';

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

export interface FittedPlacement<E> { event: E; col: number; totalCols: number; heightPx: number }

/**
 * Column layout where a block grows to hold its whole wrapped title (never "…"):
 * see `fitTitlesInColumns`. `needPx` is the height a title needs at a column
 * width; with no measured width (tests, first paint) blocks keep their
 * time-based height.
 */
export function fitColumns<E extends { id: string; durationMinutes: number; startHour: number; startMinute: number }>(
  events: E[],
  assign: (events: E[], minutesOf: (e: E) => number) => Array<{ event: E; col: number; totalCols: number }>,
  needPx: (e: E, columnWidthPx: number) => number,
  laneWidthPx: number,
  hourHeight: number,
): FittedPlacement<E>[] {
  const baseHeight = (e: E) => blockHeightPx(e.durationMinutes, hourHeight);
  const { placed, grownPx } = fitTitlesInColumns(
    grown => assign(events, e => Math.max(visualMinutes(e.durationMinutes, hourHeight), (grown(e.id) / hourHeight) * 60)),
    p => ({
      id: p.event.id,
      col: p.col,
      cols: p.totalCols,
      topPx: ((p.event.startHour * 60 + p.event.startMinute) / 60) * hourHeight,
      needPx: laneWidthPx > 0 ? needPx(p.event, laneWidthPx / p.totalCols) : 0,
    }),
  );
  return placed.map(p => ({ ...p, heightPx: Math.max(baseHeight(p.event), grownPx.get(p.event.id) ?? 0) }));
}
