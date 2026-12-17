import { parseISO } from 'date-fns';
import { isMomentTimerRunning } from '@/lib/focusTimer';
import { mergedWallClockFocusMinutes } from '@/lib/mergedWallClockMinutes';
import type { Todo } from '@/hooks/useTodos';
import type { Moment } from '@/types';

/**
 * One definition per word, used by every screen that shows a day's time.
 *
 *  - "focused"  = timer time: stopped or running timers on tasks and moments,
 *                 overlap-merged so the same span is never counted twice.
 *  - "recorded" = everything the day shows on its chart: focused time plus the
 *                 moments that carry no timer (counted for a few minutes each).
 *                 Computed by `bucketDayDistribution`; see `recordedMinutes`.
 */

type Span = { start: number; end: number };

/** Timer spans (epoch ms) for one day's tasks and moments. */
export function focusIntervalsMs(
  allTodos: readonly Todo[],
  dayMoments: readonly Moment[],
  dayStr: string,
  nowMs: number = Date.now(),
): Span[] {
  const spans: Span[] = [];
  // A running timer only counts up to "now" when the day really is today; for past
  // days (and the frozen demo day) a forgotten running timer adds nothing.
  const dayStartMs = new Date(`${dayStr}T00:00:00`).getTime();
  const isRealToday = new Date(dayStartMs).toDateString() === new Date(nowMs).toDateString();

  for (const t of allTodos) {
    if (t.date !== dayStr || !t.timer_started_at) continue;
    if (t.is_completed && t.timer_ended_at) {
      spans.push({ start: parseISO(t.timer_started_at).getTime(), end: parseISO(t.timer_ended_at).getTime() });
    } else if (!t.timer_ended_at && isRealToday) {
      const start = Math.max(parseISO(t.timer_started_at).getTime(), dayStartMs);
      if (start < nowMs) spans.push({ start, end: nowMs });
    }
  }

  for (const m of dayMoments) {
    if (m.date !== dayStr) continue;
    // A moment with a start but no end is usually a note pinned to a time, so only a
    // genuinely running moment timer extends to now, and only today.
    const running = isMomentTimerRunning(m);
    if (!m.timer_started_at || !(m.timer_ended_at || (running && isRealToday))) continue;
    const start = m.timer_ended_at
      ? parseISO(m.timer_started_at).getTime()
      : Math.max(parseISO(m.timer_started_at).getTime(), dayStartMs);
    const end = m.timer_ended_at ? parseISO(m.timer_ended_at).getTime() : nowMs;
    if (end > start) spans.push({ start, end });
  }
  return spans;
}

/** "Focused": minutes of timer time on `dayStr`, overlaps merged. */
export function focusedMinutes(
  allTodos: readonly Todo[],
  dayMoments: readonly Moment[],
  dayStr: string,
  nowMs: number = Date.now(),
): number {
  return Math.round(mergedWallClockFocusMinutes(focusIntervalsMs(allTodos, dayMoments, dayStr, nowMs)));
}

/** "Recorded": the total of the day's time-of-day chart (timer time + untimed moments). */
export function recordedMinutes(buckets: ReadonlyArray<{ totalMin: number }>): number {
  return buckets.reduce((n, b) => n + b.totalMin, 0);
}
