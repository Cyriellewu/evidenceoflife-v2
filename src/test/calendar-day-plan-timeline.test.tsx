import { cleanup, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Calendar › Day renders the Plan timeline (pm audit #7) in calendar mode: the
// same blocks, no Rest / auto-plan / timer, a tap opens the Calendar event card,
// and picking a range creates an event through the Calendar's own handler.
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  return { supabase: createSupabaseMock().supabase };
});
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null, isDemo: true, authReady: true }) }));
const { history } = vi.hoisted(() => ({ history: vi.fn() }));
vi.mock('@/hooks/useSchedulingHistory', () => ({
  useSchedulingHistory: (enabled?: boolean) => {
    history(enabled);
    return { durations: [], profile: { preferredSegmentByWorkType: {}, sampleCount: 0 } };
  },
}));

import { DayView } from '@/components/Calendar/DayView';
import { PX_PER_MIN } from '@/components/views/planTimeline/planTimelinePrimitives';
import { LanguageProvider } from '@/hooks/useLanguage';
import type { ImportedEvent } from '@/hooks/useImportedEvents';
import type { Todo } from '@/hooks/useTodos';
import { PlanTimelineView } from '@/components/views/PlanTimelineView';

const DAY = '2026-06-10';
const NOW = new Date(`${DAY}T07:00:00`);
const ev = (over: Partial<ImportedEvent> = {}) => ({
  id: 'ev1', title: 'Standup', description: 'Room 4', start_time: `${DAY}T09:30:00`, end_time: `${DAY}T10:15:00`,
  timer_started_at: null, timer_ended_at: null, timer_seconds: null, location: 'Office', source_file: 'x',
  import_batch_id: 'b', is_completed: false, created_at: `${DAY}T00:00:00`, ...over,
}) as ImportedEvent;

const todo = (over: Partial<Todo>): Todo => ({
  id: 't1', title: 'Write report', date: DAY, time_segment: 'anytime', progress: 0, is_completed: false,
  due_date: null, sort_order: 0, created_at: `${DAY}T05:00:00.000Z`, timer_started_at: null, timer_ended_at: null,
  timer_seconds: 0, tags: [], plan_started_at: null, plan_ended_at: null, ...over,
} as Todo);
// Planned 06:00–06:45, started 06:30 (a "30m later" drift on Plan), plus a plan-only task later.
const plannedVsActual = [
  todo({ id: 'late', title: 'Late start', plan_started_at: `${DAY}T06:00:00`, plan_ended_at: `${DAY}T06:45:00`, timer_started_at: `${DAY}T06:30:00`, timer_ended_at: `${DAY}T06:55:00`, timer_seconds: 1500, is_completed: true, progress: 100 }),
  todo({ id: 'later', title: 'Planned only', plan_started_at: `${DAY}T15:00:00`, plan_ended_at: `${DAY}T16:00:00`, progress: 40 }),
];

function setup(importedEvents: ImportedEvent[] = [ev()], todos: Todo[] = []) {
  const onAddEvent = vi.fn();
  const utils = render(
    <LanguageProvider>
      <DayView date={new Date(2026, 5, 10)} dayRecords={new Map()} todos={todos} importedEvents={importedEvents} onAddEvent={onAddEvent} />
    </LanguageProvider>,
  );
  return { onAddEvent, ...utils };
}
const canvas = () => screen.getByTitle('Drag on empty space to pick a time range');

