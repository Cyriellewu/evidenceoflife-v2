import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mock, authValue, trackSpy } = vi.hoisted(() => ({
  mock: {} as { current: ReturnType<typeof import('./helpers/supabaseMock').createSupabaseMock> },
  authValue: { user: { id: 'user-1' } as { id: string } | null, isDemo: false, authReady: true },
  trackSpy: vi.fn(),
}));
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  mock.current = createSupabaseMock();
  return { supabase: mock.current.supabase };
});
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));
vi.mock('@/lib/analytics', () => ({
  trackEvent: trackSpy,
  hasTrackedFirstAction: () => true,
  markFirstActionTracked: vi.fn(),
}));
vi.mock('@/lib/coreLoop', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/coreLoop')>()),
  trackPlanScheduled: vi.fn(),
}));

import { useTodos, type Todo } from '@/hooks/useTodos';

const DATE = '2026-06-10';
const todoRow = (over: Partial<Todo> = {}): Todo => ({
  id: 't1', title: 'Write report', date: DATE, time_segment: 'morning', progress: 0, is_completed: false,
  due_date: null, sort_order: 0, created_at: `${DATE}T08:00:00.000Z`, timer_started_at: null, timer_ended_at: null,
  timer_seconds: 0, tags: [], plan_started_at: null, plan_ended_at: null, ...over,
});

beforeEach(() => {
  mock.current.reset();
  trackSpy.mockClear();
  authValue.user = { id: 'user-1' };
  authValue.isDemo = false;
  mock.current.setResolver(call => {
    const insert = call.ops.find(o => o.method === 'insert');
    if (insert) return { data: { ...todoRow(), ...(insert.args[0] as object), id: 'server-id' }, error: null };
    if (call.ops.some(o => o.method === 'update' || o.method === 'delete')) return { data: null, error: null };
    // Only the viewed day's list has rows; steps/past-day queries are empty.
    if (call.ops.some(o => o.method === 'eq' && o.args[0] === 'date' && o.args[1] === DATE)) return { data: [todoRow()], error: null };
    return { data: [], error: null };
  });
});

async function loaded() {
  const hook = renderHook(() => useTodos(DATE, { sideEffects: false }));
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  await waitFor(() => expect(hook.result.current.todos).toHaveLength(1));
  return hook;
}

describe('useTodos.addTodo', () => {
  it('writes plan times, segment and user_id, swaps the optimistic row for the saved one and tracks plan time', async () => {
    const { result } = await loaded();
    mock.current.reset();
    const plan = { plan_started_at: `${DATE}T09:00:00.000Z`, plan_ended_at: `${DATE}T10:00:00.000Z` };
    let saved: Todo | null = null;
    await act(async () => { saved = await result.current.addTodo('Plan the sprint', 'morning', undefined, plan); });

    const insert = mock.current.callsWith('todos', 'insert')[0];
    expect(mock.current.argsOf(insert, 'insert')![0]).toMatchObject({
      user_id: 'user-1', title: 'Plan the sprint', date: DATE, time_segment: 'morning', due_date: null,
      sort_order: 1, ...plan,
    });
    expect(saved).toMatchObject({ id: 'server-id', ...plan });
    // Optimistic temp row is replaced, not duplicated.
    const ids = result.current.todos.map(t => t.id);
    expect(ids).toHaveLength(2);
    expect(ids).toContain('server-id');
    expect(trackSpy).toHaveBeenCalledWith('todo_created', { has_plan_time: true, is_recurring: false });
  });

  it('omits plan columns when no plan times are given', async () => {
    const { result } = await loaded();
    mock.current.reset();
    await act(async () => { await result.current.addTodo('Plain task'); });
    const payload = mock.current.argsOf(mock.current.callsWith('todos', 'insert')[0], 'insert')![0] as Record<string, unknown>;
    expect(payload.time_segment).toBe('anytime');
    expect(payload).not.toHaveProperty('plan_started_at');
    expect(payload).not.toHaveProperty('plan_ended_at');
    expect(trackSpy).toHaveBeenCalledWith('todo_created', { has_plan_time: false, is_recurring: false });
  });

  it('rolls the optimistic row back and returns null when the insert fails', async () => {
    const { result } = await loaded();
    mock.current.setResolver(call => (call.ops.some(o => o.method === 'insert') ? { data: null, error: { message: 'boom' } } : undefined));
    let saved: Todo | null = {} as Todo;
    await act(async () => { saved = await result.current.addTodo('Will fail'); });
    expect(saved).toBeNull();
    expect(result.current.todos.map(t => t.title)).toEqual(['Write report']);
  });

  it('ignores a duplicate submit while the first add is in flight', async () => {
    const { result } = await loaded();
    mock.current.reset();
    await act(async () => {
      await Promise.all([result.current.addTodo('Same title', 'anytime'), result.current.addTodo('Same title', 'anytime')]);
    });
    expect(mock.current.callsWith('todos', 'insert')).toHaveLength(1);
  });
});

