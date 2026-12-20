import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Owner: "I ran the timer on this task for 91 min and finished it — why is it
// still in the task list?" The timeline drew the stopped session with the done
// hatching while the list (rightly, nothing marked it done) kept the task open.
// Rule: "Task is done" (the overlay's complete path) completes the task, like
// ticking its circle; Finish → Save without it only logs the session, the task
// stays open, and the timeline must not draw that session as done.
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  const mock = createSupabaseMock();
  return { supabase: { ...mock.supabase, storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: { message: 'offline' } }) }) } } };
});
const { authValue } = vi.hoisted(() => ({
  authValue: { user: { id: '00000000-0000-4000-8000-000000000001' }, isDemo: false, authReady: true },
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));
vi.mock('@/lib/geolocation', () => ({ getGeoPosition: vi.fn(async () => ({ lat: 40.8, lng: -73.96 })), classifyGeoError: () => 'other' }));
vi.mock('@/lib/geoClient', () => ({ reversePlace: vi.fn(async () => null) }));
vi.mock('@/components/views/DayRouteSheet', () => ({ DayRouteCard: () => null }));

import { PlanTimelineView } from '@/components/views/PlanTimelineView';
import { LanguageProvider } from '@/hooks/useLanguage';
import { planStop } from '@/lib/focusTimer';
import type { Todo } from '@/hooks/useTodos';
import type { Moment } from '@/types';

const DATE = '2026-06-10';
const TITLE = 'Read interview notes';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${DATE}T15:00:00`));
  localStorage.setItem('app-language', 'en');
  sessionStorage.clear();
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
    { x: 0, y: 0, left: 0, top: 0, right: 400, bottom: 4000, width: 400, height: 4000, toJSON: () => ({}) } as DOMRect,
  );
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

/** A task whose timer ran 11:00 → 12:40 (unplanned, started from the list). */
const running = (): Todo => ({
  id: 't1', title: TITLE, date: DATE, time_segment: 'morning', progress: 0, is_completed: false,
  due_date: null, sort_order: 0, created_at: `${DATE}T06:00:00.000Z`,
  timer_started_at: new Date(`${DATE}T11:00:00`).toISOString(), timer_ended_at: null,
  timer_seconds: 0, tags: [], plan_started_at: null, plan_ended_at: null,
} as Todo);

const END = new Date(`${DATE}T12:40:00`).toISOString();
const WORKED = 91 * 60;

/** Apply what useFocusTimer.stop writes for `kind`, returning the day's records. */
function afterStop(kind: 'complete' | 'save_continue') {
  const todo = running();
  const plan = planStop({ kind, todo, workingSec: WORKED, progress: kind === 'complete' ? 100 : undefined, endedAtISO: END, viewedDate: DATE });
  const todos = [{ ...todo, ...plan.todoPatch } as Todo];
  const moments: Moment[] = plan.momentDraft
    ? [{ id: 'm1', createdAt: plan.momentDraft.timer_started_at, ...plan.momentDraft } as unknown as Moment]
    : [];
  return { todos, moments };
}

const openList = (todos: Todo[]) => todos.filter(t => !t.is_completed);

function renderDay(todos: Todo[], moments: Moment[]) {
  render(
    <LanguageProvider>
      <PlanTimelineView todos={todos} moments={moments} importedEvents={[]} date={DATE} onUpdateTodo={vi.fn()} onAddTodo={vi.fn(async () => undefined)} onDropTodo={vi.fn()} />
    </LanguageProvider>,
  );
  return screen.getAllByText(TITLE).map(el => el.closest('[data-plan-block="true"]') as HTMLElement).filter(Boolean);
}

describe('stopping a task timer vs finishing the task', () => {
  it('"Task is done" completes the task: it leaves the open list and its block is drawn done', () => {
    const { todos, moments } = afterStop('complete');
    expect(todos[0].is_completed).toBe(true);
    expect(openList(todos)).toHaveLength(0);
    const blocks = renderDay(todos, moments);
    expect(blocks.length).toBeGreaterThan(0);
    expect(blocks.some(b => within(b).queryAllByTestId('timeline-done-hatch').length > 0)).toBe(true);
  });

  it('Finish → Save without "Task is done" keeps the task open and the session is not drawn done', () => {
    const { todos, moments } = afterStop('save_continue');
    expect(todos[0].is_completed).toBe(false);
    expect(openList(todos)).toHaveLength(1);
    expect(moments).toHaveLength(1); // the 91 min are still logged
    const blocks = renderDay(todos, moments);
    expect(blocks.length).toBeGreaterThan(0);
    blocks.forEach(b => {
      expect(within(b).queryAllByTestId('timeline-done-hatch')).toHaveLength(0);
    });
    // drawn as logged work instead
    expect(blocks.some(b => within(b).queryAllByTestId('timeline-logged-grain').length > 0)).toBe(true);
  });

  it('once the task is ticked done later, its earlier stopped session reads as done too', () => {
    const { todos, moments } = afterStop('save_continue');
    const blocks = renderDay([{ ...todos[0], is_completed: true, progress: 100 }], moments);
    expect(blocks.some(b => within(b).queryAllByTestId('timeline-done-hatch').length > 0)).toBe(true);
  });
});
