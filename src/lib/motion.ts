/**
 * Motion tokens for code that animates from JS (WAAPI, inline transitions,
 * timers that wait for an exit). Same numbers as the CSS variables in
 * src/styles/tokens.css; keep the two in step.
 */
import { prefersReducedMotion } from '@/lib/reducedMotion';

export const EASE_STANDARD = 'cubic-bezier(0.32, 0.72, 0, 1)';
export const EASE_EXIT = 'cubic-bezier(0.4, 0, 1, 1)';
export const EASE_PRESS = 'cubic-bezier(0.2, 0, 0, 1)';

export const DUR = {
  press: 100,
  micro: 150,
  small: 200,
  medium: 280,
  sheet: 380,
  sheetClose: 260,
  /** What movement becomes under prefers-reduced-motion: a short fade. */
  reduced: 120,
} as const;

/** A duration from DUR, capped to the reduced-motion fade when the reader asked for less motion. */
export function motionMs(ms: number): number {
  return prefersReducedMotion() ? Math.min(ms, DUR.reduced) : ms;
}
