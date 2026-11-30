import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const { fromSpy } = vi.hoisted(() => ({ fromSpy: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: fromSpy, auth: {}, storage: {} },
}));
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: null, isDemo: true, authReady: true }),
}));

import { useTodos } from '@/hooks/useTodos';

const DATE = '2026-01-15';
const DEMO_PARENT = `demo-todo-2-${DATE}`;

describe('useTodos in demo (single instance owned by Index)', () => {
  it('exposes demo steps through stepsByParent without touching supabase', async () => {
    const { result } = renderHook(() => useTodos(DATE));
    await waitFor(() => expect(result.current.todos.length).toBeGreaterThan(0));
    expect(result.current.stepsByParent[DEMO_PARENT]?.length).toBeGreaterThan(0);
    expect(fromSpy).not.toHaveBeenCalled();
  });

  it('delete then undo restores the todo in the same list, no supabase', async () => {
    const { result } = renderHook(() => useTodos(DATE));
    await waitFor(() => expect(result.current.todos.length).toBeGreaterThan(0));
    const target = result.current.todos[0];
    const before = result.current.todos.length;

    await act(async () => { await result.current.deleteTodo(target.id); });
    expect(result.current.todos.find(t => t.id === target.id)).toBeUndefined();
    expect(result.current.todos).toHaveLength(before - 1);

    await act(async () => { await result.current.restoreTodo(target); });
    expect(result.current.todos.find(t => t.id === target.id)).toBeDefined();
    expect(result.current.todos).toHaveLength(before);
    expect(fromSpy).not.toHaveBeenCalled();
  });

  it('step mutators update the same instance state in demo', async () => {
    const { result } = renderHook(() => useTodos(DATE));
    await waitFor(() => expect(result.current.stepsByParent[DEMO_PARENT]).toBeDefined());
    const step = result.current.stepsByParent[DEMO_PARENT][0];
    await act(async () => { await result.current.toggleStep(step.id, !step.is_completed); });
    expect(result.current.stepsByParent[DEMO_PARENT][0].is_completed).toBe(!step.is_completed);
    expect(fromSpy).not.toHaveBeenCalled();
  });
});
