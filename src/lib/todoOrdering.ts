import type { Todo } from '@/hooks/useTodos';
import type { WorkType } from '@/lib/workType';

export interface TodoOrderUpdate {
  id: string;
  updates: Pick<Todo, 'sort_order'> & Partial<Pick<Todo, 'time_segment'>>;
}

export function compareTodoListOrder(a: Todo, b: Todo): number {
  const orderDiff = (a.sort_order ?? 0) - (b.sort_order ?? 0);
  if (orderDiff !== 0) return orderDiff;

  const createdDiff = new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  if (Number.isFinite(createdDiff) && createdDiff !== 0) return createdDiff;
  return a.id.localeCompare(b.id);
}

/**
 * Build the smallest set of safe ordering patches for a list drop.
 *
 * The input may contain both today's rows and carried rows from earlier days.
 * Only `sort_order` and, for a grouped cross-section drop, `time_segment` are
 * ever returned: dates, timers, progress, and completion state stay untouched.
 */
export function buildTodoOrderUpdates(
  visibleTodos: Todo[],
  draggedTodoId: string,
  dropIndex: number,
  targetSegment?: Todo['time_segment'],
  /** The order the list is drawn in, so `dropIndex` lands where it was dropped. */
  compare: (a: Todo, b: Todo) => number = compareTodoListOrder,
): TodoOrderUpdate[] {
  const activeTodos = visibleTodos.filter(todo => !todo.is_completed);
  const draggedTodo = activeTodos.find(todo => todo.id === draggedTodoId);
  if (!draggedTodo) return [];

  const scopedTodos = activeTodos
    .filter(todo => targetSegment === undefined || todo.time_segment === targetSegment)
    .filter(todo => todo.id !== draggedTodoId)
    .sort(compare);

  const insertAt = Math.max(0, Math.min(dropIndex, scopedTodos.length));
  scopedTodos.splice(insertAt, 0, draggedTodo);

  return scopedTodos.flatMap((todo, index) => {
    const segmentChanged = targetSegment !== undefined && todo.id === draggedTodoId && todo.time_segment !== targetSegment;
    if (!segmentChanged && todo.sort_order === index) return [];

    return [{
      id: todo.id,
      updates: {
        sort_order: index,
        ...(segmentChanged ? { time_segment: targetSegment } : {}),
      },
    }];
  });
}

// ── Importance inside a section (owner, 2027-01-02) ────────────────────────
// "Important, work or deep tasks first; shallow ones later." Display only: the
// order is never written back on its own. There is no priority column, so the
// signal is the task's work type (chosen, else inferred) and its Work category.

/** 0 = deep or work, 1 = the rest (admin, errand, recovery), 2 = shallow. */
export type TodoImportance = 0 | 1 | 2;

export function todoImportance(workType: WorkType, category?: string | null): TodoImportance {
  if (workType === 'deep' || category === 'work') return 0;
  if (workType === 'shallow') return 2;
  return 1;
}

/** Importance first, then the saved order (stable within each group). */
export function compareTodoImportance(rankOf: (todo: Todo) => number) {
  return (a: Todo, b: Todo): number => (rankOf(a) - rankOf(b)) || compareTodoListOrder(a, b);
}

// A section the user has dragged into keeps their order (sort_order) on this
// device; importance no longer reorders it. Keyed by the day and the section.
export const MANUAL_ORDER_STORAGE_KEY = 'eol-plan-manual-order-v1';
const MANUAL_ORDER_KEEP = 120;

export function manualOrderKey(date: string, section: string) {
  return `${date}:${section}`;
}

export function readManualOrderSections(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const parsed = JSON.parse(window.localStorage.getItem(MANUAL_ORDER_STORAGE_KEY) || '[]');
    return new Set(Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === 'string') : []);
  } catch {
    return new Set();
  }
}

export function markManualOrderSection(key: string): Set<string> {
  const next = readManualOrderSections();
  next.delete(key);
  next.add(key);
  const kept = Array.from(next).slice(-MANUAL_ORDER_KEEP);
  try {
    window.localStorage.setItem(MANUAL_ORDER_STORAGE_KEY, JSON.stringify(kept));
  } catch { /* storage unavailable: the order still holds until reload */ }
  return new Set(kept);
}
