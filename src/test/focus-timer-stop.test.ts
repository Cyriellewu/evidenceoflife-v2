/**
 * Pins today's PlanView focus-timer behaviour (PR1 of the timer refactor):
 * planStop reproduces what the FocusTimerOverlay handlers in PlanView.tsx
 * write (onComplete, onSaveAndContinue, onFinishAt, onCancel); togglePause the
 * overlay Rest button and the floating pill toggle; isTodoTimerRunning the
 * former isActivelyRunningTodo copies. Expected values are read from those
 * handlers, not from planStop.
 */
import { describe, it, expect } from 'vitest';
import { inheritedPlanRange, isTodoTimerRunning, planStop, togglePause, type PlanStopTodo } from '@/lib/focusTimer';

const at = (h: number, m = 0, day = 3) => new Date(2026, 2, day, h, m).toISOString();
const TODAY = '2026-03-03';

const todo = (over: Partial<PlanStopTodo> = {}): PlanStopTodo => ({
  id: 't1',
  title: '📚 Study',
  tags: ['learn'],
  progress: 0,
  parent_due_id: null,
  plan_started_at: null,
  plan_ended_at: null,
  timer_started_at: at(9),
  timer_ended_at: null,
  timer_seconds: 100,
  ...over,
});

const moment = (start: string, end: string, sec: number, date = TODAY) => ({
  date,
  text: '📚 Study',
  emoji: '📚',
  photos: [],
  tags: ['focus-session', 'todo-session:t1', 'learn'],
  timer_started_at: start,
  timer_ended_at: end,
  timer_seconds: sec,
});

describe('planStop: onComplete', () => {
  it('100% keeps the span on the todo, completes it, writes no moment', () => {
    const r = planStop({ kind: 'complete', todo: todo(), workingSec: 1800, progress: 100, endedAtISO: at(9, 30), viewedDate: TODAY });
    expect(r.todoPatch).toEqual({ timer_started_at: at(9), timer_ended_at: at(9, 30), timer_seconds: 1900, is_completed: true, progress: 100 });
    expect(r.momentDraft).toBeNull();
    expect(r.parentPatch).toBeNull();
    expect(r.analyticsSource).toBe('complete');
  });

  it('missing progress means 100', () => {
    const r = planStop({ kind: 'complete', todo: todo(), workingSec: 60, endedAtISO: at(9, 1), viewedDate: TODAY });
    expect(r.todoPatch.progress).toBe(100);
    expect(r.todoPatch.is_completed).toBe(true);
  });

  it('progress < 100 detaches the session into a moment and clears timer_* on the todo', () => {
    const r = planStop({ kind: 'complete', todo: todo(), workingSec: 1800, progress: 60, endedAtISO: at(9, 30), viewedDate: TODAY });
    expect(r.todoPatch).toEqual({ timer_started_at: null, timer_ended_at: null, timer_seconds: 1900, is_completed: false, progress: 60 });
    expect(r.momentDraft).toEqual(moment(at(9), at(9, 30), 1800));
  });

  it('a session ending on a day other than the viewed one detaches even at 100%', () => {
    const r = planStop({ kind: 'complete', todo: todo({ timer_started_at: at(9, 0, 2) }), workingSec: 600, progress: 100, endedAtISO: at(9, 10), viewedDate: '2026-03-04' });
    expect(r.todoPatch.timer_started_at).toBeNull();
    expect(r.todoPatch.timer_ended_at).toBeNull();
    expect(r.todoPatch.is_completed).toBe(true);
    expect(r.momentDraft?.date).toBe('2026-03-02');
  });

  it('uses the plan window as the span when the timer is a fresh same-day session', () => {
    const t = todo({ timer_seconds: 0, plan_started_at: at(8, 30), plan_ended_at: at(10) });
    const r = planStop({ kind: 'complete', todo: t, workingSec: 1800, progress: 100, endedAtISO: at(9, 30), viewedDate: TODAY });
    expect(r.todoPatch.timer_started_at).toBe(at(8, 30));
    const d = planStop({ kind: 'complete', todo: t, workingSec: 1800, progress: 50, endedAtISO: at(9, 30), viewedDate: TODAY });
    expect(d.momentDraft).toEqual(moment(at(8, 30), at(9, 30), 1800));
  });

  it('writes the due parent for a due child', () => {
    const r = planStop({ kind: 'complete', todo: todo({ parent_due_id: 'p1' }), workingSec: 60, progress: 40, endedAtISO: at(9, 1), viewedDate: TODAY });
    expect(r.parentPatch).toEqual({ id: 'p1', progress: 40, is_completed: false });
  });

  it('writes no moment when there is no worked time', () => {
    const r = planStop({ kind: 'complete', todo: todo(), workingSec: 0, progress: 30, endedAtISO: at(9, 1), viewedDate: TODAY });
    expect(r.momentDraft).toBeNull();
    expect(r.todoPatch.timer_seconds).toBe(100);
  });
});

