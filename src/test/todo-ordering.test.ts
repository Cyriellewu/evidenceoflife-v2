import { describe, expect, it } from 'vitest';
import type { Todo } from '@/hooks/useTodos';
import {
  buildTodoOrderUpdates,
  compareTodoImportance,
  compareTodoListOrder,
  manualOrderKey,
  markManualOrderSection,
  MANUAL_ORDER_STORAGE_KEY,
  readManualOrderSections,
  todoImportance,
} from '@/lib/todoOrdering';

function makeTodo(overrides: Partial<Todo>): Todo {
  return {
    id: 'todo',
    title: 'Task',
    date: '2026-10-04',
    time_segment: 'anytime',
    progress: 0,
    is_completed: false,
    due_date: null,
    sort_order: 0,
    created_at: '2026-10-04T12:00:00.000Z',
    timer_started_at: null,
    timer_ended_at: null,
    timer_seconds: 0,
    tags: [],
    plan_started_at: null,
    plan_ended_at: null,
    is_recurring: false,
    photos: [],
    location_name: null,
    location_lat: null,
    location_lng: null,
    location_category: null,
    ...overrides,
  };
}

describe('todo list ordering', () => {
  it('uses sort_order instead of creation time for rendered position', () => {
    const olderFirst = makeTodo({ id: 'older', sort_order: 0, created_at: '2026-10-01T12:00:00.000Z' });
    const newerSecond = makeTodo({ id: 'newer', sort_order: 1, created_at: '2026-10-04T12:00:00.000Z' });

    expect([newerSecond, olderFirst].sort(compareTodoListOrder).map(todo => todo.id)).toEqual(['older', 'newer']);
  });

  it('reorders a carried task without changing its original date', () => {
    const first = makeTodo({ id: 'first', sort_order: 0 });
    const second = makeTodo({ id: 'second', sort_order: 1 });
    const carried = makeTodo({ id: 'carried', date: '2026-10-02', sort_order: 2 });

    const updates = buildTodoOrderUpdates([first, second, carried], 'carried', 0, 'anytime');

    expect(updates).toEqual([
      { id: 'carried', updates: { sort_order: 0 } },
      { id: 'first', updates: { sort_order: 1 } },
      { id: 'second', updates: { sort_order: 2 } },
    ]);
    expect(updates.every(update => !('date' in update.updates))).toBe(true);
  });

  it('moves a carried task between groups using only segment and order fields', () => {
    const morning = makeTodo({ id: 'morning', time_segment: 'morning', sort_order: 0 });
    const carried = makeTodo({ id: 'carried', date: '2026-10-02', time_segment: 'evening', sort_order: 4 });

    expect(buildTodoOrderUpdates([morning, carried], 'carried', 0, 'morning')).toEqual([
      { id: 'carried', updates: { sort_order: 0, time_segment: 'morning' } },
      { id: 'morning', updates: { sort_order: 1 } },
    ]);
  });

  it('supports flat-list reordering without changing task segments', () => {
    const morning = makeTodo({ id: 'morning', time_segment: 'morning', sort_order: 0 });
    const evening = makeTodo({ id: 'evening', time_segment: 'evening', sort_order: 1 });

    expect(buildTodoOrderUpdates([morning, evening], 'evening', 0)).toEqual([
      { id: 'evening', updates: { sort_order: 0 } },
      { id: 'morning', updates: { sort_order: 1 } },
    ]);
  });
});

describe('importance inside a section (owner, 2027-01-02)', () => {
  it('ranks deep or work first, shallow last, everything else between', () => {
    expect(todoImportance('deep')).toBe(0);
    expect(todoImportance('shallow', 'work')).toBe(0);
    expect(todoImportance('admin', 'work')).toBe(0);
    expect(todoImportance('admin')).toBe(1);
    expect(todoImportance('errand', 'shopping')).toBe(1);
    expect(todoImportance('recovery', 'health')).toBe(1);
    expect(todoImportance('shallow')).toBe(2);
    expect(todoImportance('shallow', null)).toBe(2);
  });

  it('sorts by importance, stable on the saved order inside each group', () => {
    const rank: Record<string, number> = { a: 2, b: 0, c: 1, d: 0, e: 2, f: 1 };
    const todos = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => makeTodo({ id, sort_order: i }));
    const sorted = [...todos].reverse().sort(compareTodoImportance(t => rank[t.id]));
    expect(sorted.map(t => t.id)).toEqual(['b', 'd', 'c', 'f', 'a', 'e']);
  });

  it('falls back to the saved order when every task has the same importance', () => {
    const todos = [makeTodo({ id: 'x', sort_order: 2 }), makeTodo({ id: 'y', sort_order: 0 }), makeTodo({ id: 'z', sort_order: 1 })];
    expect([...todos].sort(compareTodoImportance(() => 1)).map(t => t.id)).toEqual(['y', 'z', 'x']);
  });

  it('a drop indexes the order the list is drawn in, not the saved order', () => {
    // Drawn: deep (sort 2), then shallow (sort 0), then shallow (sort 1).
    const rank: Record<string, number> = { s0: 2, s1: 2, deep: 0, moved: 1 };
    const visible = [
      makeTodo({ id: 's0', sort_order: 0 }),
      makeTodo({ id: 's1', sort_order: 1 }),
      makeTodo({ id: 'deep', sort_order: 2 }),
      makeTodo({ id: 'moved', sort_order: 3 }),
    ];
    const updates = buildTodoOrderUpdates(visible, 'moved', 1, undefined, compareTodoImportance(t => rank[t.id]));
    const order = new Map(visible.map(t => [t.id, t.sort_order]));
    for (const u of updates) order.set(u.id, u.updates.sort_order);
    // Dropped just under "deep": the saved order now reads as what the user saw.
    expect([...order.entries()].sort((a, b) => a[1] - b[1]).map(([id]) => id)).toEqual(['deep', 'moved', 's0', 's1']);
    expect(updates.every(u => Object.keys(u.updates).every(k => k === 'sort_order'))).toBe(true);
  });

  it('remembers which sections the user ordered by hand, per day', () => {
    localStorage.removeItem(MANUAL_ORDER_STORAGE_KEY);
    expect(readManualOrderSections().size).toBe(0);
    markManualOrderSection(manualOrderKey('2027-01-02', 'morning'));
    const sections = readManualOrderSections();
    expect(sections.has('2027-01-02:morning')).toBe(true);
    expect(sections.has('2027-01-02:evening')).toBe(false);
    expect(sections.has('2027-01-03:morning')).toBe(false);
  });
});
