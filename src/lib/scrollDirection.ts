// Pure logic for the phone Today switcher: it rests collapsed into one pill and
// only the user's tap opens it; reading down (scrolling) tucks it away again.

/** Scroll distance (px) downward before an expanded switcher collapses; avoids jitter. */
export const SCROLL_DIRECTION_THRESHOLD = 8;

export type SwitcherState = 'expanded' | 'collapsed';

/**
 * Next state after the accumulated scroll `delta` (px, positive = content moved
 * up because the user scrolled down). Scrolling can only collapse the switcher:
 * scrolling up or reaching the top never expands it (a tap does).
 */
export function nextSwitcherState(
  current: SwitcherState,
  delta: number,
  threshold = SCROLL_DIRECTION_THRESHOLD,
): SwitcherState {
  return delta >= threshold ? 'collapsed' : current;
}
