/**
 * Which focus-timer layout to render. Read once from `?timerLayout=a|b|c`
 * (so a link can show the owner each variant) and cached for the session.
 *
 * - `a`: ring. A focus card over the page with one ring, the elapsed time,
 *   Pause and Finish. Everything else appears after Finish.
 * - `b` (default): sheet. No full overlay: the pill expands in place into a
 *   compact sheet, and Finish turns that sheet into "What did you do?" + Save.
 * - `c`: classic. The earlier overlay (ring, tree stage, end-time row, slider).
 */
export type TimerLayout = 'a' | 'b' | 'c';

export const DEFAULT_TIMER_LAYOUT: TimerLayout = 'b';

let cached: TimerLayout | null = null;

export function getTimerLayout(): TimerLayout {
  if (cached) return cached;
  let raw: string | null = null;
  try {
    raw = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('timerLayout');
  } catch {
    raw = null;
  }
  cached = raw === 'a' || raw === 'b' || raw === 'c' ? raw : DEFAULT_TIMER_LAYOUT;
  return cached;
}

/** Tests only: forget the cached value so the next read sees the URL again. */
export function resetTimerLayoutForTests(): void {
  cached = null;
}

/** Starting a timer opens the full timer only where it is a focus mode (ring, classic). */
export function timerOpensOnStart(layout: TimerLayout): boolean {
  return layout !== 'b';
}

/**
 * Elapsed time with a unit, for the pill and task rows: "45s", "12m", "1h 5m".
 * A bare "07:04" read as a clock time (PM finding pm-15).
 */
export function formatElapsedShort(sec: number, lang: string): string {
  const s = Math.max(0, Math.floor(sec));
  if (s < 60) return lang === 'zh' ? `${s}秒` : `${s}s`;
  const totalMin = Math.floor(s / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (lang === 'zh') {
    if (h === 0) return `${m}分钟`;
    return m > 0 ? `${h}小时${m}分` : `${h}小时`;
  }
  if (h === 0) return `${m}m`;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

/**
 * Prototype only: `?timerDesign=a|b|c` swaps the phone's running timer and its
 * minimised bubble for one of three designs the owner is choosing between.
 * a = quiet ring, b = journal page, c = big plant in a thin ink circle.
 * Without the param nothing changes (null).
 */
export type TimerDesign = 'a' | 'b' | 'c';

let cachedDesign: TimerDesign | null | undefined;

export function getTimerDesign(): TimerDesign | null {
  if (cachedDesign !== undefined) return cachedDesign;
  let raw: string | null = null;
  try {
    raw = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('timerDesign');
  } catch {
    raw = null;
  }
  cachedDesign = raw === 'a' || raw === 'b' || raw === 'c' ? raw : null;
  return cachedDesign;
}
