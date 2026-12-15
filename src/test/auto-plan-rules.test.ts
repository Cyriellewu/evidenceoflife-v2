import { describe, expect, it } from 'vitest';
import {
  autoSchedule,
  planAutoSchedule,
  type SchedulableTodo,
  type DurationHistoryRow,
} from '@/lib/autoSchedule';
import { computeFreeRegions } from '@/lib/freeRegions';

const DAY = { dayStart: 360, dayEnd: 1410 }; // 06:00 – 23:30
const TODAY = '2026-12-15';
const free = (occupied: { startMin: number; endMin: number }[] = [], nowMin?: number) =>
  computeFreeRegions(occupied, { ...DAY, nowMin });
const T = (id: string, extra: Partial<SchedulableTodo> = {}): SchedulableTodo => ({
  id,
  title: `Task ${id}`,
  tags: ['study'],
  time_segment: 'anytime',
  estimate_min: 30,
  ...extra,
});
const byStart = (s: { startMin: number; todoId: string }[]) =>
  [...s].sort((a, b) => a.startMin - b.startMin).map(x => x.todoId);

describe('rule a: order', () => {
  it('overdue, then due today, then due soon, then undated', () => {
    const todos = [
      T('none'),
      T('soon', { due_date: '2026-12-18' }),
      T('today', { due_date: TODAY }),
      T('late', { due_date: '2026-12-10' }),
    ];
    const s = autoSchedule(todos, free(), { ...DAY, today: TODAY });
    expect(byStart(s)).toEqual(['late', 'today', 'soon', 'none']);
  });

  it('uses explicit priority after due date, then shorter first', () => {
    const todos = [
      T('long', { estimate_min: 60 }),
      T('short', { estimate_min: 10 }),
      T('vip', { estimate_min: 60, priority: 3 }),
    ];
    const s = autoSchedule(todos, free(), { ...DAY, today: TODAY });
    expect(byStart(s)).toEqual(['vip', 'short', 'long']);
  });
});

describe('rule b: now, buffer, breaks', () => {
  it('never starts before now and rounds up to 5 min', () => {
    const s = autoSchedule([T('a')], free([], 603), { ...DAY, nowMin: 603, today: TODAY });
    expect(s[0].startMin).toBe(605);
  });

  it('leaves a 5-10 min buffer between focus blocks', () => {
    const s = autoSchedule([T('a'), T('b')], free(), { ...DAY, today: TODAY });
    const gap = s[1].startMin - s[0].endMin;
    expect(gap).toBeGreaterThanOrEqual(5);
    expect(gap).toBeLessThanOrEqual(10);
  });

  it('leaves 15 min after ~90 min of consecutive focus', () => {
    const todos = [T('a', { estimate_min: 45 }), T('b', { estimate_min: 45 }), T('c', { estimate_min: 45 })];
    const s = autoSchedule(todos, free(), { ...DAY, today: TODAY });
    expect(s[2].startMin - s[1].endMin).toBeGreaterThanOrEqual(15);
  });
});

describe('rule c: segments, existing blocks, background lane', () => {
  it('respects existing plan blocks and the segment window', () => {
    const busy = [{ startMin: 540, endMin: 720 }];
    const s = autoSchedule([T('a', { time_segment: 'morning', estimate_min: 60 })], free(busy), { ...DAY, today: TODAY });
    expect(s[0].startMin >= 720 || s[0].endMin <= 540).toBe(true);
    expect(s[0].endMin).toBeLessThanOrEqual(720);
  });

  it('never overlaps two background tasks, even across segment windows', () => {
    const todos = [
      T('b1', { title: 'buy groceries', tags: ['shopping'], time_segment: 'morning' }),
      T('b2', { title: 'buy coffee', tags: ['shopping'], time_segment: 'anytime' }),
    ];
    const s = autoSchedule(todos, free(), { ...DAY, today: TODAY });
    expect(s).toHaveLength(2);
    const [x, y] = [...s].sort((p, q) => p.startMin - q.startMin);
    expect(x.endMin).toBeLessThanOrEqual(y.startMin);
  });

  it('does not put background tasks in the past', () => {
    const s = autoSchedule(
      [T('b1', { title: 'buy groceries', tags: ['shopping'] })],
      free([], 600),
      { ...DAY, nowMin: 600, today: TODAY },
    );
    expect(s[0].startMin).toBeGreaterThanOrEqual(600);
  });
});

describe('rule d: duration source', () => {
  const noEstimate = (id: string, title: string): SchedulableTodo => ({ id, title, tags: ['study'], time_segment: 'anytime' });

  it('uses the task estimate when present', () => {
    const s = autoSchedule([T('a', { estimate_min: 40 })], free(), { ...DAY, today: TODAY });
    expect(s[0].endMin - s[0].startMin).toBe(40);
    expect(s[0].reason).not.toContain('your usual');
  });

  it('falls back to 25 min and only says "your usual" when history supplied it', () => {
    const unrelated: DurationHistoryRow[] = [{ title: 'Something else', tags: ['work'], timer_seconds: 50 * 60 }];
    const s = autoSchedule([noEstimate('a', 'Brand new')], free(), { ...DAY, history: unrelated, today: TODAY });
    expect(s[0].endMin - s[0].startMin).toBe(25);
    expect(s[0].reason).not.toContain('your usual');
    const own: DurationHistoryRow[] = [{ title: 'Brand new', tags: ['study'], timer_seconds: 40 * 60 }];
    const h = autoSchedule([noEstimate('a', 'Brand new')], free(), { ...DAY, history: own, today: TODAY });
    expect(h[0].endMin - h[0].startMin).toBe(40);
    expect(h[0].reason).toContain('your usual 40');
  });
});

describe('rule e: do not overfill', () => {
  it('stops at ~80% of the remaining time and lists what did not fit', () => {
    const opts = { dayStart: 360, dayEnd: 480, today: TODAY }; // 120 min day
    const todos = [T('a', { estimate_min: 40 }), T('b', { estimate_min: 40 }), T('c', { estimate_min: 40 })];
    const r = planAutoSchedule(todos, computeFreeRegions([], { dayStart: 360, dayEnd: 480 }), opts);
    expect(r.suggestions).toHaveLength(2);
    expect(r.unfit.map(u => u.todoId)).toEqual(['c']);
  });
});

describe('rule f: reasons follow the UI language', () => {
  it('says due today in English and Chinese', () => {
    const todo = [T('a', { due_date: TODAY })];
    const en = autoSchedule(todo, free(), { ...DAY, today: TODAY, lang: 'en' });
    const zh = autoSchedule(todo, free(), { ...DAY, today: TODAY, lang: 'zh' });
    expect(en[0].reason).toContain('due today');
    expect(zh[0].reason).toContain('今天截止');
    expect(zh[0].reason).not.toMatch(/fits here|usual/);
  });

  it('says "fits before lunch" for a morning slot', () => {
    const s = autoSchedule([T('a', { estimate_min: 30 })], free(), { ...DAY, today: TODAY, lang: 'en' });
    expect(s[0].reason).toContain('fits before lunch');
  });
});