describe('planStop: onSaveAndContinue', () => {
  it('always logs the session, banks the time, ends the todo open', () => {
    const r = planStop({ kind: 'save_continue', todo: todo(), workingSec: 900, progress: 40, endedAtISO: at(9, 15), viewedDate: TODAY });
    expect(r.todoPatch).toEqual({ timer_started_at: null, timer_ended_at: at(9, 15), timer_seconds: 1000, progress: 40, is_completed: false });
    expect(r.momentDraft).toEqual(moment(at(9), at(9, 15), 900));
    expect(r.analyticsSource).toBe('save_continue');
  });

  it('falls back to the todo progress, then 0', () => {
    expect(planStop({ kind: 'save_continue', todo: todo({ progress: 25 }), workingSec: 60, endedAtISO: at(9, 1), viewedDate: TODAY }).todoPatch.progress).toBe(25);
    expect(planStop({ kind: 'save_continue', todo: todo({ progress: null }), workingSec: 60, endedAtISO: at(9, 1), viewedDate: TODAY }).todoPatch.progress).toBe(0);
  });

  it('writes the due parent open', () => {
    const r = planStop({ kind: 'save_continue', todo: todo({ parent_due_id: 'p1' }), workingSec: 60, progress: 40, endedAtISO: at(9, 1), viewedDate: TODAY });
    expect(r.parentPatch).toEqual({ id: 'p1', progress: 40, is_completed: false });
  });
});

describe('planStop: onFinishAt', () => {
  it('completed on the viewed day keeps the span and forces 100%', () => {
    const r = planStop({ kind: 'finish_at', todo: todo(), workingSec: 1200, progress: 70, completed: true, endedAtISO: at(9, 20), viewedDate: TODAY });
    expect(r.todoPatch).toEqual({ timer_started_at: at(9), timer_ended_at: at(9, 20), timer_seconds: 1300, progress: 100, is_completed: true });
    expect(r.momentDraft).toBeNull();
    expect(r.analyticsSource).toBe('complete');
  });

  it('not completed detaches and keeps the given progress', () => {
    const r = planStop({ kind: 'finish_at', todo: todo(), workingSec: 1200, progress: 70, completed: false, endedAtISO: at(9, 20), viewedDate: TODAY });
    expect(r.todoPatch).toEqual({ timer_started_at: null, timer_ended_at: null, timer_seconds: 1300, progress: 70, is_completed: false });
    expect(r.momentDraft).toEqual(moment(at(9), at(9, 20), 1200));
  });

  it('completed but ending on a past day detaches (forgotten timer)', () => {
    const r = planStop({ kind: 'finish_at', todo: todo({ timer_started_at: at(9, 0, 2) }), workingSec: 1200, progress: 99, completed: true, endedAtISO: at(9, 20, 2), viewedDate: TODAY });
    expect(r.todoPatch).toEqual({ timer_started_at: null, timer_ended_at: null, timer_seconds: 1300, progress: 100, is_completed: true });
    expect(r.momentDraft).toEqual(moment(at(9, 0, 2), at(9, 20, 2), 1200, '2026-03-02'));
  });

  it('writes the due parent with the final progress', () => {
    const r = planStop({ kind: 'finish_at', todo: todo({ parent_due_id: 'p1' }), workingSec: 60, progress: 70, completed: true, endedAtISO: at(9, 1), viewedDate: TODAY });
    expect(r.parentPatch).toEqual({ id: 'p1', progress: 100, is_completed: true });
  });
});

describe('planStop: onCancel', () => {
  it('only clears the timer fields: no banking, no moment, no analytics', () => {
    const r = planStop({ kind: 'cancel', todo: todo(), workingSec: 500, endedAtISO: at(9, 10), viewedDate: TODAY });
    expect(r).toEqual({ todoPatch: { timer_started_at: null, timer_ended_at: null }, momentDraft: null, parentPatch: null, analyticsSource: null });
  });
});

describe('inheritedPlanRange (getInheritedPlanActualRange)', () => {
  const base = { timer_started_at: at(9), timer_ended_at: null, timer_seconds: 0, plan_started_at: at(8), plan_ended_at: at(10) };
  it('returns the plan window for a fresh same-day session', () => {
    expect(inheritedPlanRange(base)).toEqual({ startISO: at(8), endISO: at(10) });
  });
  it('is null when banked, ended, unplanned, inverted, or from another day', () => {
    expect(inheritedPlanRange({ ...base, timer_seconds: 5 })).toBeNull();
    expect(inheritedPlanRange({ ...base, timer_ended_at: at(9, 5) })).toBeNull();
    expect(inheritedPlanRange({ ...base, plan_ended_at: null })).toBeNull();
    expect(inheritedPlanRange({ ...base, plan_ended_at: at(7) })).toBeNull();
    expect(inheritedPlanRange({ ...base, timer_started_at: at(9, 0, 2) })).toBeNull();
    expect(inheritedPlanRange({ ...base, timer_started_at: null })).toBeNull();
  });
});

describe('togglePause (overlay Rest button, pill toggle)', () => {
  it('pause keeps banked pause time, resume adds the finished pause', () => {
    const paused = togglePause({ pausedAt: null, totalPausedMs: 5000 }, 10_000);
    expect(paused).toEqual({ pausedAt: 10_000, totalPausedMs: 5000 });
    expect(togglePause(paused, 14_000)).toEqual({ pausedAt: null, totalPausedMs: 9000 });
  });
  it('treats missing state as fresh', () => {
    expect(togglePause(undefined, 7)).toEqual({ pausedAt: 7, totalPausedMs: 0 });
  });
});

describe('isTodoTimerRunning (isActivelyRunningTodo)', () => {
  it('needs a start, no end, and a start that is not in the future', () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    expect(isTodoTimerRunning({ timer_started_at: past, timer_ended_at: null })).toBe(true);
    expect(isTodoTimerRunning({ timer_started_at: past, timer_ended_at: past })).toBe(false);
    expect(isTodoTimerRunning({ timer_started_at: null, timer_ended_at: null })).toBe(false);
    expect(isTodoTimerRunning({ timer_started_at: new Date(Date.now() + 3_600_000).toISOString(), timer_ended_at: null })).toBe(false);
    expect(isTodoTimerRunning({ timer_started_at: 'garbage', timer_ended_at: null })).toBe(false);
  });
});
