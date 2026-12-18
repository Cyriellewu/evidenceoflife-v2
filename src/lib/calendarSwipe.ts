// Pure helpers for the Calendar's swipe gestures, kept free of DOM and React so
// the thresholds can be unit tested. Horizontal swipes step Day / Week / Month /
// Year; vertical swipes on the month grid step the month (Apple Calendar).
import { addMonths, subMonths } from 'date-fns';

export type CalendarViewMode = 'day' | 'week' | 'month' | 'year';
export type SwipeDir = 'left' | 'right' | 'up' | 'down';
export type SwipeAxis = 'x' | 'y';

/** Left to right order of the switcher; swipes move along it. */
export const VIEW_ORDER: readonly CalendarViewMode[] = ['day', 'week', 'month', 'year'];

/** Distance (px) a slow drag must cover to count as a swipe. */
export const SWIPE_MIN_PX = 48;
/** A quicker flick counts from this distance (px)... */
export const FLICK_MIN_PX = 24;
/** ...when it travels at least this fast (px/ms). */
export const FLICK_VELOCITY = 0.35;
/** The dominant axis must beat the other one by this factor. */
export const AXIS_DOMINANCE = 1.4;
/** Touches that begin this close to the left edge belong to the nav drawer. */
export const EDGE_GUARD_PX = 24;

/**
 * Which swipe, if any, a finished drag is. `axis` limits what is recognised so
 * a vertical scroll never changes the view and a sideways drag never changes
 * the month.
 */
export function resolveSwipe(dx: number, dy: number, dtMs: number, axis: SwipeAxis): SwipeDir | null {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  const main = axis === 'x' ? ax : ay;
  const cross = axis === 'x' ? ay : ax;
  if (main < FLICK_MIN_PX) return null;
  if (main < cross * AXIS_DOMINANCE) return null;
  const velocity = main / Math.max(1, dtMs);
  if (main < SWIPE_MIN_PX && velocity < FLICK_VELOCITY) return null;
  if (axis === 'x') return dx < 0 ? 'left' : 'right';
  return dy < 0 ? 'up' : 'down';
}

/** Swiping left moves to the next view (Day to Week), right to the previous one. Ends clamp. */
export function stepViewMode(mode: CalendarViewMode, dir: SwipeDir): CalendarViewMode {
  const i = VIEW_ORDER.indexOf(mode);
  if (i < 0) return mode;
  if (dir === 'left') return VIEW_ORDER[Math.min(VIEW_ORDER.length - 1, i + 1)];
  if (dir === 'right') return VIEW_ORDER[Math.max(0, i - 1)];
  return mode;
}

/** Swiping up goes to the next month, down to the previous one (like scrolling forward). */
export function stepMonth(date: Date, dir: SwipeDir): Date {
  if (dir === 'up') return addMonths(date, 1);
  if (dir === 'down') return subMonths(date, 1);
  return date;
}

/** Whether `to` sits after `from` in the switcher, for choosing the slide direction. */
export function viewSlideDirection(from: CalendarViewMode, to: CalendarViewMode): 'next' | 'prev' {
  return VIEW_ORDER.indexOf(to) >= VIEW_ORDER.indexOf(from) ? 'next' : 'prev';
}
