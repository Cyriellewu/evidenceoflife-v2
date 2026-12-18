/** True when the reader asked the system for less motion. Safe where matchMedia is missing. */
export function prefersReducedMotion(): boolean {
  try {
    return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}
