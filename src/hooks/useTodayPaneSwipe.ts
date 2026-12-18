import { useEffect, useRef } from 'react';
import {
  EDGE_GUARD_PX,
  SWIPE_HOLD_MS,
  SWIPE_LOCK_PX,
  isSwipeBlocked,
  nextPane,
  shouldSwitch,
} from '@/lib/todayPaneSwipe';
import { swipeHaptic } from '@/lib/haptics';
import { setPaneProgress } from '@/lib/todayPaneProgress';
import { TODAY_PANES } from '@/lib/todayPaneSwipe';
import { paneSwipeFraction } from '@/lib/segmentSnap';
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
      if (e.defaultPrevented || e.touches.length !== 1) { tracking = false; setPaneProgress(null); return; }
      const t = e.touches[0];
      lx = t.clientX; ly = t.clientY; lt = performance.now();
      if (!locked) {
        const dx = Math.abs(lx - sx);
        const dy = Math.abs(ly - sy);
        if (Math.max(dx, dy) < SWIPE_LOCK_PX) return;
        if (lt - st > SWIPE_HOLD_MS || dy >= dx) { tracking = false; return; }
        locked = 'x';
      }
      if (locked === 'x') {
        const idx = TODAY_PANES.indexOf(currentRef.current);
        setPaneProgress(paneSwipeFraction(idx, lx - sx, window.innerWidth, TODAY_PANES.length));
      }
    };
    const onEnd = () => {
      let next: TodayPane | null = null;
      if (tracking && locked === 'x') {
        const dx = lx - sx;
        if (shouldSwitch(dx, ly - sy, lt - st)) next = nextPane(currentRef.current, dx);
      }
      tracking = false;
      // Switch first, then release the live progress, so the thumb glides from
      // the finger straight to the new segment instead of via the old one.
      if (next) {
        swipeHaptic();
        onSwitchRef.current(next);
      }
      setPaneProgress(null);
    };
    const onCancel = () => { tracking = false; setPaneProgress(null); };

    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: true });
    document.addEventListener('touchend', onEnd, { passive: true });
    document.addEventListener('touchcancel', onCancel, { passive: true });
    return () => {
      setPaneProgress(null);
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onCancel);
    };
  }, [enabled]);
}