describe('useTodos.toggleComplete', () => {
  it('marks done with progress 100 via a write scoped to the row id, then reopens keeping progress', async () => {
    const { result } = await loaded();
    mock.current.reset();
    await act(async () => { await result.current.toggleComplete('t1'); });
    const first = mock.current.callsWith('todos', 'update')[0];
    expect(mock.current.argsOf(first, 'update')![0]).toEqual({ is_completed: true, progress: 100 });
    expect(mock.current.argsOf(first, 'eq')).toEqual(['id', 't1']);
    expect(result.current.todos[0]).toMatchObject({ is_completed: true, progress: 100 });

    await act(async () => { await result.current.toggleComplete('t1'); });
    const second = mock.current.callsWith('todos', 'update')[1];
    expect(mock.current.argsOf(second, 'update')![0]).toEqual({ is_completed: false, progress: 100 });
    expect(result.current.todos[0].is_completed).toBe(false);
  });

  it('is a no-op for an unknown id', async () => {
    const { result } = await loaded();
    mock.current.reset();
    await act(async () => { await result.current.toggleComplete('nope'); });
    expect(mock.current.calls).toHaveLength(0);
  });
});

describe('useTodos.deleteTodo + restoreTodo (undo)', () => {
  it('deletes the row and its step children, then restoreTodo re-inserts the same id and fields in order', async () => {
    const { result } = await loaded();
    const snapshot = result.current.todos[0];
    mock.current.reset();
    await act(async () => { await result.current.deleteTodo('t1'); });
    const deletes = mock.current.callsWith('todos', 'delete');
    expect(deletes.map(c => mock.current.argsOf(c, 'eq'))).toEqual([['parent_due_id', 't1'], ['id', 't1']]);
    expect(result.current.todos).toHaveLength(0);

    mock.current.reset();
    await act(async () => { await result.current.restoreTodo(snapshot); });
    const insert = mock.current.callsWith('todos', 'insert')[0];
    expect(mock.current.argsOf(insert, 'insert')![0]).toMatchObject({
      id: 't1', user_id: 'user-1', title: 'Write report', date: DATE, time_segment: 'morning',
      sort_order: 0, created_at: snapshot.created_at, plan_started_at: null,
    });
    expect(result.current.todos.map(t => t.id)).toEqual(['t1']);
  });

  it('restoreTodo does not duplicate a todo that is already present', async () => {
    const { result } = await loaded();
    await act(async () => { await result.current.restoreTodo(result.current.todos[0]); });
    expect(result.current.todos).toHaveLength(1);
  });

  it('restoreTodo rolls the optimistic row back when the database insert fails', async () => {
    const { result } = await loaded();
    const snapshot = result.current.todos[0];
    await act(async () => { await result.current.deleteTodo('t1'); });
    mock.current.setResolver(call => (call.ops.some(o => o.method === 'insert') ? { data: null, error: { message: 'boom' } } : undefined));
    await act(async () => { await result.current.restoreTodo(snapshot); });
    expect(result.current.todos).toHaveLength(0);
  });

  it('a failed delete keeps the todo in the list', async () => {
    const { result } = await loaded();
    mock.current.setResolver(call => (call.ops.some(o => o.method === 'delete') ? { data: null, error: { message: 'boom' } } : undefined));
    await act(async () => { await result.current.deleteTodo('t1'); });
    expect(result.current.todos).toHaveLength(1);
  });
});

describe('useTodos demo delete', () => {
  it('a deleted sample task stays deleted after a refetch, and Undo (restore) brings it back', async () => {
    authValue.isDemo = true;
    authValue.user = { id: 'demo-user' };
    const { result } = renderHook(() => useTodos(DATE, { sideEffects: false }));
    await waitFor(() => expect(result.current.todos.length).toBeGreaterThan(0));
    const victim = result.current.todos[0];
    await act(async () => { await result.current.deleteTodo(victim.id); });
    // PlanView refetches after every delete (onTodosChanged); the demo used to re-seed the task.
    await act(async () => { await result.current.refetch(); });
    expect(result.current.todos.some(t => t.id === victim.id)).toBe(false);
    await act(async () => { await result.current.restoreTodo(victim); });
    await act(async () => { await result.current.refetch(); });
    expect(result.current.todos.filter(t => t.id === victim.id)).toHaveLength(1);
    // Demo mode stays local.
    expect(mock.current.callsWith('todos', 'delete')).toHaveLength(0);
  });
});
