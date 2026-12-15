import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A finished timer session (a step's stopped timer, saved as a `step-session`
// moment and drawn inside its task's block) must carry the same hand-drawn
// markers as any other finished timeline block: the wobbly outline, the pencil
// hatching and the category doodle. It used to be a flat translucent rectangle
// with a straight CSS inset ring.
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
import type { Moment } from '@/types';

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
  timer_seconds: 0, tags: ['study'], plan_started_at: `${DATE}T09:00:00`, plan_ended_at: `${DATE}T11:00:00`, ...over,
});
/** What stopping a step's timer files: a focus-session moment tagged to the parent task. */
const stepSession = (): Moment => ({
  id: 'm1', date: DATE, text: 'Outline the chapters', photos: [], createdAt: `${DATE}T09:30:00`,
  tags: ['focus-session', 'step-session', 'todo-session:t1', 'study'],
  timer_started_at: `${DATE}T09:30:00`, timer_ended_at: `${DATE}T10:15:00`, timer_seconds: 2700,
} as Moment);
/** A finished, normal block to compare against: a short tracked 13:00 to 13:12 task, drawn as a compact pill with its icon. */
const doneBlock = () => todo({
  id: 't2', title: 'File taxes', tags: ['finance'], plan_started_at: null, plan_ended_at: null, is_completed: true, progress: 100,
  timer_started_at: `${DATE}T13:00:00`, timer_ended_at: `${DATE}T13:12:00`, timer_seconds: 720,
});

function renderDay() {
  return render(
    <LanguageProvider>
      <PlanTimelineView todos={[todo(), doneBlock()]} moments={[stepSession()]} date={DATE} onUpdateTodo={vi.fn()} onAddTodo={vi.fn(async () => undefined)} onDropTodo={vi.fn()} />
    </LanguageProvider>,
  );
}

/** The hand-drawn marks a finished timeline block carries. */
function marks(el: HTMLElement) {
  return {
    outline: within(el).queryAllByTestId('doodle-block-outline').length > 0,
    wobble: (within(el).queryAllByTestId('doodle-block-outline')[0]?.getAttribute('style') ?? '').includes('url(#doodle-block-wobble)'),
    hatch: within(el).queryAllByTestId('timeline-done-hatch').length > 0,
    doodle: el.querySelector('svg[data-testid="doodle-emoji"]') !== null,
  };
}

describe('timer-recorded timeline blocks are hand-drawn', () => {
  it('a step session inside its task block has the same markers as a normal finished block', () => {
    renderDay();
    const normal = screen.getByText('File taxes').closest('[data-plan-block="true"]') as HTMLElement;
    const segment = screen.getByTitle(/^Outline the chapters · /);
    expect(marks(normal)).toEqual({ outline: true, wobble: true, hatch: true, doodle: true });
    expect(marks(segment)).toEqual(marks(normal));
  });

  it('the session is not a flat translucent rectangle with a straight CSS ring', () => {
    renderDay();
    const segment = screen.getByTitle(/^Outline the chapters · /);
    expect(segment.style.boxShadow).toBe('');
    expect(segment.className).not.toMatch(/rounded-\[6px\]/);
    expect(segment.style.background).not.toMatch(/rgba|\/ ?0?\.\d/);
  });

  it('a standalone focus-session moment keeps the same markers', () => {
    render(
      <LanguageProvider>
        <PlanTimelineView todos={[]} moments={[{ ...stepSession(), id: 'm2', tags: ['focus-session', 'study'] } as Moment]} date={DATE} onUpdateTodo={vi.fn()} onAddTodo={vi.fn(async () => undefined)} onDropTodo={vi.fn()} />
      </LanguageProvider>,
    );
    const block = screen.getByText('Outline the chapters').closest('[data-plan-block="true"]') as HTMLElement;
    expect(marks(block)).toEqual({ outline: true, wobble: true, hatch: true, doodle: true });
  });
});
