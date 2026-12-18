import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const { fromSpy, auth } = vi.hoisted(() => ({
  fromSpy: vi.fn(),
  auth: { user: { id: 'demo-user' }, isDemo: true, authReady: true },
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: fromSpy, auth: {}, storage: {} },
}));
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => auth,
}));

import { useTodos } from '@/hooks/useTodos';
import { addMealToDay, nextMealSlot } from '@/lib/foodWheel';
import { pickRecapSticker } from '@/lib/recapSticker';

const DATE = '2026-01-15';

describe('a food wheel meal in the demo store', () => {
  it('lands in the todo list through addTodo, wears the meal tag, and survives a refetch', async () => {
    const { result } = renderHook(() => useTodos(DATE));
    await waitFor(() => expect(result.current.todos.length).toBeGreaterThan(0));
    const seeded = result.current.todos.length;
    const day = new Date(2026, 0, 15, 9, 0);

    let ok = false;
    await act(async () => {
      ok = await addMealToDay({ addTodo: result.current.addTodo, updateTodo: result.current.updateTodo }, '乌冬面', day, nextMealSlot(day));
    });
    expect(ok).toBe(true);
    const meals = result.current.todos.filter((t) => t.title === '乌冬面');
    expect(meals).toHaveLength(1);
    expect(result.current.todos).toHaveLength(seeded + 1);
    expect(meals[0].tags).toEqual(['meal']);
    expect(meals[0].plan_started_at).toBeTruthy();
    expect(pickRecapSticker({ title: meals[0].title, tags: meals[0].tags })).toBe('meal');

    await act(async () => { await result.current.refetch(); });
    expect(result.current.todos.filter((t) => t.title === '乌冬面')).toHaveLength(1);
    expect(fromSpy).not.toHaveBeenCalled();
  });
});
