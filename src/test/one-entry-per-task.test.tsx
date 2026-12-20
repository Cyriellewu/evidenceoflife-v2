// One task, one entry: a task the owner timed today must not show up twice
// (the task + its logged focus-session moment) on the Plan timeline, the
// Calendar month day list, or in the day's "N entries · Xh focused" summary.
import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildPlanBlocks } from '@/components/views/planTimeline/buildPlanBlocks';
import { CalendarView } from '@/components/views/CalendarView';
import { focusedMinutes } from '@/lib/dayTime';
import { planStop } from '@/lib/focusTimer';
import { mergeFocusSessionsIntoTasks, widenSlotToSessions } from '@/lib/focusSessionMerge';
import type { Todo } from '@/hooks/useTodos';
import type { Moment } from '@/types';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null, isDemo: true, authReady: true }) }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'zh' }) }));
vi.mock('@/hooks/useWorkTypes', () => ({ useWorkTypes: () => ({ getWorkType: () => 'deep', setWorkType: vi.fn() }) }));
vi.mock('@/hooks/useIsDarkMode', () => ({ useIsDarkMode: () => true }));
vi.mock('@/hooks/useImportedEvents', () => ({
  useImportedEvents: () => ({
    events: [], batches: [], loading: false,
    importICS: vi.fn(), addManualEvent: vi.fn(), updateEvent: vi.fn(),
    deleteBatch: vi.fn(), deleteSelected: vi.fn(), searchEvents: vi.fn(),
  }),
}));
vi.mock('@/components/DayDetail/DayDetailSheet', () => ({ DayDetailSheet: () => null }));
vi.mock('@/components/views/ICSImportManager', () => ({ ICSImportManager: () => null }));
vi.mock('@/components/Calendar/DayView', () => ({ DayView: () => null }));
vi.mock('@/components/Calendar/WeekView', () => ({ WeekView: () => null }));

vi.setConfig({ testTimeout: 20_000 });

const DAY = '2026-12-20';
const at = (hm: string) => `${DAY}T${hm}:00.000`;

function todo(partial: Partial<Todo> & { id: string; title: string }): Todo {
  return {
    date: DAY,
    time_segment: 'morning',
    progress: 0,
    is_completed: false,
    due_date: null,
    sort_order: 0,
    created_at: at('09:00'),
    timer_started_at: null,
    timer_ended_at: null,
    timer_seconds: 0,
    tags: [],
    plan_started_at: null,
    plan_ended_at: null,
    ...partial,
  };
}

/** The owner's data shape after "Finish → Save" without "Task is done". */
function stoppedTask(id: string, title: string, plan: [string, string], session: [string, string]): { t: Todo; m: Moment } {
  const sec = (Date.parse(at(session[1])) - Date.parse(at(session[0]))) / 1000;
  const base = todo({
    id, title,
    plan_started_at: at(plan[0]),
    plan_ended_at: at(plan[1]),
    timer_started_at: at(session[0]),
  });
  const stop = planStop({
    kind: 'save_continue', todo: base, workingSec: sec, endedAtISO: at(session[1]), viewedDate: DAY,
  });
  expect(stop.momentDraft).not.toBeNull();
  const t = { ...base, ...stop.todoPatch } as Todo;
  const d = stop.momentDraft!;
  const m: Moment = {
    id: `m-${id}`,
    date: DAY,
    text: d.text,
    photos: [],
    tags: d.tags,
    createdAt: at(session[1]),
    timer_started_at: d.timer_started_at,
    timer_ended_at: d.timer_ended_at,
    timer_seconds: d.timer_seconds,
  };
  return { t, m };
}

const amazon = () => stoppedTask('t-amz', '看amazon面试有没有什么面经', ['11:10', '11:30'], ['11:10', '12:40']);
const leet = () => stoppedTask('t-lc', '开始刷leetcode', ['11:40', '12:35'], ['11:40', '12:31']);

describe('Plan timeline — a timed task is one block', () => {
  it('folds the stopped session into the open task (no sibling moment block)', () => {
    const { t, m } = amazon();
    expect(t.timer_started_at).toBeNull();
    const blocks = buildPlanBlocks([t], [], [m], new Set(), undefined, undefined, DAY);
    expect(blocks).toHaveLength(1);
    const b = blocks[0];
    expect(b.id).toBe('t-amz');
    expect(b.source).toBe('todo');
    // planned 11:10–11:30, actually 11:10–12:40: dashed plan inside, solid actual over it
    expect([b.planStartMin, b.planEndMin]).toEqual([670, 690]);
    expect([b.actualStartMin, b.actualEndMin]).toEqual([670, 760]);
    expect([b.startMin, b.endMin]).toEqual([670, 760]);
    expect(b.hasActual).toBe(true);
    expect(b.actualFromSessions).toBe(true);
    // PR #429: an open task's stopped session is logged work, not done
    expect(b.isCompleted).toBeFalsy();
  });

  it('two timed tasks → two blocks, not four', () => {
    const a = amazon();
    const l = leet();
    const blocks = buildPlanBlocks([a.t, l.t], [], [a.m, l.m], new Set(), undefined, undefined, DAY);
    expect(blocks.map(b => b.id).sort()).toEqual(['t-amz', 't-lc']);
  });

  it('a task ticked done afterwards shows its session as done, still one block', () => {
    const { t, m } = amazon();
    const blocks = buildPlanBlocks([{ ...t, is_completed: true, progress: 100 }], [], [m], new Set(), undefined, undefined, DAY);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].isCompleted).toBe(true);
    expect([blocks[0].actualStartMin, blocks[0].actualEndMin]).toEqual([670, 760]);
  });

  it('a task done after its session but never planned does not grow a second "done" stub', () => {
    const { t, m } = amazon();
    const unplanned = { ...t, plan_started_at: null, plan_ended_at: null, is_completed: true, updated_at: at('18:00') } as Todo;
    const blocks = buildPlanBlocks([unplanned], [], [m], new Set(), undefined, undefined, DAY);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].id).toBe('moment-m-t-amz');
  });

  it('a standalone focus session (no task) stays its own block', () => {
    const lone: Moment = {
      id: 'solo', date: DAY, text: 'Reading', photos: [], tags: ['focus-session'], createdAt: at('15:30'),
      timer_started_at: at('15:00'), timer_ended_at: at('15:30'), timer_seconds: 1800,
    };
    const { t, m } = amazon();
    const blocks = buildPlanBlocks([t], [], [m, lone], new Set(), undefined, undefined, DAY);
    expect(blocks.map(b => b.id).sort()).toEqual(['moment-solo', 't-amz']);
  });
});

