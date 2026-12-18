import { useEffect, useRef, type RefObject } from 'react';
import { EDGE_GUARD_PX, resolveSwipe, type SwipeAxis, type SwipeDir } from '@/lib/calendarSwipe';
import { lockAxis } from '@/lib/navSwipe';
import { swipeHaptic } from '@/lib/haptics';

interface Options {
  axis: SwipeAxis;
  enabled?: boolean;
  onSwipe: (dir: SwipeDir) => void;
  /** Move the element with the finger (damped) while dragging, then spring back. */
  follow?: boolean;
  /** Touches that begin inside a match of this selector belong to a nested handler, not this one. */
  ignoreSelector?: string;
}

/** Share of the finger's travel the element follows; the rest is resistance. */
const FOLLOW_RATIO = 0.3;
const FOLLOW_MAX_PX = 36;

/**
 * Recognises one-finger swipes on `ref` with passive touch listeners (so
 * scrolling is never blocked by the hook itself). The axis locks after a few
 * pixels: a swipe on the other axis is ignored and left to the browser.
 */
export function useSwipeGesture(ref: RefObject<HTMLElement>, { axis, enabled = true, onSwipe, follow = false, ignoreSelector }: Options) {
  const onSwipeRef = useRef(onSwipe);
  onSwipeRef.current = onSwipe;

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    let tracking = false;
    let locked = false;
    let startX = 0;
    let startY = 0;
    let startT = 0;

    const reset = (animate: boolean) => {
      if (!follow) return;
      el.style.transition = animate ? 'transform 260ms cubic-bezier(0.32, 0.72, 0, 1)' : '';
      el.style.transform = '';
    };

    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      tracking = e.touches.length === 1;
      locked = false;
      if (!tracking) return;
      // The left edge opens the nav drawer; sideways swipes there are not ours.
      if (axis === 'x' && t.clientX <= EDGE_GUARD_PX) { tracking = false; return; }
      const target = e.target as Element | null;
      if (target?.closest?.('input, textarea, select, [data-no-swipe]')) { tracking = false; return; }
      if (ignoreSelector && target?.closest?.(ignoreSelector)) { tracking = false; return; }
      startX = t.clientX;
      startY = t.clientY;
      startT = performance.now();
    };
    const onMove = (e: TouchEvent) => {
      if (!tracking) return;
      const t = e.touches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      if (!locked) {
        const a = lockAxis(dx, dy);
        if (a === null) return;
        if (a !== axis) { tracking = false; return; }
        locked = true;
        if (follow) el.style.transition = 'none';
      }
      if (follow) {
        const d = (axis === 'x' ? dx : dy) * FOLLOW_RATIO;
        const clamped = Math.max(-FOLLOW_MAX_PX, Math.min(FOLLOW_MAX_PX, d));
        el.style.transform = axis === 'x' ? `translate3d(${clamped}px,0,0)` : `translate3d(0,${clamped}px,0)`;
      }
    };
    const onEnd = (e: TouchEvent) => {
      if (!tracking) return;
      tracking = false;
      const wasLocked = locked;
      locked = false;
      const t = e.changedTouches[0];
      const dir = t ? resolveSwipe(t.clientX - startX, t.clientY - startY, performance.now() - startT, axis) : null;
      // A committed swipe swaps the content, so only a cancelled drag springs back.
      reset(wasLocked && !dir);
      if (dir) {
        swipeHaptic();
        onSwipeRef.current(dir);
      }
    };
    const onCancel = () => {
      tracking = false;
      locked = false;
      reset(true);
    };

    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: true });
    el.addEventListener('touchend', onEnd, { passive: true });
    el.addEventListener('touchcancel', onCancel, { passive: true });
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onCancel);
    };
  }, [ref, axis, enabled, follow, ignoreSelector]);
}
