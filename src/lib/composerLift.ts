import { useEffect, useState } from 'react';

/**
 * Phone: how far above the bottom of the screen the floating timer pill must
 * rest so it clears the page's docked composer. The pill sits at a fixed height
 * that fits a one-line composer; a draft that grows to several lines (Habits,
 * Deadlines, Notes) used to slide under it. Returns 0 when there is no visible
 * composer docked at the bottom of `<main>`.
 */
const GAP_PX = 8;
const COMPOSER_SELECTOR = 'main [data-testid="composer-box"]';

export function composerLiftPx(rect: { top: number; bottom: number; height: number }, viewportHeight: number): number {
  if (!(rect.height > 0) || viewportHeight <= 0) return 0;
  // Only a composer resting at the bottom of the screen; one inline in a list scrolls with it.
  if (rect.bottom < viewportHeight * 0.8) return 0;
  return Math.max(0, Math.ceil(viewportHeight - rect.top + GAP_PX));
}

function measure(): number {
  let lift = 0;
  for (const el of Array.from(document.querySelectorAll<HTMLElement>(COMPOSER_SELECTOR))) {
    lift = Math.max(lift, composerLiftPx(el.getBoundingClientRect(), window.innerHeight));
  }
  return lift;
}

export function useComposerLift(active: boolean): number {
  const [lift, setLift] = useState(0);

  useEffect(() => {
    if (!active || typeof document === 'undefined') {
      setLift(0);
      return;
    }
    const main = document.querySelector('main');
    let frame = 0;
    const observed = new Set<Element>();
    const RO = typeof ResizeObserver === 'undefined' ? null : ResizeObserver;
    const update = () => {
      frame = 0;
      setLift(measure());
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const ro = RO ? new RO(schedule) : null;
    // Composers mount and unmount as pages change; observe whichever are there.
    const track = () => {
      for (const el of Array.from(observed)) {
        if (!el.isConnected) { observed.delete(el); ro?.unobserve(el); }
      }
      for (const el of Array.from(document.querySelectorAll(COMPOSER_SELECTOR))) {
        if (!observed.has(el)) { observed.add(el); ro?.observe(el); }
      }
      schedule();
    };
    const mo = main && typeof MutationObserver !== 'undefined' ? new MutationObserver(track) : null;
    mo?.observe(main!, { childList: true, subtree: true });
    window.addEventListener('resize', schedule);
    track();
    return () => {
      if (frame) cancelAnimationFrame(frame);
      mo?.disconnect();
      ro?.disconnect();
      window.removeEventListener('resize', schedule);
    };
  }, [active]);

  return active ? lift : 0;
}
