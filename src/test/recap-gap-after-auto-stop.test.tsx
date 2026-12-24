// Recap "补记" gap after an 8h auto-stopped task. The owner's Wed Dec 23
// (US Eastern): 五道题 ran 11:19–19:19 and was closed by the 8h guard
// (useTimerAutoStop: one focus-session moment of 8h AND the task's banked
// timer_seconds = 8h), Groceries at 23:47. The Recap drew 五道题 to midnight
// and showed no "+ 补记 · 中间空了 4h 28m" between the two sections.
//
// Cause: ticking the auto-stopped task done (PlanView checkbox, ~00:08) took it
// for a task that never ran (no timer_started_at, no plan) and wrote a made-up
// 10-minute span ending at the tick — 23:58 → 00:08 the next day — over the
// banked 8h. Folded with the 11:19–19:19 session, the row ran to past midnight.
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const { authValue } = vi.hoisted(() => {
  process.env.TZ = 'America/New_York';
  return { authValue: { user: { id: 'demo-user' }, isDemo: true, authReady: true } };
});

vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  const mock = createSupabaseMock();
  return { supabase: { ...mock.supabase, storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: { message: 'offline' } }) }) } } };
});
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));
vi.mock('@/lib/geolocation', () => ({ getGeoPosition: vi.fn(async () => ({ lat: 40.8, lng: -73.96 })), classifyGeoError: () => 'other' }));
vi.mock('@/lib/geoClient', () => ({ reversePlace: vi.fn(async () => null) }));
vi.mock('@/components/views/DayRouteSheet', () => ({ DayRouteCard: () => null }));

import { TodayView } from '@/components/views/TodayView';
import { LanguageProvider } from '@/hooks/useLanguage';
import type { Todo } from '@/hooks/useTodos';
import type { Moment } from '@/types';
import { autoDoneTimerPatch } from '@/lib/focusTimer';

vi.setConfig({ testTimeout: 20_000 });
afterEach(cleanup);
beforeAll(() => {
  expect(new Date('2026-12-24T00:19:49Z').getHours()).toBe(19); // TZ pinned to US Eastern
});

const DAY = '2026-12-23';
// The owner ticked it done just after midnight (the screenshot reads 12:08).
const TICK_MS = Date.parse('2026-12-24T05:08:00Z');

function todo(partial: Partial<Todo> & { id: string; title: string }): Todo {
  return {
    date: DAY, time_segment: 'morning', progress: 0, is_completed: false, due_date: null, sort_order: 0,
    // created in the morning, before the timer ran
    created_at: '2026-12-23T14:00:00.000Z', timer_started_at: null, timer_ended_at: null, timer_seconds: 0, tags: [],
    plan_started_at: null, plan_ended_at: null, note: null,
    ...partial,
  };
}

// 五道题 as useTimerAutoStop leaves it: open, no span, 8h banked, ended 19:19.
const autoStopped = todo({
  id: 't-wudao', title: '五道题',
  timer_started_at: null, timer_ended_at: '2026-12-24T00:19:49Z', timer_seconds: 28800,
});
const wudaoSession = {
  id: 'm-wudao', date: DAY, text: '五道题', photos: [], tags: ['focus-session', 'todo-session:t-wudao'],
  createdAt: '2026-12-24T00:19:49Z',
  timer_started_at: '2026-12-23T16:19:49Z', timer_ended_at: '2026-12-24T00:19:49Z', timer_seconds: 28800,
} as Moment;
const groceries = todo({
  id: 't-groc', title: 'Groceries', is_completed: true, progress: 100,
  timer_started_at: '2026-12-24T04:47:49Z', timer_ended_at: '2026-12-24T05:02:49Z', timer_seconds: 900,
});
/** The PlanView checkbox tick: done + whatever the auto-done timer patch writes (10m default). */
const ticked = (t: Todo): Todo => ({ ...t, is_completed: true, progress: 100, ...autoDoneTimerPatch(t, 10, TICK_MS) } as Todo);

