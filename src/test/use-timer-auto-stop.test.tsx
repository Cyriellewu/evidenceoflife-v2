import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  const state = { fresh: null as unknown, matched: [{ id: 't1' }] as unknown[] };
  const update = vi.fn();
  const from = vi.fn(() => ({
    select: (cols: string) => {
      if (cols === 'id') return Promise.resolve({ data: state.matched, error: null });
      return { eq: () => ({ maybeSingle: () => Promise.resolve({ data: state.fresh, error: null }) }) };
    },
    update: (patch: unknown) => {
      update(patch);
      const chain: Record<string, unknown> = {};
      chain.eq = () => chain;
      chain.is = () => chain;
      chain.select = (cols: string) => Promise.resolve({ data: state.matched, error: null, cols });
      return chain;
    },
  }));
  return { state, update, from, trackTimerCompleted: vi.fn(), toast: vi.fn() };
});
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: h.from } }));
vi.mock('@/lib/coreLoop', () => ({ trackTimerCompleted: h.trackTimerCompleted }));
vi.mock('sonner', () => ({ toast: h.toast }));

import { useTimerAutoStop } from '@/hooks/useTimerAutoStop';
import type { Todo } from '@/hooks/useTodos';
import { getAutoStopNotice } from '@/lib/autoStopNotice';

const startedAt = new Date(Date.now() - 9 * 3600_000).toISOString();
const todo = { id: 't1', title: 'Forgotten', timer_started_at: startedAt, timer_ended_at: null, timer_seconds: 0, tags: [] } as unknown as Todo;

function setup(isDemo: boolean) {
  const updateTodo = vi.fn(async (_id: string, _patch: Partial<Todo>) => true);
  const addMoment = vi.fn(async (_d: Record<string, unknown> & { photos: string[] }) => ({ id: 'm1' }));
  renderHook(() => useTimerAutoStop({ todos: [todo], isDemo, userId: 'u1', lang: 'en', updateTodo, addMoment }));
  return { updateTodo, addMoment };
}

beforeEach(() => {
  localStorage.clear();
  h.update.mockClear();
  h.from.mockClear();
  h.trackTimerCompleted.mockClear();
  h.toast.mockClear();
  h.state.matched = [{ id: 't1' }];
  h.state.fresh = { id: 't1', timer_started_at: startedAt, timer_ended_at: null, timer_seconds: 0 };
});

describe('useTimerAutoStop', () => {
  it('stops and logs a timer left running past 8h (non-demo)', async () => {
    const { updateTodo, addMoment } = setup(false);
    await waitFor(() => expect(updateTodo).toHaveBeenCalledTimes(1));
    expect(h.update).toHaveBeenCalledTimes(1);
    expect(h.update.mock.calls[0][0]).toMatchObject({ timer_started_at: null });
    expect(addMoment).toHaveBeenCalledTimes(1);
    expect(addMoment.mock.calls[0][0]).toMatchObject({ tags: expect.arrayContaining(['focus-session', 'todo-session:t1']) });
    expect(updateTodo.mock.calls[0][1]).toMatchObject({ timer_started_at: null });
    expect(h.trackTimerCompleted).toHaveBeenCalledTimes(1);
    expect(h.toast).toHaveBeenCalledTimes(1);
    // The task row can say it was auto-stopped and show the 8h it logged.
    const end = (h.update.mock.calls[0][0] as { timer_ended_at: string }).timer_ended_at;
    expect(getAutoStopNotice({ id: 't1', timer_started_at: null, timer_ended_at: end, is_completed: false }))
      .toEqual({ endISO: end, sessionSec: 8 * 3600 });
  });

  it('does nothing in demo', async () => {
    const { updateTodo, addMoment } = setup(true);
    await new Promise(r => setTimeout(r, 20));
    expect(h.from).not.toHaveBeenCalled();
    expect(addMoment).not.toHaveBeenCalled();
    expect(updateTodo).not.toHaveBeenCalled();
  });

  it('skips when the fresh row has a different timer_started_at', async () => {
    h.state.fresh = { id: 't1', timer_started_at: new Date().toISOString(), timer_ended_at: null, timer_seconds: 0 };
    const { updateTodo, addMoment } = setup(false);
    await waitFor(() => expect(h.from).toHaveBeenCalled());
    await new Promise(r => setTimeout(r, 20));
    expect(h.update).not.toHaveBeenCalled();
    expect(addMoment).not.toHaveBeenCalled();
    expect(updateTodo).not.toHaveBeenCalled();
  });
});
