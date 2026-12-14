import { useCallback, useEffect, useRef, useState } from 'react';
import { nextSwitcherState, type SwitcherState } from '@/lib/scrollDirection';

/** Taps inside this element do not count as "outside" (the dock itself). */
const DOCK_SELECTOR = '[data-testid="today-switcher-dock"]';

/**
 * State of the phone Today switcher. It starts (and rests) 'collapsed'; only
 * `expand()` (the pill tap) opens it. Once expanded it collapses again on
 * `collapse()` (a pane was picked), a pane change (`resetKey`), a tap outside
 * the dock, or scrolling down past the threshold (scroll events do not bubble,
 * so this listens in the capture phase across every vertical scroller).
 * Scrolling up or reaching the top never expands it.
 */
export function useScrollDirectionState(enabled: boolean, resetKey: unknown): {
  state: SwitcherState;
  expand: () => void;
  collapse: () => void;
} {
  const [state, setState] = useState<SwitcherState>('collapsed');
  const stateRef = useRef<SwitcherState>('collapsed');

  const apply = (next: SwitcherState) => {
    if (stateRef.current === next) return;
    stateRef.current = next;
    setState(next);
  };

  useEffect(() => { apply('collapsed'); }, [resetKey]);

  useEffect(() => {
    if (!enabled) { apply('collapsed'); return; }
    const lastTop = new WeakMap<EventTarget, number>();
    let acc = 0;
    const onScroll = (e: Event) => {
      const target = e.target;
      if (!target) return;
      const el = target === document ? document.scrollingElement : (target as Element);
      if (!el || typeof (el as Element).scrollTop !== 'number') return;
      const top = (el as Element).scrollTop;
      // Rubber-band overscroll (iOS) briefly reports out-of-range offsets whose
      // bounce-back looks like a scroll in the opposite direction: ignore them.
      const max = (el as Element).scrollHeight - (el as Element).clientHeight;
      if (top < 0 || top > max) { lastTop.set(target, Math.min(Math.max(top, 0), Math.max(max, 0))); return; }
      const prev = lastTop.get(target) ?? top;
      lastTop.set(target, top);
      const d = top - prev;
      if (d === 0) return;
      // A direction change restarts the accumulation.
      acc = Math.sign(d) === Math.sign(acc) ? acc + d : d;
      apply(nextSwitcherState(stateRef.current, acc));
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', onScroll, { capture: true } as EventListenerOptions);
  }, [enabled]);

  // Expanded only: a tap anywhere outside the dock folds it back into the pill.
  useEffect(() => {
    if (!enabled || state !== 'expanded') return;
    const onPointerDown = (e: Event) => {
      const t = e.target;
      if (t instanceof Element && t.closest(DOCK_SELECTOR)) return;
      apply('collapsed');
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [enabled, state]);

  const expand = useCallback(() => apply('expanded'), []);
  const collapse = useCallback(() => apply('collapsed'), []);
  return { state, expand, collapse };
}
