/** Where in the viewport the current-time line sits after the view opens (0 top .. 1 bottom). */
export const NOW_LINE_VIEWPORT_FRACTION = 0.35;

/**
 * scrollTop that puts the real current time (not the hour before it, and not
 * clamped to a "working day" start) inside the viewport, a third of the way down.
 */
export function nowScrollTop(now: Date, hourHeight: number, viewportHeight: number): number {
  const nowPx = (now.getHours() + now.getMinutes() / 60) * hourHeight;
  return Math.max(0, Math.round(nowPx - viewportHeight * NOW_LINE_VIEWPORT_FRACTION));
}
