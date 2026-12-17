import { describe, it, expect } from 'vitest';
import { computeDrift } from '@/components/today/PlanDrift';
import { focusedMinutes, recordedMinutes } from '@/lib/dayTime';
import { bucketDayDistribution } from '@/components/views/today/dayDistribution';
import { buildStressMoments, buildStressTodos, STRESS_DAY } from '@/lib/demoFixture';
import type { Todo } from '@/hooks/useTodos';
import type { Moment } from '@/types';

const day = '2026-04-08';
const iso = (h: number, m = 0) => new Date(`${day}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`).toISOString();
const todo = (over: Partial<Todo>): Todo =>
  ({ id: Math.random().toString(36), title: 'Draft notes', date: day, is_completed: true, created_at: iso(5), ...over }) as Todo;
const moment = (over: Partial<Moment>): Moment =>
  ({ id: Math.random().toString(36), date: day, text: 'Walk', photos: [], createdAt: iso(5), ...over }) as Moment;

describe('one "focused" number per day', () => {
  const todos = [
    todo({ timer_started_at: iso(9), timer_ended_at: iso(9, 30), timer_seconds: 1800 }),
    // overlaps the first todo: must not be double counted
    todo({ timer_started_at: iso(9, 20), timer_ended_at: iso(9, 40), timer_seconds: 1200 }),
  ];
  const moments = [moment({ timer_started_at: iso(14), timer_ended_at: iso(14, 18), timer_seconds: 1080 })];

  it('Plan glance and the shared helper agree (merged timer time)', () => {
    expect(focusedMinutes(todos, moments, day)).toBe(58);
    expect(computeDrift(todos, todos, moments, day).totalActiveMin).toBe(focusedMinutes(todos, moments, day));
  });

  it('agrees on the stress demo day too', () => {
    const t = buildStressTodos(STRESS_DAY);
    const m = buildStressMoments(STRESS_DAY);
    expect(computeDrift(t, t.filter(x => x.is_completed), m, STRESS_DAY).totalActiveMin).toBe(focusedMinutes(t, m, STRESS_DAY));
  });

  it('"recorded" is the chart total and counts untimed moments, so it is a different word', () => {
    const items = [
      { startMin: 9 * 60, endMin: 9 * 60 + 40, tag: 'work', color: 'x' },
      { startMin: 14 * 60, endMin: 14 * 60 + 18, tag: 'life', color: 'x' },
      { startMin: 18 * 60, endMin: 18 * 60, tag: 'life', color: 'x' }, // untimed moment: 5 min
    ];
    const recorded = recordedMinutes(bucketDayDistribution(items).buckets);
    expect(recorded).toBe(40 + 18 + 5);
    expect(recorded).toBeGreaterThan(focusedMinutes(todos, moments, day));
  });

  it('counts a task that was timed and stopped without being ticked done', () => {
    const stopped = todo({ is_completed: false, timer_started_at: iso(9), timer_ended_at: iso(9, 25), timer_seconds: 1500 });
    expect(focusedMinutes([stopped], [], day)).toBe(25);
  });

  it('does not count an untouched open task\'s planned slot as focus', () => {
    const plan = todo({ is_completed: false, timer_started_at: iso(9), timer_ended_at: iso(10), timer_seconds: 0 });
    expect(focusedMinutes([plan], [], day)).toBe(0);
  });

  it('keeps rows that only have timer_seconds (no start/end) instead of dropping them', () => {
    const legacyTodo = todo({ timer_started_at: null, timer_ended_at: null, timer_seconds: 600 });
    const legacyMoment = moment({ timer_started_at: null, timer_ended_at: null, timer_seconds: 300 });
    expect(focusedMinutes([legacyTodo], [legacyMoment], day)).toBe(15);
    // and still adds on top of merged spans without double counting them
    expect(focusedMinutes([...todos, legacyTodo], moments, day)).toBe(58 + 10);
  });
});
