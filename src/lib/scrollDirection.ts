// Pure logic for the phone Today switcher that tucks away while reading
// (scrolling down) and returns when scrolling back up.

/** Scroll distance (px) in one direction before the state flips; avoids jitter. */
export const SCROLL_DIRECTION_THRESHOLD = 8;

export type SwitcherState = 'expanded' | 'collapsed';

/**
 * Next state after the accumulated scroll `delta` (px, positive = content moved
 * up because the user scrolled down). Always expanded at the very top.
 */
export function nextSwitcherState(
  current: SwitcherState,
  delta: number,
  scrollTop: number,
  threshold = SCROLL_DIRECTION_THRESHOLD,
): SwitcherState {
  if (scrollTop <= 0) return 'expanded';
  if (delta >= threshold) return 'collapsed';
  if (delta <= -threshold) return 'expanded';
  return current;
}