function renderRecap(todos: Todo[], moments: Moment[]) {
  render(
    <LanguageProvider>
      <TodayView
        selectedDate={new Date(2026, 11, 23, 12, 0)}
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

/** "HH:MM–HH:MM · 41m (…)" per column of the "Your day" chart */
const chartColumns = () => within(screen.getByTestId('recap-distribution'))
  .getAllByTestId('day-distribution-col')
  .map(c => c.getAttribute('aria-label') || '');

describe('ticking an auto-stopped task done', () => {
  it('keeps the logged time: no made-up span ending at the tick', () => {
    expect(autoDoneTimerPatch(autoStopped, 10, TICK_MS)).toEqual({});
    // "Save and continue" leaves the same shape (span cleared, total banked)
    expect(autoDoneTimerPatch({ timer_started_at: null, timer_ended_at: null, timer_seconds: 1800 }, 10, TICK_MS)).toEqual({});
    // a task that never ran still gets the short default span
    expect(autoDoneTimerPatch({ timer_started_at: null, timer_ended_at: null, timer_seconds: 0 }, 10, TICK_MS)).toEqual({
      timer_started_at: '2026-12-24T04:58:00.000Z', timer_ended_at: '2026-12-24T05:08:00.000Z', timer_seconds: 600,
    });
  });
});

describe.each([
  ['open (as auto-stopped)', () => autoStopped],
  ['ticked done after midnight', () => ticked(autoStopped)],
])('Recap of the owner\u2019s Dec 23, 五道题 %s', (_label, wudao) => {
  it('spans 五道题 11:19–19:19, keeps 8h, fills the chart only 11–19 and offers 补记 for the gap', () => {
    const stream = renderRecap([wudao(), groceries], [wudaoSession]);
    const entry = within(stream).getByText('五道题').closest('[data-testid="recap-entry"]') as HTMLElement;
    expect(entry.textContent).toContain('11:19');
    expect(entry.textContent).toContain('8h');
    expect(entry.textContent).not.toContain('16h');

    const cols = chartColumns();
    const col = (h: string) => cols.find(c => c.startsWith(`${h}:00–`)) ?? '';
    expect(col('10')).toMatch(/· 0m$/);
    expect(col('11')).toMatch(/· 41m/);
    expect(col('18')).toMatch(/· 1h/);
    expect(col('19')).toMatch(/· 19m/);
    for (const h of ['20', '21', '22']) expect(col(h)).toMatch(/· 0m$/);
    expect(col('23')).toMatch(/· 13m/);

    const insert = within(stream).getByTestId('recap-fill-in');
    expect(insert.textContent).toContain('4h 28m');
    expect(screen.getByTestId('recap-stats-line').textContent).toContain('8h15m');
  });
});

// Owner, after adding a 15:35 photo moment: "+ 补记 · 中间空了 8h 8m" between the
// 15:35 moment and Groceries. 五道题 still ran to 19:19, so the unlogged time
// is 19:19 → 23:47: the gap starts at the latest end of everything before it.
const photoMoment = {
  id: 'm-photo', date: DAY, text: 'Campus pin', photos: [], tags: [],
  createdAt: '2026-12-23T20:40:00Z',
  timer_started_at: '2026-12-23T20:35:00Z', timer_ended_at: '2026-12-23T20:40:00Z', timer_seconds: 300,
} as Moment;

describe.each([
  ['open (as auto-stopped)', () => autoStopped],
  ['ticked done after midnight', () => ticked(autoStopped)],
])('a short entry inside 五道题 (%s)', (_label, wudao) => {
  it('measures the gap from 19:19, not from the 15:40 end of the entry before it', () => {
    const stream = renderRecap([wudao(), groceries], [wudaoSession, photoMoment]);
    expect(within(stream).getByText('Campus pin')).toBeInTheDocument();
    // one gap only: 五道题 and the 15:35 moment overlap, so nothing is unlogged between them
    const inserts = within(stream).getAllByTestId('recap-fill-in');
    expect(inserts).toHaveLength(1);
    expect(inserts[0].textContent).toContain('4h 28m');
    expect(inserts[0].textContent).not.toContain('8h 8m');

    const cols = chartColumns();
    const col = (h: string) => cols.find(c => c.startsWith(`${h}:00–`)) ?? '';
    expect(col('10')).toMatch(/· 0m$/);
    expect(col('11')).toMatch(/· 41m/);
    expect(col('15')).toMatch(/· 1h/);
    expect(col('19')).toMatch(/· 19m/);
    for (const h of ['20', '21', '22']) expect(col(h)).toMatch(/· 0m$/);
  });
});
