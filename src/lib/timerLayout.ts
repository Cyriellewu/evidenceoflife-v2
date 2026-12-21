/**
 * Which focus-timer layout to render. Read once from `?timerLayout=b|c`
 * (so a link can show the owner each variant) and cached for the session.
 *
 * - `b` (default): the focus card. No backdrop (the page keeps scrolling): the
 *   title, a big ring with the tree and clock, the start time, Pause and
 *   Finish; Finish shows one progress bar at 100% (= done) and Done.
 * - `c`: classic. The earlier full-screen overlay (ring, tree stage, end-time
 *   row, slider), kept for comparison and its tests.
 *
 * The param is desktop-only. A phone (max-width 767px) always gets `b`: the
 * small sheet over the page and the pill (owner, 2026-12-20: the full journal
 * page was too big). `?timer=page` brings back the journal page and round
 * bubble on a phone so the two can be compared (`journalTimerRequested`).
 */
export type TimerLayout = 'b' | 'c';

export const DEFAULT_TIMER_LAYOUT: TimerLayout = 'b';

let cached: TimerLayout | null = null;

/** Same check as `useIsMobile`: the phone layout below 768px. */
export function isPhoneViewport(): boolean {
  return typeof window !== 'undefined' && window.innerWidth < 768;
}

export function getTimerLayout(): TimerLayout {
  if (isPhoneViewport()) return 'b';
  if (cached) return cached;
  let raw: string | null = null;
  try {
    raw = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('timerLayout');
  } catch {
    raw = null;
  }
  cached = raw === 'b' || raw === 'c' ? raw : DEFAULT_TIMER_LAYOUT;
  return cached;
}

let journalCached: boolean | null = null;

/** `?timer=page`: the phone runs the timer as the full journal page with the round bubble. */
export function journalTimerRequested(): boolean {
  if (journalCached !== null) return journalCached;
  try {
    journalCached = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('timer') === 'page';
  } catch {
    journalCached = false;
  }
  return journalCached;
}

/** Tests only: forget the cached value so the next read sees the URL again. */
export function resetTimerLayoutForTests(): void {
  cached = null;
  journalCached = null;
}

/** Starting a timer opens the full timer only in the classic layout; the card waits for a tap on the pill. */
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
