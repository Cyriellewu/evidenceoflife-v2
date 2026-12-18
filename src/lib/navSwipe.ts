// Pure helpers for the mobile nav drawer's swipe-to-close gesture. Kept free of
// DOM and React so the thresholds can be unit tested.

/** Movement (px) before the gesture commits to an axis. */
export const AXIS_LOCK_PX = 8;
/** Fraction of the drawer travel the drag must cover to close without a flick. */
export const CLOSE_DISTANCE_RATIO = 0.3;
/** Leftward speed (px/ms) that counts as a flick. */
export const FLICK_VELOCITY = 0.4;

export type SwipeAxis = 'x' | 'y' | null;

/** Which axis a drag belongs to; null until it has moved AXIS_LOCK_PX. */
export function lockAxis(dx: number, dy: number, threshold = AXIS_LOCK_PX): SwipeAxis {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (Math.max(ax, ay) < threshold) return null;
  return ax > ay ? 'x' : 'y';
}

/** 1 = fully open, 0 = fully closed, for a leftward drag of `dx` (negative). */
export function openProgress(dx: number, travel: number): number {
  if (travel <= 0) return 1;
  return Math.min(1, Math.max(0, 1 + dx / travel));
}

/** Snap decision on release. `velocity` is px/ms, negative = leftward. */
export function shouldClose(progress: number, velocity: number): boolean {
  if (velocity <= -FLICK_VELOCITY) return true;
  if (velocity >= FLICK_VELOCITY) return false;
  return progress < 1 - CLOSE_DISTANCE_RATIO;
}
