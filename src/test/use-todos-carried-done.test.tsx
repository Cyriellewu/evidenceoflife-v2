import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { format, subDays } from 'date-fns';

const { mock, authValue } = vi.hoisted(() => ({
  mock: {} as { current: ReturnType<typeof import('./helpers/supabaseMock').createSupabaseMock> },
  authValue: { user: { id: 'user-1' } as { id: string } | null, isDemo: false, authReady: true },
}));
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  mock.current = createSupabaseMock();
  return { supabase: mock.current.supabase };
});
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));
vi.mock('@/lib/analytics', () => ({ trackEvent: vi.fn(), hasTrackedFirstAction: () => true, markFirstActionTracked: vi.fn() }));
vi.mock('@/lib/coreLoop', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/coreLoop')>()),
  trackPlanScheduled: vi.fn(),
}));

import { useTodos, type Todo } from '@/hooks/useTodos';

// Carried tasks are only surfaced when the viewed day is today.
const TODAY = format(new Date(), 'yyyy-MM-dd');
const YESTERDAY = format(subDays(new Date(), 1), 'yyyy-MM-dd');
const row = (over: Partial<Todo> = {}): Todo => ({
  id: 't-today', title: 'Today task', date: TODAY, time_segment: 'anytime', progress: 0, is_completed: false,
  due_date: null, sort_order: 0, created_at: `${TODAY}T08:00:00.000Z`, timer_started_at: null, timer_ended_at: null,
  timer_seconds: 0, tags: [], plan_started_at: null, plan_ended_at: null, ...over,
});
const carried = row({ id: 'carry-1', title: 'Synthetic carried errand', date: YESTERDAY, created_at: `${YESTERDAY}T08:00:00.000Z` });

beforeEach(() => {
  mock.current.reset();
  mock.current.setResolver(call => {
    if (call.ops.some(o => o.method === 'update' || o.method === 'delete' || o.method === 'insert')) return { data: null, error: null };
    if (call.ops.some(o => o.method === 'eq' && o.args[0] === 'date' && o.args[1] === TODAY)) return { data: [row()], error: null };
    // The earlier-days window query (gte/lte on date, open only).
    if (call.ops.some(o => o.method === 'lte' && o.args[0] === 'date')) return { data: [carried], error: null };
    return { data: [], error: null };
  });
});

describe('completing a task carried over from an earlier day', () => {
  it('moves it onto today so it shows in today\'s Done instead of vanishing', async () => {
    const { result } = renderHook(() => useTodos(TODAY, { sideEffects: false }));
    await waitFor(() => expect(result.current.pastDayOpenTodos.map(t => t.id)).toContain('carry-1'));

    mock.current.reset();
    await act(async () => { await result.current.toggleComplete('carry-1'); });

    const done = result.current.todos.find(t => t.id === 'carry-1');
    expect(done).toMatchObject({ is_completed: true, date: TODAY, progress: 100 });
    expect(result.current.pastDayOpenTodos.some(t => t.id === 'carry-1')).toBe(false);
    const update = mock.current.callsWith('todos', 'update')[0];
    expect(mock.current.argsOf(update, 'update')![0]).toMatchObject({ is_completed: true, progress: 100, date: TODAY });
  });

  it('un-ticking it afterwards keeps it on today as an open task', async () => {
    const { result } = renderHook(() => useTodos(TODAY, { sideEffects: false }));
    await waitFor(() => expect(result.current.pastDayOpenTodos.map(t => t.id)).toContain('carry-1'));
    await act(async () => { await result.current.toggleComplete('carry-1'); });
    await act(async () => { await result.current.toggleComplete('carry-1'); });
    expect(result.current.todos.find(t => t.id === 'carry-1')).toMatchObject({ is_completed: false, date: TODAY });
  });

  it('a task from today completes in place without a date write', async () => {
    const { result } = renderHook(() => useTodos(TODAY, { sideEffects: false }));
    await waitFor(() => expect(result.current.todos).toHaveLength(1));
    mock.current.reset();
    await act(async () => { await result.current.toggleComplete('t-today'); });
    const payload = mock.current.argsOf(mock.current.callsWith('todos', 'update')[0], 'update')![0] as Record<string, unknown>;
    expect(payload).not.toHaveProperty('date');
  });
});
