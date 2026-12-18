import { describe, it, expect } from 'vitest';
import { computeDrift } from '@/components/today/PlanDrift';
import type { Todo } from '@/hooks/useTodos';

const day = '2026-04-08';
const iso = (h: number, m = 0) => new Date(`${day}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`).toISOString();
const planned = (over: Partial<Todo>): Todo =>
  ({
    id: Math.random().toString(36), title: 'Draft project notes', date: day, is_completed: false,
    created_at: iso(5), timer_started_at: iso(9), timer_ended_at: iso(10), timer_seconds: 0, progress: 0, ...over,
  }) as Todo;

describe('skipped = planned slot over and never started', () => {
  it('counts an untouched task whose slot ended', () => {
    expect(computeDrift([planned({})], [], [], day).totalMissed).toBe(1);
  });
  it('does not count an open task that already has recorded time', () => {
    expect(computeDrift([planned({ timer_seconds: 600 })], [], [], day).totalMissed).toBe(0);
  });
  it('does not count an open task with partial progress', () => {
    expect(computeDrift([planned({ progress: 40 })], [], [], day).totalMissed).toBe(0);
  });
  it('does not count a task whose slot has not ended yet', () => {
    const future = new Date(Date.now() + 3 * 3600_000).toISOString();
    const t = planned({ timer_ended_at: future, created_at: new Date().toISOString() });
    const d = new Date(); const dayStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    expect(computeDrift([{ ...t, date: dayStr }], [], [], dayStr).totalMissed).toBe(0);
  });
});
