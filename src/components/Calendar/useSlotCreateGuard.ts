import { useCallback, useEffect, useRef, useState } from 'react';

/** A touch that travels further than this is a scroll, never a create. */
export const SLOT_MOVE_THRESHOLD_PX = 8;
export const SLOT_LONG_PRESS_MS = 350;
export const SLOT_GHOST_MS = 3000;
export const SLOT_DEFAULT_MINUTES = 30;

interface Press<T> {
  target: T;
  minute: number;
  x: number;
  y: number;
  scrollTop: number;
  moved: boolean;
  fired: boolean;
}

/**
 * Touch/pen guard for "create an event in an empty slot" on Day/Week.
 * - a move over 8px, a pointercancel, or any scroll of the container aborts;
 * - a plain tap only shows a ghost chip (second tap on the chip creates);
 * - a ~350ms still press creates directly, with a haptic tick.
 * Mouse input is not handled here (it keeps drag-to-create).
 */
export function useSlotCreateGuard<T>(
  scrollRef: React.RefObject<HTMLElement>,
  onLongPress: (target: T, minute: number) => void,
) {
  const [ghost, setGhost] = useState<{ target: T; minute: number } | null>(null);
  const press = useRef<Press<T> | null>(null);
  const longTimer = useRef<number | null>(null);
  const ghostTimer = useRef<number | null>(null);
  const onLongPressRef = useRef(onLongPress);
  onLongPressRef.current = onLongPress;

  const clearLong = () => {
    if (longTimer.current != null) window.clearTimeout(longTimer.current);
    longTimer.current = null;
  };
  const clearGhost = useCallback(() => {
    if (ghostTimer.current != null) window.clearTimeout(ghostTimer.current);
    ghostTimer.current = null;
    setGhost(null);
  }, []);
  useEffect(() => () => {
    clearLong();
    if (ghostTimer.current != null) window.clearTimeout(ghostTimer.current);
  }, []);

  const scrolled = () => !!press.current && !!scrollRef.current
    && Math.abs(scrollRef.current.scrollTop - press.current.scrollTop) > 0;

  const abort = useCallback(() => {
    clearLong();
    if (press.current) press.current.moved = true;
  }, []);

  const onPressStart = useCallback((e: { clientX: number; clientY: number }, target: T, minute: number) => {
    clearLong();
    clearGhost();
    press.current = {
      target, minute, x: e.clientX, y: e.clientY,
      scrollTop: scrollRef.current?.scrollTop ?? 0, moved: false, fired: false,
    };
    longTimer.current = window.setTimeout(() => {
      const p = press.current;
      if (!p || p.moved || scrolled()) return;
      p.fired = true;
      try { navigator.vibrate?.(10); } catch { /* unsupported */ }
      onLongPressRef.current(p.target, p.minute);
    }, SLOT_LONG_PRESS_MS);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clearGhost, scrollRef]);

  const onPressMove = useCallback((e: { clientX: number; clientY: number }) => {
    const p = press.current;
    if (!p || p.moved) return;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > SLOT_MOVE_THRESHOLD_PX) abort();
  }, [abort]);

  /** Returns true when the press was a clean tap (and shows the ghost). */
  const onPressEnd = useCallback((): boolean => {
    const p = press.current;
    press.current = null;
    clearLong();
    if (!p || p.moved || p.fired || (scrollRef.current && scrollRef.current.scrollTop !== p.scrollTop)) return false;
    setGhost({ target: p.target, minute: p.minute });
    ghostTimer.current = window.setTimeout(clearGhost, SLOT_GHOST_MS);
    return true;
  }, [clearGhost, scrollRef]);

  const onPressCancel = useCallback(() => { abort(); press.current = null; }, [abort]);

  /** Put on the scroll container: scrolling dismisses the ghost and aborts. */
  const onScroll = useCallback(() => {
    abort();
    clearGhost();
  }, [abort, clearGhost]);

  return { ghost, clearGhost, onPressStart, onPressMove, onPressEnd, onPressCancel, onScroll };
}

/** Start minute → [start, end] for a default-length event that stays within the day. */
export function defaultSlotRange(startMin: number): { startMin: number; endMin: number } {
  const s = Math.max(0, Math.min(startMin, 24 * 60 - SLOT_DEFAULT_MINUTES));
  return { startMin: s, endMin: s + SLOT_DEFAULT_MINUTES };
}
