// Touch: hold this long (without moving more than the slop) to start picking a
// time range, so ordinary swipes scroll the timeline instead.
export const LONG_PRESS_MS = 350;
export const LONG_PRESS_SLOP_PX = 8;

/** Clears a task's actual (timed) span and keeps its plan. */
export const CLEAR_ACTUAL_TIME = {
  timer_started_at: null,
  timer_ended_at: null,
  timer_seconds: null,
  is_completed: false,
} as const;

/** Block outlines are a thin pencil line, never heavier than the fill they edge. */
export const BLOCK_OUTLINE_WIDTH = 0.8;
export const BLOCK_OUTLINE_ALPHA_DARK = 0.38;
export const BLOCK_OUTLINE_ALPHA_LIGHT = 0.3;
