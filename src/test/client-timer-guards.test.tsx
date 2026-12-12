/**
 * Client guards for stopping a focus timer (stale tabs, stale pauses,
 * deterministic focus-session ids).
 */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/coreLoop', () => ({ trackTimerCompleted: vi.fn() }));

import { useFocusTimer } from '@/hooks/useFocusTimer';
import { guardedTimerWrite } from '@/lib/guardedTimerWrite';
import { planAutoStop, sessionElapsedSec } from '@/lib/focusTimer';
import { focusSessionMomentId, isUniqueViolation, stableWriteUuid } from '@/lib/writeSafety';

const H = 3600_000;
const start = Date.UTC(2026, 2, 3, 9, 0, 0);
const iso = (ms: number) => new Date(ms).toISOString();

describe('stale-pause guard', () => {
  const now = start + 2 * H;

  it('counts a pause that began exactly at the session start', () => {
    const pause = { pausedAt: start, totalPausedMs: 0 };
    // paused the whole time: no work
    expect(sessionElapsedSec(iso(start), pause, now)).toBe(0);
    const plan = planAutoStop({ timer_started_at: iso(start) }, pause, now)!;
    expect(plan.reason).toBe('long-break');
    expect(plan.endISO).toBe(iso(start));
    expect(plan.sessionSec).toBe(0);
  });

  it('ignores a pause that began before the session started', () => {
    const stale = { pausedAt: start - 1, totalPausedMs: 0 };
    expect(sessionElapsedSec(iso(start), stale, now)).toBe(2 * 3600);
    // not treated as a long break either
    expect(planAutoStop({ timer_started_at: iso(start) }, stale, now)).toBeNull();
  });

  it('a stale pause does not shorten an over-cap session', () => {
    const stale = { pausedAt: start - 5 * H, totalPausedMs: 0 };
    const plan = planAutoStop({ timer_started_at: iso(start) }, stale, start + 9 * H)!;
    expect(plan.reason).toBe('forgotten');
    expect(plan.sessionSec).toBe(8 * 3600);
  });
});

describe('guardedTimerWrite', () => {
  function client(rows: Array<{ id: string }>, error: unknown = null) {
    const calls: Array<[string, ...unknown[]]> = [];
    const chain: Record<string, unknown> = {};
    chain.eq = (...a: unknown[]) => { calls.push(['eq', ...a]); return chain; };
    chain.is = (...a: unknown[]) => { calls.push(['is', ...a]); return chain; };
    chain.select = (...a: unknown[]) => { calls.push(['select', ...a]); return Promise.resolve({ data: rows, error }); };
    const from = vi.fn(() => ({ update: (p: unknown) => { calls.push(['update', p]); return chain; } }));
    return { from, calls } as { from: ReturnType<typeof vi.fn>; calls: typeof calls };
  }

  it('sends the conditional filters and reports applied on 1 row', async () => {
    const c = client([{ id: 't1' }]);
    const r = await guardedTimerWrite(c as never, 't1', 'S', { timer_started_at: null });
    expect(r).toBe('applied');
    expect(c.calls).toEqual([
      ['update', { timer_started_at: null }],
      ['eq', 'id', 't1'],
      ['eq', 'timer_started_at', 'S'],
      ['is', 'timer_ended_at', null],
      ['select', 'id'],
    ]);
  });

  it('reports stale on 0 rows and error on a failed write', async () => {
    expect(await guardedTimerWrite(client([]) as never, 't1', 'S', {})).toBe('stale');
    expect(await guardedTimerWrite(client([], { message: 'x' }) as never, 't1', 'S', {})).toBe('error');
  });
});

describe('useFocusTimer with a guard', () => {
  beforeEach(() => localStorage.clear());
  const todo = () => ({
    id: 't1', title: 'Write', progress: 0, tags: [],
    timer_started_at: iso(Date.now() - 600_000), timer_ended_at: null, timer_seconds: 0,
  });
  const today = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();

  function setup(result: 'applied' | 'stale' | 'error', isDemo = false) {
    const stopTimerGuarded = vi.fn(async () => result);
    const updateTodo = vi.fn(async () => true);
    const addMoment = vi.fn(async (_d: { id?: string }) => ({ id: 'm1' }));
    const hook = renderHook(() => useFocusTimer({ viewedDate: today, isDemo, userId: 'u1', updateTodo, stopTimerGuarded, addMoment }));
    return { hook, stopTimerGuarded, updateTodo, addMoment };
  }

  it('on 0 rows writes no moment, no parent patch and reports stale', async () => {
    const { hook, stopTimerGuarded, updateTodo, addMoment } = setup('stale');
    const t = { ...todo(), parent_due_id: 'p1' };
    let r!: Awaited<ReturnType<typeof hook.result.current.stop>>;
    await act(async () => { r = await hook.result.current.stop('save_continue', t, { workingSec: 600, progress: 40 }); });
    expect(stopTimerGuarded).toHaveBeenCalledWith('t1', t.timer_started_at, expect.any(Object));
    expect(addMoment).not.toHaveBeenCalled();
    expect(updateTodo).not.toHaveBeenCalled();
    expect(r.stale).toBe(true);
  });

  it('on a match writes the moment with the deterministic id', async () => {
    const { hook, addMoment } = setup('applied');
    const t = todo();
    await act(async () => { await hook.result.current.stop('save_continue', t, { workingSec: 600, progress: 40 }); });
    expect(addMoment).toHaveBeenCalledTimes(1);
    expect(addMoment.mock.calls[0][0].id).toBe(await focusSessionMomentId('t1', t.timer_started_at));
  });

  it('a failed guarded write skips the moment and reports unsaved', async () => {
    const { hook, addMoment } = setup('error');
    let r!: Awaited<ReturnType<typeof hook.result.current.stop>>;
    await act(async () => { r = await hook.result.current.stop('save_continue', todo(), { workingSec: 600, progress: 40 }); });
    expect(addMoment).not.toHaveBeenCalled();
    expect(r.saved).toBe(false);
  });

  it('demo: no deterministic id is sent (demo moments get local ids)', async () => {
    const { hook, addMoment } = setup('applied', true);
    await act(async () => { await hook.result.current.stop('save_continue', todo(), { workingSec: 600, progress: 40 }); });
    expect(addMoment.mock.calls[0][0].id).toBeUndefined();
  });
});

describe('focus-session moment id', () => {
  it('is stable and matches stableWriteUuid(focus-session, todoId, startISO)', async () => {
    const s = '2026-03-03T09:00:00.000Z';
    const a = await focusSessionMomentId('todo-1', s);
    expect(a).toBe(await focusSessionMomentId('todo-1', s));
    expect(a).toBe(await stableWriteUuid('focus-session', 'todo-1', s));
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('treats +00:00 and Z spellings of one instant as the same id, and differs by todo or start', async () => {
    const z = await focusSessionMomentId('todo-1', '2026-03-03T09:00:00.000Z');
    expect(await focusSessionMomentId('todo-1', '2026-03-03T09:00:00+00:00')).toBe(z);
    expect(await focusSessionMomentId('todo-2', '2026-03-03T09:00:00.000Z')).not.toBe(z);
    expect(await focusSessionMomentId('todo-1', '2026-03-03T09:00:01.000Z')).not.toBe(z);
  });

  it('23505 is a unique violation', () => {
    expect(isUniqueViolation({ code: '23505' })).toBe(true);
    expect(isUniqueViolation({ code: '42501' })).toBe(false);
  });
});
