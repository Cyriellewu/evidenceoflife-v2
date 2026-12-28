import { useSyncExternalStore } from 'react';

/**
 * Is something open that the floating timer pill must step aside for? Any open
 * sheet, dialog, drawer or popover (Radix / vaul set `data-state="open"` on
 * them), or the composer's inline "+" option row. The pill used to draw over
 * the Calendar day sheet and hide the "+" row's Photo / Link options (pm audit #3).
 *
 * One MutationObserver for the whole app, shared by every pill.
 */
export const PILL_COVER_SELECTOR = [
  '[role="dialog"][data-state="open"]',
  '[role="alertdialog"][data-state="open"]',
  '[data-vaul-drawer][data-state="open"]',
  '[data-testid="composer-options"]',
  '[data-hides-timer-pill]',
].join(',');

export function isPillCovered(root: ParentNode = document): boolean {
  return root.querySelector(PILL_COVER_SELECTOR) !== null;
}

let covered = false;
let observer: MutationObserver | null = null;
const listeners = new Set<() => void>();

function check() {
  const next = isPillCovered();
  if (next === covered) return;
  covered = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!observer && typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
    observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-state'] });
    check();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && observer) {
      observer.disconnect();
      observer = null;
      covered = false;
    }
  };
}

const getSnapshot = () => covered;
const getServerSnapshot = () => false;

export function useTimerPillCovered(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
