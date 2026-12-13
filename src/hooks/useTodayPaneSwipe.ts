import { useEffect, useRef } from 'react';
import {
  EDGE_GUARD_PX,
  SWIPE_HOLD_MS,
  SWIPE_LOCK_PX,
  isSwipeBlocked,
  nextPane,
  shouldSwitch,
} from '@/lib/todayPaneSwipe';
import type { TodayPane } from '@/components/PlanPaneSwitcher';

/**
 * Swipe the Today content left/right to move between panes. Switches on
 * release (the pane then slides in) rather than following the finger: the
 * panes are separate components with fixed docks, so a live pager would break
 * them. Ignores edge swipes (nav drawer), vertical scrolls, horizontal
 * scrollers, inputs, and long-press drags.
 */
export function useTodayPaneSwipe(
  enabled: boolean,
  current: TodayPane,
  onSwitch: (pane: TodayPane) => void,
) {
  const currentRef = useRef(current);
  const onSwitchRef = useRef(onSwitch);
  currentRef.current = current;
  onSwitchRef.current = onSwitch;

  useEffect(() => {
    if (!enabled) return;
    let tracking = false;
    let locked: 'x' | 'y' | null = null;
    let sx = 0;
    let sy = 0;
    let st = 0;
    let lx = 0;
    let ly = 0;
    let lt = 0;

    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      tracking = e.touches.length === 1 && t.clientX > EDGE_GUARD_PX && !isSwipeBlocked(e.target);
      locked = null;
      sx = lx = t.clientX;
      sy = ly = t.clientY;
      st = lt = performance.now();
    };
    const onMove = (e: TouchEvent) => {
      if (!tracking) return;
      if (e.defaultPrevented || e.touches.length !== 1) { tracking = false; return; }
      const t = e.touches[0];
      lx = t.clientX; ly = t.clientY; lt = performance.now();
      if (!locked) {
        const dx = Math.abs(lx - sx);
        const dy = Math.abs(ly - sy);
        if (Math.max(dx, dy) < SWIPE_LOCK_PX) return;
        if (lt - st > SWIPE_HOLD_MS || dy >= dx) { tracking = false; return; }
        locked = 'x';
      }
    };
    const onEnd = () => {
      if (!tracking || locked !== 'x') { tracking = false; return; }
      tracking = false;
      const dx = lx - sx;
      if (!shouldSwitch(dx, ly - sy, lt - st)) return;
      const next = nextPane(currentRef.current, dx);
      if (next) onSwitchRef.current(next);
    };
    const onCancel = () => { tracking = false; };

    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: true });
    document.addEventListener('touchend', onEnd, { passive: true });
    document.addEventListener('touchcancel', onCancel, { passive: true });
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onCancel);
    };
  }, [enabled]);
}