beforeEach(() => {
  history.mockClear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  localStorage.setItem('app-language', 'en');
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
    { x: 0, y: 0, left: 0, top: 0, right: 400, bottom: 2000, width: 400, height: 2000, toJSON: () => ({}) } as DOMRect,
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Calendar › Day is the Plan timeline', () => {
  it('renders Plan timeline blocks, with no Rest, auto-plan, timer or empty-state card', () => {
    const { container } = setup();
    expect(screen.getByTestId('calendar-day-timeline').querySelector('[data-plan-timeline="true"]')).not.toBeNull();
    expect(container.querySelector('[data-plan-block="true"]')).toHaveTextContent('Standup');
    expect(screen.queryByText('Rest')).toBeNull();
    expect(screen.queryByTestId('auto-plan-button')).toBeNull();
    expect(screen.queryByTitle(/focus timer|Resume/i)).toBeNull();
    expect(screen.queryByText('Drag a task here to schedule it')).toBeNull();
  });

  it('a tap on a block opens the Calendar event card for that event', () => {
    const { container } = setup();
    fireEvent.click(container.querySelector('[data-plan-block="true"]')!);
    const card = screen.getByTestId('event-detail-popup');
    expect(card).toHaveTextContent('Standup');
    expect(card).toHaveTextContent('Office');
    expect(screen.queryByTestId('timeline-entry-editor')).toBeNull();
  });

  it('picking a range and naming it creates an event, not a task', async () => {
    const { onAddEvent } = setup([]);
    const y = Math.round(14 * 60 * PX_PER_MIN) + 1;
    const fields = { clientY: y, clientX: 40, button: 0, pointerType: 'mouse', pointerId: 1 };
    fireEvent(canvas(), Object.assign(createEvent.pointerDown(canvas()), fields));
    fireEvent(window, Object.assign(createEvent.pointerUp(window), fields));
    const input = await screen.findByPlaceholderText('Event title…');
    fireEvent.change(input, { target: { value: 'Dentist' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(onAddEvent).toHaveBeenCalledTimes(1));
    const [, sh, , eh, , title] = onAddEvent.mock.calls[0];
    expect(sh).toBe(14);
    expect(eh).toBeGreaterThanOrEqual(14);
    expect(title).toBe('Dentist');
  });

  it('a touch tap on empty time creates nothing', () => {
    const { onAddEvent } = setup([]);
    const fields = { clientY: 600, clientX: 40, pointerType: 'touch', pointerId: 2 };
    fireEvent(canvas(), Object.assign(createEvent.pointerDown(canvas()), fields));
    fireEvent(window, Object.assign(createEvent.pointerUp(window), fields));
    expect(screen.queryByPlaceholderText('Event title…')).toBeNull();
    expect(onAddEvent).not.toHaveBeenCalled();
  });

  it('opens with the first entry\'s hour at the top', async () => {
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get() { return 600; } });
    try {
      const { container } = setup();
      const scroller = container.querySelector('.scrollbar-slim') as HTMLElement;
      await waitFor(() => expect(scroller.scrollTop).toBe(Math.round(9 * 60 * PX_PER_MIN - 12)));
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'clientHeight');
    }
  });

  it('shows no planned-vs-actual: no dashed plan ghosts, "later" chips, gap labels, progress or "left today"', () => {
    const { container } = setup([ev()], plannedVsActual);
    const blocks = container.querySelectorAll('[data-plan-block="true"]');
    expect(blocks.length).toBeGreaterThanOrEqual(3);
    expect(container.querySelector('[data-plan-block="true"] [data-dashed="true"]')).toBeNull();
    expect(screen.queryByTestId('timeline-delta-chip')).toBeNull();
    expect(screen.queryByText(/later|earlier|晚了|早了/)).toBeNull();
    expect(screen.queryByText('left today')).toBeNull();
    expect(screen.queryByText('40%')).toBeNull();
    expect(screen.getByText('Planned only')).toBeInTheDocument();
  });

  it('Plan keeps its dashed plan frame for the same day (unchanged)', () => {
    const { container } = render(
      <LanguageProvider>
        <PlanTimelineView todos={plannedVsActual} moments={[]} date={DAY} onUpdateTodo={vi.fn()} onAddTodo={vi.fn(async () => undefined)} />
      </LanguageProvider>,
    );
    expect(container.querySelector('[data-plan-block="true"] [data-dashed="true"]')).not.toBeNull();
  });

  it('turns off the scheduling-history query (auto-plan is off here)', () => {
    setup();
    expect(history).toHaveBeenCalled();
    expect(history.mock.calls.every(([enabled]) => enabled === false)).toBe(true);
  });
});
