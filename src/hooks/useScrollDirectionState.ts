import { useEffect, useRef, useState } from 'react';
import { nextSwitcherState, type SwitcherState } from '@/lib/scrollDirection';

/**
 * Tracks scroll direction across every vertical scroller on the page (scroll
 * events do not bubble, so this listens in the capture phase). Returns
 * 'collapsed' while the user reads downward and 'expanded' when they scroll
 * back up or reach the top. `resetKey` forces 'expanded' (e.g. pane change).
 */
export function useScrollDirectionState(enabled: boolean, resetKey: unknown): SwitcherState {
  const [state, setState] = useState<SwitcherState>('expanded');
  const stateRef = useRef<SwitcherState>('expanded');

  const apply = (next: SwitcherState) => {
    if (stateRef.current === next) return;
    stateRef.current = next;
    setState(next);
  };

  useEffect(() => { apply('expanded'); }, [resetKey]);

  useEffect(() => {
    if (!enabled) { apply('expanded'); return; }
    const lastTop = new WeakMap<EventTarget, number>();
    let acc = 0;
    const onScroll = (e: Event) => {
      const target = e.target;
      if (!target) return;
      const el = target === document ? document.scrollingElement : (target as Element);
      if (!el || typeof (el as Element).scrollTop !== 'number') return;
      const top = (el as Element).scrollTop;
      const prev = lastTop.get(target) ?? top;
      lastTop.set(target, top);
      const d = top - prev;
      if (d === 0) return;
      // A direction change restarts the accumulation.
      acc = Math.sign(d) === Math.sign(acc) ? acc + d : d;
      apply(nextSwitcherState(stateRef.current, acc, top));
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', onScroll, { capture: true } as EventListenerOptions);
  }, [enabled]);

  return state;
}
