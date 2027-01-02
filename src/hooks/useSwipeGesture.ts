import { useEffect, useRef, type RefObject } from 'react';
import { EDGE_GUARD_PX, resolveSwipe, type SwipeAxis, type SwipeDir } from '@/lib/calendarSwipe';
import { lockAxis } from '@/lib/navSwipe';
import { swipeHaptic } from '@/lib/haptics';
import { DUR, EASE_STANDARD } from '@/lib/motion';

interface Options {
  axis: SwipeAxis;
  enabled?: boolean;
  onSwipe: (dir: SwipeDir) => void;
  /**
   * Move the element with the finger while dragging (1:1, with resistance past
   * half its size), then spring back or hand the offset to the incoming page.
   */
  follow?: boolean;
  /** Touches that begin inside a match of this selector belong to a nested handler, not this one. */
  ignoreSelector?: string;
}

/** The element follows the finger 1:1 up to this share of its size... */
const FOLLOW_FREE = 0.5;
/** ...and past it moves this much per pixel (rubber band at the edges). */
const FOLLOW_RESIST = 0.35;
/** The incoming page never starts further out than this share of the size (the old fixed 40%). */
const ENTER_MAX = 0.4;
/** CSS variable the paging keyframes read for the incoming page's start offset (index.css). */
export const SWIPE_FROM_VAR = '--swipe-from';

/** Where the element sits for a finger travel of `d` px on an element `size` px long. */
export function followOffset(d: number, size: number): number {
  const free = size * FOLLOW_FREE;
  const a = Math.abs(d);
  if (a <= free || size <= 0) return d;
  return Math.sign(d) * (free + (a - free) * FOLLOW_RESIST);
}

/**
 * How far out (px, always positive) the incoming page starts after a committed
 * swipe released at `offset`: where it would be had it trailed the old page,
 * capped at the old 40% so a short flick keeps the old entrance.
 */
export function enterFrom(offset: number, size: number): number {
  if (size <= 0) return 0;
  return Math.max(0, Math.min(size * ENTER_MAX, size - Math.abs(offset)));
}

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
    let size = 0;
    let offset = 0;
    let clearFrom = 0;

    const reset = (animate: boolean) => {
      if (!follow) return;
      el.style.transition = animate ? `transform ${DUR.medium}ms ${EASE_STANDARD}` : '';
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
      offset = 0;
      // Read the size once here, not on every move.
      if (follow) size = axis === 'x' ? el.offsetWidth : el.offsetHeight;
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
        offset = followOffset(axis === 'x' ? dx : dy, size);
        el.style.transform = axis === 'x' ? `translate3d(${offset}px,0,0)` : `translate3d(0,${offset}px,0)`;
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
      // The incoming page then starts where it would trail the finger instead of
      // a fixed 40% out on the far side.
      if (dir && follow && wasLocked) {
        el.style.setProperty(SWIPE_FROM_VAR, `${Math.round(enterFrom(offset, size))}px`);
        window.clearTimeout(clearFrom);
        clearFrom = window.setTimeout(() => el.style.removeProperty(SWIPE_FROM_VAR), DUR.medium + 120);
      }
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
      window.clearTimeout(clearFrom);
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onCancel);
    };
  }, [ref, axis, enabled, follow, ignoreSelector]);
}
