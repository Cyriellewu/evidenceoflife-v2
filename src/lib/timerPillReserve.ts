import { useEffect, useRef, type RefObject } from 'react';

/**
 * Room the floating timer pill(s) need at the bottom of a scroll area, as the
 * CSS variable `--timer-pill-reserve` on <html>: the distance from the top of
 * the pill stack to the bottom of the viewport, plus a small gap. Scroll
 * containers keep at least that much bottom padding (like the composer's
 * room), so the pill never sits on the last task row, timeline block or
 * calendar card (PM finding pm-05). A pill dragged up the screen (desktop)
 * reserves nothing.
 */
const sizes = new Map<symbol, number>();
const GAP_PX = 24;

function apply() {
  if (typeof document === 'undefined') return;
  const px = Math.max(0, ...sizes.values());
  document.documentElement.style.setProperty('--timer-pill-reserve', `${px}px`);
}

export function pillReservePx(rectTop: number, viewportHeight: number): number {
  if (!Number.isFinite(rectTop) || viewportHeight <= 0) return 0;
  // Only a pill resting in the lower part of the screen covers the end of a list.
  if (rectTop < viewportHeight * 0.55) return 0;
  return Math.max(0, Math.ceil(viewportHeight - rectTop + GAP_PX));
}

export function useTimerPillReserve(ref: RefObject<HTMLElement>, active: boolean): void {
  const keyRef = useRef<symbol>(Symbol('timer-pill'));

  // Re-measure after every render of the owner (it re-renders while a timer
  // ticks), on resize, and when the stack itself changes size.
  useEffect(() => {
    const key = keyRef.current;
    const el = ref.current;
    if (!active || !el) {
      if (sizes.delete(key)) apply();
      return;
    }
    const next = pillReservePx(el.getBoundingClientRect().top, window.innerHeight);
    if (sizes.get(key) !== next) {
      sizes.set(key, next);
      apply();
    }
  });

  useEffect(() => {
    const key = keyRef.current;
    const el = ref.current;
    if (!active || !el) return;
    const measure = () => {
      sizes.set(key, pillReservePx(el.getBoundingClientRect().top, window.innerHeight));
      apply();
    };
    const RO = typeof ResizeObserver === 'undefined' ? null : ResizeObserver;
    const ro = RO ? new RO(measure) : null;
    ro?.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
      sizes.delete(key);
      apply();
    };
  }, [ref, active]);
}
