import { useEffect, useRef, useState } from 'react';

/** Scrolling down this far (px, accumulated in one direction) hides the bar. */
export const HIDE_AFTER_PX = 12;
/** Scrolling up this far shows it again. */
export const SHOW_AFTER_PX = 4;
/** A scroll within this long of a touch / wheel / key counts as the person's own. */
export const INPUT_GRACE_MS = 1500;

export interface HeaderScrollState {
  hidden: boolean;
  /** Signed px scrolled since the direction last changed (+ down, - up). */
  acc: number;
}

export const INITIAL_HEADER_STATE: HeaderScrollState = { hidden: false, acc: 0 };

/**
 * One step of the iOS-Safari-style bar: always shown at the top; reading
 * further down hides it once HIDE_AFTER_PX has built up in that direction; any
 * SHOW_AFTER_PX of upward scroll shows it. A change of direction restarts the
 * accumulator, so jitter never flips it. Pure, so it can be tested directly.
 */
export function nextHeaderState(state: HeaderScrollState, prevTop: number, top: number): HeaderScrollState {
  // Overscroll bounce reports negative offsets; treat them as the top.
  const y = Math.max(0, top);
  if (y <= 0) return { hidden: false, acc: 0 };
  const delta = y - Math.max(0, prevTop);
  if (delta === 0) return state;
  const acc = Math.sign(delta) === Math.sign(state.acc) ? state.acc + delta : delta;
  if (acc >= HIDE_AFTER_PX) return { hidden: true, acc };
  if (acc <= -SHOW_AFTER_PX) return { hidden: false, acc };
  return { hidden: state.hidden, acc };
}

/**
 * Whether the view switcher should be hidden. One capture-phase scroll listener
 * on the document hears whichever element actually scrolls (the app shell's
 * <main>, or the month agenda / day / week / year scroller; scroll events
 * don't bubble, capture sees them all). Each scroller keeps its own last
 * offset so switching between them never fakes a jump. `resetKey` (the view
 * mode) always shows the bar again.
 */
export function useHeaderHideOnScroll(resetKey: unknown, enabled = true): boolean {
  const [hidden, setHidden] = useState(false);
  const state = useRef<HeaderScrollState>(INITIAL_HEADER_STATE);
  const last = useRef(new WeakMap<EventTarget, number>());

  useEffect(() => {
    state.current = INITIAL_HEADER_STATE;
    last.current = new WeakMap();
    lastInput.current = 0;
    setHidden(false);
  }, [resetKey]);

  // Only scrolls the person caused count: the Day/Week auto-scroll to "now"
  // after a view change must not hide the bar. Touch and wheel mark
  // input as live (a click on the view tabs does not), and it stays live for INPUT_GRACE_MS so momentum scrolling counts.
  const lastInput = useRef(0);

  useEffect(() => {
    if (!enabled) { setHidden(false); return; }
    const mark = () => { lastInput.current = performance.now(); };
    const inputs = ['touchstart', 'touchmove', 'touchend', 'wheel'] as const;
    inputs.forEach((t) => document.addEventListener(t, mark, { capture: true, passive: true }));
    const onScroll = (e: Event) => {
      const el = e.target as HTMLElement | null;
      if (!el || typeof el.scrollTop !== 'number') return;
      const top = el.scrollTop;
      if (performance.now() - lastInput.current > INPUT_GRACE_MS) { last.current.set(el, top); return; }
      const prev = last.current.get(el) ?? 0;
      last.current.set(el, top);
      const next = nextHeaderState(state.current, prev, top);
      state.current = next;
      setHidden(next.hidden);
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true } as EventListenerOptions);
      inputs.forEach((t) => document.removeEventListener(t, mark, { capture: true } as EventListenerOptions));
    };
  }, [enabled]);

  return hidden;
}
