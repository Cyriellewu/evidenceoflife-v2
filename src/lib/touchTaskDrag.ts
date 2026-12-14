// Touch drag for Plan task rows. The rows only used the HTML5 `draggable` API,
// which a finger on a phone never triggers, so a task could not be moved between
// Morning / Afternoon / Evening there. These pure helpers back
// src/hooks/useTouchTaskDrag.ts; the thresholds live here so they are unit tested.

/** A finger must rest this long (ms) before a move lifts the row; a faster move is a scroll. */
export const TOUCH_DRAG_HOLD_MS = 300;
/** Movement (px) that cancels a pending hold (scroll) or, once held, starts the drag. */
export const TOUCH_DRAG_SLOP_PX = 8;
/** Long-press-to-repeat on a mouse/pen. */
export const RECURRING_HOLD_MS = 420;
/** On touch the same hold must outlast the drag window above, or it would toggle mid-lift. */
export const TOUCH_RECURRING_HOLD_MS = 700;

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
