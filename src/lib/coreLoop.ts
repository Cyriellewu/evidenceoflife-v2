import { trackEvent } from '@/lib/analytics';

/**
 * Core-loop analytics: timer_completed, recap_viewed, plan_scheduled and
 * core_loop_completed. Properties are enums / buckets only, never user text.
 * "Once per day" flags live in localStorage per user per local day (per
 * device, like trackDayReturned); SQL stays canonical for real metrics.
 */

export type TimerCompletedSource = 'complete' | 'save_continue' | 'auto_stop_forgotten' | 'auto_stop_long_break';
export type MinutesBucket = '<5' | '5-25' | '25-60' | '60+';
export type CoreLoopSignal = 'planned' | 'timer' | 'moment' | 'recap';

export function minutesBucket(seconds: number): MinutesBucket {
  const minutes = Number.isFinite(seconds) ? Math.max(0, seconds) / 60 : 0;
  if (minutes < 5) return '<5';
  if (minutes < 25) return '5-25';
  if (minutes < 60) return '25-60';
  return '60+';
}

export type CoreLoopFlags = Partial<Record<CoreLoopSignal, boolean>> & { done?: boolean };

/** ≥1 planned task, ≥1 finished timer session, and ≥1 moment or a recap view. */
export function isCoreLoopComplete(flags: CoreLoopFlags): boolean {
  return !!flags.planned && !!flags.timer && (!!flags.moment || !!flags.recap);
}

function localDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const storageKey = (userId: string, day: string) => `analytics.core_loop.${userId}.${day}`;

function readFlags(key: string): CoreLoopFlags {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? (parsed as CoreLoopFlags) : {};
  } catch {
    return {};
  }
}

function writeFlags(key: string, flags: CoreLoopFlags) {
  try {
    window.localStorage.setItem(key, JSON.stringify(flags));
  } catch {
    // best-effort
  }
}

/** Records a signal for today; fires core_loop_completed the first time all conditions hold. */
export function markCoreLoopSignal(userId: string, signal: CoreLoopSignal, now: Date = new Date()): boolean {
  if (typeof window === 'undefined' || !userId) return false;
  const key = storageKey(userId, localDayKey(now));
  const flags = readFlags(key);
  if (flags.done) return false;
  flags[signal] = true;
  const complete = isCoreLoopComplete(flags);
  if (complete) flags.done = true;
  writeFlags(key, flags);
  if (complete) trackEvent('core_loop_completed');
  return complete;
}

export function trackTimerCompleted(userId: string, source: TimerCompletedSource, workingSeconds: number, now: Date = new Date()) {
  trackEvent('timer_completed', { source, minutes: minutesBucket(workingSeconds) });
  markCoreLoopSignal(userId, 'timer', now);
}

export function trackPlanScheduled(userId: string, source?: 'drag' | 'range' | 'auto', now: Date = new Date()) {
  trackEvent('plan_scheduled', { source });
  markCoreLoopSignal(userId, 'planned', now);
}

/** recap_viewed fires at most once per user per local day. */
export function trackRecapViewed(userId: string, now: Date = new Date()) {
  if (typeof window === 'undefined' || !userId) return;
  const key = `analytics.recap_viewed.${userId}`;
  const today = localDayKey(now);
  try {
    if (window.localStorage.getItem(key) === today) return;
    window.localStorage.setItem(key, today);
  } catch {
    return;
  }
  trackEvent('recap_viewed');
  markCoreLoopSignal(userId, 'recap', now);
}
