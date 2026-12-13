import { describe, expect, it } from 'vitest';
import { buildPlanBlocks } from '@/components/views/planTimeline/buildPlanBlocks';
import type { Todo } from '@/hooks/useTodos';

function makeTodo(partial: Partial<Todo> & { id: string }): Todo {
  return {
    title: 'Pay invoice',
    date: '2026-09-22',
    time_segment: 'anytime',
    progress: 100,
    is_completed: true,
    due_date: null,
    sort_order: 0,
    created_at: '2026-09-20T09:00:00.000',
    timer_started_at: null,
    timer_ended_at: null,
    timer_seconds: 0,
    tags: [],
    plan_started_at: null,
    plan_ended_at: null,
    ...partial,
  };
}

const dayKey = '2026-09-22';

describe('buildPlanBlocks — completed tasks without a time block', () => {
  it('shows a completed task with no plan and no timer at its completion time', () => {
    const t = makeTodo({ id: 'a', updated_at: '2026-09-22T14:20:00.000' });
    const blocks = buildPlanBlocks([t], [], [], undefined, undefined, undefined, dayKey);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].id).toBe('a');
    expect(blocks[0].isCompleted).toBe(true);
    expect(blocks[0].startMin).toBe(14 * 60 + 20);
    expect(blocks[0].endMin).toBeGreaterThan(blocks[0].startMin);
  });

  it('falls back to the time segment when completion time is on another day', () => {
    const t = makeTodo({ id: 'b', time_segment: 'afternoon', updated_at: '2026-09-21T08:00:00.000' });
    const blocks = buildPlanBlocks([t], [], [], undefined, undefined, undefined, dayKey);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].startMin).toBe(14 * 60);
  });

  it('shows a carried task (plan/timer from an earlier day) completed today', () => {
    const t = makeTodo({
      id: 'c',
      plan_started_at: '2026-09-20T10:00:00.000',
      plan_ended_at: '2026-09-20T11:00:00.000',
      updated_at: '2026-09-22T16:05:00.000',
    });
    const blocks = buildPlanBlocks([t], [], [], undefined, undefined, undefined, dayKey);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].startMin).toBe(16 * 60 + 5);
    expect(blocks[0].isCompleted).toBe(true);
  });

  it('does not double-render a completed task that already has a block', () => {
    const t = makeTodo({
      id: 'd',
      plan_started_at: '2026-09-22T09:00:00.000',
      plan_ended_at: '2026-09-22T10:00:00.000',
      updated_at: '2026-09-22T15:00:00.000',
    });
    const blocks = buildPlanBlocks([t], [], [], undefined, undefined, undefined, dayKey);
    expect(blocks.filter(b => b.id === 'd')).toHaveLength(1);
    expect(blocks[0].startMin).toBe(9 * 60);
  });

  it('keeps the marker inside the day when completed at 23:58', () => {
    const t = makeTodo({ id: 'e', updated_at: '2026-09-22T23:58:00.000' });
    const [b] = buildPlanBlocks([t], [], [], undefined, undefined, undefined, dayKey);
    expect(b.endMin).toBeLessThanOrEqual(1440);
    expect(b.endMin).toBeGreaterThan(b.startMin);
  });

  it('ignores open tasks and tasks belonging to another day', () => {
    const open = makeTodo({ id: 'f', is_completed: false, updated_at: '2026-09-22T10:00:00.000' });
    const other = makeTodo({ id: 'g', date: '2026-09-21', updated_at: '2026-09-22T10:00:00.000' });
    expect(buildPlanBlocks([open, other], [], [], undefined, undefined, undefined, dayKey)).toHaveLength(0);
  });
});
