/**
 * Swipe haptic tick. iOS Safari has no vibrate API, but since iOS 17.4 toggling
 * an `<input type="checkbox" switch>` (via its label) fires a system haptic.
 * We click a hidden label for one cached switch. Must be called from a
 * user-gesture handler (touchend/pointerup of a committed swipe). Not gated on
 * prefers-reduced-motion (that setting is about animation, not haptics). Falls back to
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

function getSwitchLabel(): HTMLLabelElement | null {
  if (label?.isConnected) return label;
  if (typeof document === 'undefined' || !document.body) return null;
  const el = document.createElement('label');
  el.setAttribute('aria-hidden', 'true');
  // Real, on-screen, non-zero-size control (nearly transparent): WebKit's haptic
  // follows the actual switch control, so an off-screen / opacity:0 / 1px element
  // may not drive it.
  el.style.cssText =
    'position:fixed;right:0;bottom:0;width:44px;height:44px;opacity:0.01;pointer-events:none;z-index:-1;';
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

/** The iOS switch path on its own (no vibrate shortcut). Exposed for /lab/haptics. */
export function switchLabelHaptic(): void {
  try {
    getSwitchLabel()?.click();
  } catch {
    /* ignore */
  }
}

/** Fire one light haptic tick for a committed swipe. */
export function swipeHaptic(): void {
  try {
    if (typeof window === 'undefined' || !isHapticsEnabled()) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(8);
      return;
    }
    getSwitchLabel()?.click();
  } catch {
    /* haptics must never break navigation */
  }
}

/**
 * Build the switch ahead of the first swipe (on the first touch) so the first
 * committed swipe does not have to create it inside the gesture.
 */
export function warmUpHaptics(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') return;
    getSwitchLabel();
  } catch {
    /* ignore */
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('touchstart', warmUpHaptics, { once: true, passive: true, capture: true });
}

/** Test helper: forget the cached element. */
export function __resetHapticsForTests(): void {
  label?.remove();
  label = null;
}
