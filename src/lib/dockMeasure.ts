// Fixed docks (composer, Log button) are positioned from a pane's
// getBoundingClientRect. That rect is wrong while an ancestor is transformed:
// the push drawer scales/translates .nav-shell (html[data-nav-active]) and the
// Today pane slide-in translates the pane. A measurement taken then left the
// composer squeezed to a sliver after the drawer closed, because nothing
// re-measured. These helpers skip such moments and re-measure once settled.

export const DOCK_REMEASURE_EVENT = 'dock-remeasure';

/** True while the nav drawer transform is on screen (open or still closing). */
export function dockMeasureBlocked(): boolean {
  return typeof document !== 'undefined' && document.documentElement.hasAttribute('data-nav-active');
}

/** Re-run `update` on resize, scroll, finished animations and drawer settle. Returns cleanup. */
export function subscribeDockMeasure(update: () => void): () => void {
  window.addEventListener('resize', update);
  window.addEventListener('scroll', update, true);
  window.addEventListener('animationend', update, true);
  window.addEventListener(DOCK_REMEASURE_EVENT, update);
  return () => {
    window.removeEventListener('resize', update);
    window.removeEventListener('scroll', update, true);
    window.removeEventListener('animationend', update, true);
    window.removeEventListener(DOCK_REMEASURE_EVENT, update);
  };
}
