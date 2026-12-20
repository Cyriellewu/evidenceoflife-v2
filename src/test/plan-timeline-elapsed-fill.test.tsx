import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
import type { Todo } from '@/hooks/useTodos';

const DATE = '2026-06-10';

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

const todo = (over: Partial<Todo> = {}): Todo => ({
  id: 't1', title: 'Write report', date: DATE, time_segment: 'anytime', progress: 0, is_completed: false,
  due_date: null, sort_order: 0, created_at: `${DATE}T06:00:00.000Z`, timer_started_at: null, timer_ended_at: null,
  timer_seconds: 0, tags: [], plan_started_at: `${DATE}T09:00:00`, plan_ended_at: `${DATE}T10:00:00`, ...over,
});

const view = (todos: Todo[]) => (
  <LanguageProvider>
    <PlanTimelineView todos={todos} moments={[]} importedEvents={[]} date={DATE} onUpdateTodo={vi.fn()} onAddTodo={vi.fn(async () => undefined)} onDropTodo={vi.fn()} />
  </LanguageProvider>
);

const blockOf = (title: string) => screen.getByText(title).closest('[data-plan-block="true"]') as HTMLElement;
const fillOf = (title: string) => blockOf(title).querySelector('[data-testid="plan-elapsed-fill"]') as HTMLElement | null;

// Clock is 15:00 on DATE. A planned, not-yet-logged task whose time has come
// must read as filled (owner: "it's filled, even exceeded — why is it white?").
describe('Plan timeline: a plan frame fills once its time has come', () => {
  it('a slot that has fully passed is filled to the bottom', () => {
    render(view([todo({ title: 'Passed plan' })])); // 09:00–10:00
    expect(fillOf('Passed plan')?.style.height).toBe('100%');
  });

  it('a slot under way fills up to the now line', () => {
    render(view([todo({ title: 'Running plan', plan_started_at: `${DATE}T14:00:00`, plan_ended_at: `${DATE}T16:00:00` })]));
    expect(fillOf('Running plan')?.style.height).toBe('50%');
  });

  it('a future slot stays an empty dashed frame', () => {
    render(view([todo({ title: 'Later plan', plan_started_at: `${DATE}T17:00:00`, plan_ended_at: `${DATE}T18:00:00` })]));
    expect(fillOf('Later plan')).toBeNull();
  });

  it('a plan on a future day stays empty even though its drawing clock sits at the end of the day', () => {
    const next = '2026-06-11';
    render(
      <LanguageProvider>
        <PlanTimelineView todos={[todo({ title: 'Tomorrow plan', date: next, plan_started_at: `${next}T09:00:00`, plan_ended_at: `${next}T10:00:00` })]} moments={[]} importedEvents={[]} date={next} onUpdateTodo={vi.fn()} onAddTodo={vi.fn(async () => undefined)} onDropTodo={vi.fn()} />
      </LanguageProvider>,
    );
    expect(fillOf('Tomorrow plan')).toBeNull();
  });

  it('a plan marked done keeps its done treatment instead of the elapsed fill', () => {
    render(view([todo({ title: 'Done plan', is_completed: true })]));
    expect(fillOf('Done plan')).toBeNull();
  });
});