describe('Calendar month day list — one row per timed task', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'performance'] });
    vi.setSystemTime(new Date(2026, 11, 20, 18, 0, 0));
    localStorage.clear();
    localStorage.setItem('calendar-default-view', 'month');
  });
  afterEach(() => vi.useRealTimers());

  it('lists each task once with its logged time; count and focus minutes are not doubled', () => {
    const a = amazon();
    const l = leet();
    const lone: Moment = {
      id: 'solo', date: DAY, text: 'Reading', photos: [], tags: ['focus-session'], createdAt: at('15:30'),
      timer_started_at: at('15:00'), timer_ended_at: at('15:30'), timer_seconds: 1800,
    };
    const moments = [a.m, l.m, lone];
    const dayRecords = new Map([[DAY, { date: DAY, moments, hasPhotos: false }]]) as never;
    render(
      <CalendarView
        dayRecords={dayRecords}
        getMomentsForDate={() => moments}
        todos={[a.t, l.t]}
        initialDate={new Date(2026, 11, 20)}
      />,
    );
    const page = screen.getByTestId('month-day-page');
    // three entries; focus = wall clock 11:10–12:40 (the two sessions overlap) + 15:00–15:30
    expect(page.textContent).toContain('3 条');
    expect(page.textContent).toMatch(/· 2h 专注/);
    const text = page.textContent || '';
    expect(text.split('看amazon面试有没有什么面经').length - 1).toBe(1);
    expect(text.split('开始刷leetcode').length - 1).toBe(1);
    expect(text).toContain('1h 30m');
    expect(text).toContain('51m');
    expect(text).toContain('Reading');
    expect(within(page).queryByText('4 条')).toBeNull();
  });
});

describe('focus minutes and the shared fold helper', () => {
  it('a stopped open task and its session count once', () => {
    const a = amazon();
    expect(focusedMinutes([a.t], [a.m], DAY)).toBe(90);
    // the owner's two sessions overlap (11:10–12:40, 11:40–12:31): wall clock 90m,
    // not 90 + the banked 141m on the task rows
    const l = leet();
    expect(focusedMinutes([a.t, l.t], [a.m, l.m], DAY)).toBe(90);
  });

  it('banked seconds no session accounts for still count', () => {
    const a = amazon();
    const t = { ...a.t, timer_seconds: (a.t.timer_seconds || 0) + 600 };
    expect(focusedMinutes([t], [a.m], DAY)).toBe(100);
  });

  it('folds tagged and legacy title-matched sessions, leaves others', () => {
    const tasks = [{ id: 't1', title: 'Deep work' }];
    const r = mergeFocusSessionsIntoTasks(tasks, [
      { id: 'a', tags: ['focus-session', 'todo-session:t1'], timer_started_at: at('09:00'), timer_ended_at: at('09:30'), timer_seconds: 1800 },
      { id: 'b', tags: ['focus-session'], text: 'Deep work · notes', timer_started_at: at('10:00'), timer_ended_at: at('10:20') },
      { id: 'c', tags: ['focus-session', 'todo-session:other'], timer_started_at: at('11:00'), timer_ended_at: at('11:20') },
      { id: 'd', tags: [], text: 'Deep work', timer_started_at: at('12:00') },
    ]);
    expect([...r.hiddenMomentIds].sort()).toEqual(['a', 'b']);
    expect(r.byTodo.get('t1')?.seconds).toBe(1800 + 1200);
  });

  it('widens a grid slot to a session that ran past the plan', () => {
    const r = mergeFocusSessionsIntoTasks([{ id: 't1', title: 'x' }], [
      { id: 'a', tags: ['focus-session', 'todo-session:t1'], timer_started_at: at('11:10'), timer_ended_at: at('12:40') },
    ]);
    expect(widenSlotToSessions({ hour: 11, minute: 10, durationMinutes: 20 }, r.byTodo.get('t1')))
      .toEqual({ hour: 11, minute: 10, durationMinutes: 90 });
  });
});
