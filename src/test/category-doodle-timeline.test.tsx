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
import type { ImportedEvent } from '@/hooks/useImportedEvents';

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
const imported = (): ImportedEvent => ({
  id: 'ev1', title: 'Standup', start_time: `${DATE}T11:00:00`, end_time: `${DATE}T11:45:00`, is_completed: false,
  import_batch_id: 'google-calendar',
} as unknown as ImportedEvent);

const view = (todos: Todo[], importedEvents: ImportedEvent[] = []) => (
  <LanguageProvider>
    <PlanTimelineView todos={todos} moments={[]} importedEvents={importedEvents} date={DATE} onUpdateTodo={vi.fn()} onAddTodo={vi.fn(async () => undefined)} onDropTodo={vi.fn()} />
  </LanguageProvider>
);

const blockOf = (title: string) => screen.getByText(title).closest('[data-plan-block="true"]') as HTMLElement;


/** A tracked session (a short 09:00 to 09:12 one, which is drawn as a compact pill with its leading icon). */
const logged = (over: Partial<Todo> = {}) => todo({
  plan_started_at: null, plan_ended_at: null, is_completed: true,
  timer_started_at: `${DATE}T09:00:00`, timer_ended_at: `${DATE}T09:12:00`, timer_seconds: 720, ...over,
});

describe('Plan timeline block category icon', () => {
  it.each(['study', 'work', 'health', 'travel'])('a %s block draws its own category doodle, not the emoji glyph', (tag) => {
    render(view([logged({ title: 'Write report', tags: [tag] })]));
    const block = blockOf('Write report');
    const svg = block.querySelector(`svg[data-category="${tag}"]`);
    expect(svg).toBeTruthy();
    expect(block.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it('classifies an untagged block from its title and still draws the doodle', () => {
    render(view([logged({ title: 'Pay the electricity bill', tags: [] })]));
    expect(blockOf('Pay the electricity bill').querySelector('svg[data-category]')).toBeTruthy();
  });
});
