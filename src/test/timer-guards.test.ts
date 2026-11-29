/** A running focus timer must survive timeline drops and tail/plan block drags. */
import { describe, it, expect } from 'vitest';
import { isTodoTimerRunning, timelineDropPatch } from '@/lib/focusTimer';
import { isBlockTimerActive } from '@/components/views/planTimeline/planTimelinePrimitives';

const startISO = '2026-03-03T09:00:00.000Z';
const endISO = '2026-03-03T09:30:00.000Z';
const base = { startISO, endISO, durationSec: 1800 };

describe('timelineDropPatch', () => {
  it('past slot, timer not running: logs actual time and marks done (unchanged behaviour)', () => {
    expect(timelineDropPatch({ ...base, slotHasPassed: true, timerRunning: false })).toEqual({
      timer_started_at: startISO,
      timer_ended_at: endISO,
      timer_seconds: 1800,
      is_completed: true,
      progress: 100,
      plan_started_at: null,
      plan_ended_at: null,
    });
  });

  it('past slot, timer RUNNING: only plan time changes, no timer/completion fields', () => {
    const patch = timelineDropPatch({ ...base, slotHasPassed: true, timerRunning: true });
    expect(patch).toEqual({ plan_started_at: startISO, plan_ended_at: endISO });
    for (const k of ['timer_started_at', 'timer_ended_at', 'timer_seconds', 'is_completed', 'progress']) {
      expect(patch).not.toHaveProperty(k);
    }
  });

  it('future slot: only plan time, running or not (unchanged behaviour)', () => {
    const plan = { plan_started_at: startISO, plan_ended_at: endISO };
    expect(timelineDropPatch({ ...base, slotHasPassed: false, timerRunning: false })).toEqual(plan);
    expect(timelineDropPatch({ ...base, slotHasPassed: false, timerRunning: true })).toEqual(plan);
  });

  it('is driven by isTodoTimerRunning for a started, unended todo', () => {
    const t = { timer_started_at: new Date(Date.now() - 60_000).toISOString(), timer_ended_at: null };
    expect(isTodoTimerRunning(t)).toBe(true);
  });
});

describe('isBlockTimerActive', () => {
  const active = new Set(['abc']);
  it('matches the bare todo id and its tail-/plan- block ids', () => {
    expect(isBlockTimerActive('abc', active)).toBe(true);
    expect(isBlockTimerActive('tail-abc', active)).toBe(true);
    expect(isBlockTimerActive('plan-abc', active)).toBe(true);
  });
  it('does not match other tasks or an empty set', () => {
    expect(isBlockTimerActive('tail-xyz', active)).toBe(false);
    expect(isBlockTimerActive('abc', new Set())).toBe(false);
    expect(isBlockTimerActive('abc', undefined)).toBe(false);
  });
});
