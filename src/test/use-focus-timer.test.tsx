import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { trackTimerCompleted } = vi.hoisted(() => ({ trackTimerCompleted: vi.fn() }));
vi.mock('@/lib/coreLoop', () => ({ trackTimerCompleted }));

import { useFocusTimer } from '@/hooks/useFocusTimer';
import { getPauseState, setPauseState } from '@/lib/pauseStore';

const pad = (n: number) => String(n).padStart(2, '0');
const d = new Date();
const TODAY = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const todo = (over: Record<string, unknown> = {}) => ({
  id: 't1',
  title: 'Write report',
  progress: 0,
  timer_started_at: new Date(Date.now() - 600_000).toISOString(),
  timer_ended_at: null,
  timer_seconds: 0,
  ...over,
});

function setup(opts: { isDemo?: boolean; addMoment?: ReturnType<typeof vi.fn>; updateTodo?: ReturnType<typeof vi.fn> } = {}) {
  const calls: string[] = [];
  const updateTodo = opts.updateTodo ?? vi.fn(async () => true);
  const addMoment = opts.addMoment ?? vi.fn(async () => ({ id: 'm1' }));
  const onSaveFailed = vi.fn();
  const hook = renderHook(() =>
    useFocusTimer({ viewedDate: TODAY, isDemo: !!opts.isDemo, userId: 'u1', updateTodo, addMoment, onSaveFailed }),
  );
  return { hook, updateTodo, addMoment, onSaveFailed, calls };
}

beforeEach(() => {
  localStorage.clear();
  trackTimerCompleted.mockClear();
  setPauseState('t1', { pausedAt: null, totalPausedMs: 0 });
});

describe('useFocusTimer.stop', () => {
  it('complete at 100% patches the todo only', async () => {
    const { hook, updateTodo, addMoment } = setup();
    let r!: Awaited<ReturnType<typeof hook.result.current.stop>>;
    await act(async () => { r = await hook.result.current.stop('complete', todo(), { workingSec: 600, progress: 100 }); });
    expect(addMoment).not.toHaveBeenCalled();
    expect(updateTodo).toHaveBeenCalledTimes(1);
    expect(updateTodo.mock.calls[0][1]).toMatchObject({ is_completed: true });
    expect(trackTimerCompleted).toHaveBeenCalledTimes(1);
    expect(trackTimerCompleted).toHaveBeenCalledWith('u1', 'complete', 600);
    expect(r.saved).toBe(true);
  });

  it('complete at 60% writes the moment before the todo and detaches', async () => {
    const order: string[] = [];
    const addMoment = vi.fn(async () => { order.push('moment'); return { id: 'm9' }; });
    const updateTodo = vi.fn(async () => { order.push('todo'); return true; });
    const { hook } = setup({ addMoment, updateTodo });
    let r!: Awaited<ReturnType<typeof hook.result.current.stop>>;
    await act(async () => { r = await hook.result.current.stop('complete', todo(), { workingSec: 600, progress: 60 }); });
    expect(order).toEqual(['moment', 'todo']);
    expect(r.detached).toBe(true);
    expect(r.momentId).toBe('m9');
    expect(r.completed).toBe(false);
  });

  it('save_continue writes moment and todo and tracks save_continue', async () => {
    const { hook, updateTodo, addMoment } = setup();
    await act(async () => { await hook.result.current.stop('save_continue', todo(), { workingSec: 300, progress: 40 }); });
    expect(addMoment).toHaveBeenCalledTimes(1);
    expect(updateTodo).toHaveBeenCalledTimes(1);
    expect(updateTodo.mock.calls[0][1]).toMatchObject({ progress: 40, is_completed: false, timer_started_at: null });
    expect(trackTimerCompleted).toHaveBeenCalledWith('u1', 'save_continue', 300);
  });

  it('a due child also patches its parent', async () => {
    const { hook, updateTodo } = setup();
    await act(async () => { await hook.result.current.stop('complete', todo({ parent_due_id: 'p1' }), { workingSec: 600, progress: 100 }); });
    expect(updateTodo).toHaveBeenCalledTimes(2);
    expect(updateTodo.mock.calls[1]).toEqual(['p1', { progress: 100, is_completed: true }]);
  });

  it('cancel clears the span without moment or analytics', async () => {
    const { hook, updateTodo, addMoment } = setup();
    await act(async () => { await hook.result.current.stop('cancel', todo(), { workingSec: 0 }); });
    expect(updateTodo).toHaveBeenCalledWith('t1', { timer_started_at: null, timer_ended_at: null });
    expect(addMoment).not.toHaveBeenCalled();
    expect(trackTimerCompleted).not.toHaveBeenCalled();
  });

  it('reports failure when the moment is not created', async () => {
    const { hook, onSaveFailed } = setup({ addMoment: vi.fn(async () => null) });
    let r!: Awaited<ReturnType<typeof hook.result.current.stop>>;
    await act(async () => { r = await hook.result.current.stop('save_continue', todo(), { workingSec: 300, progress: 40 }); });
    expect(r.saved).toBe(false);
    expect(onSaveFailed).toHaveBeenCalledTimes(1);
  });

  it('reports failure when the todo write does not reach the database', async () => {
    const { hook, onSaveFailed } = setup({ updateTodo: vi.fn(async () => false) });
    let r!: Awaited<ReturnType<typeof hook.result.current.stop>>;
    await act(async () => { r = await hook.result.current.stop('complete', todo(), { workingSec: 600, progress: 100 }); });
    expect(r.saved).toBe(false);
    expect(onSaveFailed).toHaveBeenCalledTimes(1);
  });

  it('demo never tracks analytics', async () => {
    const { hook } = setup({ isDemo: true });
    await act(async () => { await hook.result.current.stop('complete', todo(), { workingSec: 600, progress: 100 }); });
    expect(trackTimerCompleted).not.toHaveBeenCalled();
  });

  it('stop clears the pause-store entry', async () => {
    setPauseState('t1', { pausedAt: null, totalPausedMs: 5000 });
    const { hook } = setup();
    await act(async () => { await hook.result.current.stop('complete', todo(), { workingSec: 600, progress: 100 }); });
    expect(getPauseState('t1')).toBeUndefined();
  });
});

describe('useFocusTimer.togglePause', () => {
  it('pauses then resumes, banking the paused time', () => {
    const { hook } = setup();
    act(() => hook.result.current.togglePause('t1', 1_000));
    expect(getPauseState('t1')).toEqual({ pausedAt: 1_000, totalPausedMs: 0 });
    act(() => hook.result.current.togglePause('t1', 4_500));
    expect(getPauseState('t1')).toEqual({ pausedAt: null, totalPausedMs: 3_500 });
  });
});
