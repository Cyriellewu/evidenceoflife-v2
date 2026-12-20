// Touch drag for Plan task rows. The rows only used the HTML5 `draggable` API,
// which a finger on a phone never triggers, so a task could not be moved between
// Morning / Afternoon / Evening there. These pure helpers back
// src/hooks/useTouchTaskDrag.ts; the thresholds live here so they are unit tested.

/** A finger must rest this long (ms) before a move lifts the row; a faster move is a scroll. */
export const TOUCH_DRAG_HOLD_MS = 300;
/** Movement (px) that cancels a pending hold (scroll) or, once held, starts the drag. */
export const TOUCH_DRAG_SLOP_PX = 8;
/** A still touch hold this long opens the task menu (Radix ContextMenu's long press); it must outlast the drag window. */
export const TOUCH_MENU_HOLD_MS = 700;

export type TouchDragPhase = 'pending' | 'armed' | 'dragging' | 'cancelled';

/** What a touchmove means, given how long the finger rested and how far it has moved. */
export function touchDragPhase(heldMs: number, distancePx: number, dragging: boolean): TouchDragPhase {
  if (dragging) return 'dragging';
  if (distancePx <= TOUCH_DRAG_SLOP_PX) return heldMs >= TOUCH_DRAG_HOLD_MS ? 'armed' : 'pending';
  return heldMs >= TOUCH_DRAG_HOLD_MS ? 'dragging' : 'cancelled';
}

export interface TaskDropTarget {
  /** Segment to drop into; absent in the flat list. */
  segment?: string;
  /** Position within that segment (or the flat list); absent means the end. */
  index?: number;
}

/** Reads `data-drop-index` / `data-drop-segment` / `data-drop-flat` off the elements under a point (topmost first). */
export function dropTargetFromElements(elements: Element[]): TaskDropTarget | null {
  for (const el of elements) {
    const indexEl = el.closest<HTMLElement>('[data-drop-index]');
    if (!indexEl) continue;
    const index = Number(indexEl.dataset.dropIndex);
    if (!Number.isFinite(index)) continue;
    return { segment: indexEl.closest<HTMLElement>('[data-drop-segment]')?.dataset.dropSegment, index };
  }
  for (const el of elements) {
    const seg = el.closest<HTMLElement>('[data-drop-segment]');
    if (seg?.dataset.dropSegment) return { segment: seg.dataset.dropSegment };
    if (el.closest('[data-drop-flat]')) return {};
  }
  return null;
}

/** Distance (px) from the list's visible top/bottom where a drag starts scrolling it. */
export const DRAG_EDGE_PX = 80;
/** Fastest auto-scroll step (px per frame), reached at or past the edge. */
export const DRAG_EDGE_MAX_STEP = 16;

/**
 * How far to scroll the list this frame while a task is dragged at `y`: negative
 * near (or above) the visible top, positive near (or below) the visible bottom,
 * faster the closer to the edge, 0 in the middle. Lets an Evening task reach a
 * Morning header that is scrolled out of view without dropping and retrying.
 */
export function edgeScrollStep(y: number, top: number, bottom: number, edge = DRAG_EDGE_PX, maxStep = DRAG_EDGE_MAX_STEP): number {
  const zone = Math.min(edge, (bottom - top) / 3);
  if (zone <= 0) return 0;
  const speed = (into: number) => Math.max(1, Math.round(maxStep * Math.min(1, 1 - into / zone)));
  if (y < top + zone) return -speed(Math.max(0, y - top));
  if (y > bottom - zone) return speed(Math.max(0, bottom - y));
  return 0;
}
