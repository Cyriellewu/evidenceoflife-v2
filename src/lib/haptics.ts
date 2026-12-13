/**
 * Swipe haptic tick. iOS Safari has no vibrate API, but since iOS 17.4 toggling
 * an `<input type="checkbox" switch>` (via its label) fires a system haptic.
 * We click a hidden label for one cached switch. Must be called from a
 * user-gesture handler (touchend/pointerup of a committed swipe). Falls back to
 * navigator.vibrate, otherwise silently does nothing. Never throws.
 */

export const HAPTICS_KEY = 'eol.haptics';

let label: HTMLLabelElement | null = null;

export function isHapticsEnabled(): boolean {
  try {
    return window.localStorage.getItem(HAPTICS_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setHapticsEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(HAPTICS_KEY, enabled ? 'on' : 'off');
  } catch {
    /* storage unavailable: preference just does not persist */
  }
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
  } catch {
    return false;
  }
}

function getSwitchLabel(): HTMLLabelElement | null {
  if (label?.isConnected) return label;
  if (typeof document === 'undefined' || !document.body) return null;
  const el = document.createElement('label');
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText =
    'position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.tabIndex = -1;
  input.setAttribute('aria-hidden', 'true');
  el.appendChild(input);
  document.body.appendChild(el);
  label = el;
  return el;
}

/** Fire one light haptic tick for a committed swipe. */
export function swipeHaptic(): void {
  try {
    if (typeof window === 'undefined' || !isHapticsEnabled() || prefersReducedMotion()) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(8);
      return;
    }
    getSwitchLabel()?.click();
  } catch {
    /* haptics must never break navigation */
  }
}

/** Test helper: forget the cached element. */
export function __resetHapticsForTests(): void {
  label?.remove();
  label = null;
}
