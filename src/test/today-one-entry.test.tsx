// One task, one entry — on Today (Day › Recap) too. PR #430 folded a task's
// logged focus sessions into the task on the Plan timeline and the Calendar,
// but Today still listed the task AND its `focus-session` moment. The owner's
// day: "看amazon面试有没有什么面经" twice at 11:10 — once done (⏱ 30m, the task
// dropped on an elapsed slot) and once open (⏱ 1h30m, the session moment).
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  const mock = createSupabaseMock();
  return { supabase: { ...mock.supabase, storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: { message: 'offline' } }) }) } } };
});
const { authValue } = vi.hoisted(() => ({ authValue: { user: { id: 'demo-user' }, isDemo: true, authReady: true } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));
vi.mock('@/lib/geolocation', () => ({ getGeoPosition: vi.fn(async () => ({ lat: 40.8, lng: -73.96 })), classifyGeoError: () => 'other' }));
vi.mock('@/lib/geoClient', () => ({ reversePlace: vi.fn(async () => null) }));
vi.mock('@/components/views/DayRouteSheet', () => ({ DayRouteCard: () => null }));

import { TodayView } from '@/components/views/TodayView';
import { LanguageProvider } from '@/hooks/useLanguage';
import { planStop } from '@/lib/focusTimer';
import type { Todo } from '@/hooks/useTodos';
import type { Moment } from '@/types';

vi.setConfig({ testTimeout: 20_000 });
afterEach(cleanup);

const DAY = '2026-06-10';
const at = (hm: string) => `${DAY}T${hm}:00.000`;
const iso = (hm: string) => new Date(at(hm)).toISOString();

function todo(partial: Partial<Todo> & { id: string; title: string }): Todo {
  return {
    date: DAY, time_segment: 'morning', progress: 0, is_completed: false, due_date: null, sort_order: 0,
    created_at: iso('09:00'), timer_started_at: null, timer_ended_at: null, timer_seconds: 0, tags: [],
    plan_started_at: null, plan_ended_at: null, note: null,
    ...partial,
  };
}

function session(id: string, text: string, tags: string[], from: string, to: string): Moment {
  return {
    id, date: DAY, text, photos: [], tags, createdAt: iso(to),
    timer_started_at: iso(from), timer_ended_at: iso(to),
    timer_seconds: (Date.parse(at(to)) - Date.parse(at(from))) / 1000,
  } as Moment;
}

/** "Finish → Save" without "Task is done": the task stays open, the time is a focus-session moment. */
function stopped(id: string, title: string, plan: [string, string], run: [string, string]) {
  const base = todo({ id, title, plan_started_at: iso(plan[0]), plan_ended_at: iso(plan[1]), timer_started_at: iso(run[0]) });
  const stop = planStop({
    kind: 'save_continue', todo: base, workingSec: (Date.parse(at(run[1])) - Date.parse(at(run[0]))) / 1000,
    endedAtISO: iso(run[1]), viewedDate: DAY,
  });
  const d = stop.momentDraft!;
  const t = { ...base, ...stop.todoPatch } as Todo;
  const m = { id: `m-${id}`, date: DAY, text: d.text, photos: [], tags: d.tags, createdAt: iso(run[1]), timer_started_at: d.timer_started_at, timer_ended_at: d.timer_ended_at, timer_seconds: d.timer_seconds } as Moment;
  return { t, m };
}

function renderToday(todos: Todo[], moments: Moment[]) {
  render(
    <LanguageProvider>
      <TodayView
        selectedDate={new Date(`${DAY}T23:00:00`)}
        onSelectedDateChange={vi.fn()}
        getMomentsForDate={() => moments}
        todayMode="recap"
        historyMoments={moments}
        allMoments={moments}
        completedTodos={todos.filter(t => t.is_completed)}
        allTodos={todos}
        onAddMoment={vi.fn(async () => undefined)}
        onEditMoment={vi.fn()}
        onDeleteMoment={vi.fn()}
        onUpdateTodo={vi.fn()}
        onDeleteTodo={vi.fn()}
      />
    </LanguageProvider>,
  );
  return screen.getByTestId('recap-stream');
}

const count = (root: HTMLElement, text: string) => (root.textContent || '').split(text).length - 1;
const entryOf = (root: HTMLElement, text: string) => {
  const hit = within(root).getAllByText(text)[0];
  return hit.closest('[data-testid="recap-entry"]') as HTMLElement;
};

const AMZ = 'Review interview notes';
const LC = 'Start practice problems';

describe('Today — one entry per task', () => {
  it("owner's day: a task done on its plan slot + its longer session show once, done, with the logged time", () => {
    // dropped on the elapsed 11:10–11:40 slot = done with a 30m span; the timer
    // session it came from ran 11:10–12:40 and was saved as a moment.
    const done = todo({
      id: 't-amz', title: AMZ, is_completed: true, progress: 100,
      timer_started_at: iso('11:10'), timer_ended_at: iso('11:40'), timer_seconds: 1800,
    });
    const s = session('m-amz', AMZ, ['focus-session', 'todo-session:t-amz'], '11:10', '12:40');
    const stream = renderToday([done], [s]);
    expect(count(stream, AMZ)).toBe(1);
    const entry = entryOf(stream, AMZ);
    expect(entry.textContent).toContain('1h 30m');
    expect(entry.textContent).not.toContain('30m⏱');
    expect(within(entry).getByTestId('recap-todo-status').textContent).not.toMatch(/saved/);
  });

  it('a stopped open task and its session are one open entry with the session time', () => {
    const a = stopped('t-amz', AMZ, ['11:10', '11:30'], ['11:10', '12:40']);
    const l = stopped('t-lc', LC, ['11:40', '12:35'], ['11:40', '12:31']);
    const stream = renderToday([a.t, l.t], [a.m, l.m]);
    expect(count(stream, AMZ)).toBe(1);
    expect(count(stream, LC)).toBe(1);
    const entry = entryOf(stream, AMZ);
    expect(entry.textContent).toContain('1h 30m');
    // open, not done: the "saved" timer mark, never the done check
    expect(within(entry).getByTestId('recap-todo-status').textContent).toMatch(/saved/);
  });

  it('an older untagged session is folded by a unique title match', () => {
    const t = todo({ id: 't-lc', title: LC, timer_seconds: 3060, plan_started_at: iso('11:40'), plan_ended_at: iso('12:35') });
    const legacy = session('m-old', LC, ['focus-session'], '11:40', '12:31');
    const stream = renderToday([t], [legacy]);
    expect(count(stream, LC)).toBe(1);
    expect(entryOf(stream, LC).textContent).toContain('51m');
  });

  it('does not guess when two tasks share the title, and keeps standalone sessions', () => {
    const t1 = todo({ id: 't1', title: LC, is_completed: true, progress: 100, timer_started_at: iso('09:00'), timer_ended_at: iso('09:45'), timer_seconds: 2700 });
    const t2 = todo({ id: 't2', title: LC, is_completed: true, progress: 100, timer_started_at: iso('15:00'), timer_ended_at: iso('15:45'), timer_seconds: 2700 });
    const legacy = session('m-old', LC, ['focus-session'], '11:40', '12:31');
    const solo = session('m-solo', 'Reading', ['focus-session'], '20:00', '20:40');
    const stream = renderToday([t1, t2], [legacy, solo]);
    expect(count(stream, LC)).toBe(3);
    expect(count(stream, 'Reading')).toBe(1);
  });
});
