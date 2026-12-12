import { cleanup, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// PlanTimelineView in jsdom. There is no layout engine, so we give the canvas a
// zero-origin rect and drive range selection with pointer events at a chosen
// clientY (px = minute * PX_PER_MIN, axis starts at 00:00).
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  return { supabase: createSupabaseMock().supabase };
});
const { authValue } = vi.hoisted(() => ({ authValue: { user: null, isDemo: true, authReady: true } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));

import { PlanTimelineView } from '@/components/views/PlanTimelineView';
import { PX_PER_MIN } from '@/components/views/planTimeline/planTimelinePrimitives';
import { LanguageProvider } from '@/hooks/useLanguage';
import type { Todo } from '@/hooks/useTodos';

// Fixed "now": 07:00 local on the viewed day, so later ranges are in the future.
const TODAY = '2026-06-10';
const NOW = new Date(`${TODAY}T07:00:00`);

function todo(over: Partial<Todo> = {}): Todo {
  return {
    id: 't1', title: 'Write report', date: TODAY, time_segment: 'anytime', progress: 0, is_completed: false,
    due_date: null, sort_order: 0, created_at: `${TODAY}T06:00:00.000Z`, timer_started_at: null, timer_ended_at: null,
    timer_seconds: 0, tags: [], plan_started_at: null, plan_ended_at: null, ...over,
  };
}

function setup(props: Partial<React.ComponentProps<typeof PlanTimelineView>> = {}) {
  const handlers = {
    onUpdateTodo: vi.fn(),
    onAddTodo: vi.fn(async () => undefined),
    onDropTodo: vi.fn(),
  };
  render(
    <LanguageProvider>
      <PlanTimelineView todos={[todo()]} moments={[]} date={TODAY} {...handlers} {...props} />
    </LanguageProvider>,
  );
  return handlers;
}

const canvas = () => screen.getByTitle('Drag on empty space to pick a time range');
const yFor = (hour: number) => Math.round(hour * 60 * PX_PER_MIN) + 1;

/** Pick a range by pressing on empty canvas at 14:00 and releasing without moving. */
function pickRangeAt(hour: number) {
  const y = yFor(hour);
  // jsdom has no PointerEvent, so the init dict is dropped: set the fields on the event itself.
  const fields = { clientY: y, clientX: 40, button: 0, pointerType: 'mouse', pointerId: 1 };
  fireEvent(canvas(), Object.assign(createEvent.pointerDown(canvas()), fields));
  fireEvent(window, Object.assign(createEvent.pointerUp(window), fields));
}

beforeEach(() => {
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

describe('PlanTimelineView planning a block', () => {
  it('shows the scheduled task block on the day', () => {
    setup({ todos: [todo({ plan_started_at: `${TODAY}T09:00:00`, plan_ended_at: `${TODAY}T10:00:00` })] });
    expect(screen.getByText('Write report')).toBeInTheDocument();
  });

  it('picking a free future range and naming it plans a block (plan times, not logged time)', async () => {
    const { onAddTodo } = setup();
    pickRangeAt(14);
    const input = await screen.findByPlaceholderText('Task name…');
    fireEvent.change(input, { target: { value: 'Deep work block' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => expect(onAddTodo).toHaveBeenCalledTimes(1));
    const [title, segment, options] = onAddTodo.mock.calls[0] as unknown as [string, string, Record<string, unknown>];
    expect(title).toBe('Deep work block');
    expect(segment).toBe('anytime');
    expect(Object.keys(options).sort()).toEqual(['plan_ended_at', 'plan_started_at']);
    const start = new Date(String(options.plan_started_at));
    const end = new Date(String(options.plan_ended_at));
    expect(start.getHours()).toBe(14);
    expect(end.getTime() - start.getTime()).toBeGreaterThan(0);
    // The creation card closes after committing.
    await waitFor(() => expect(screen.queryByPlaceholderText('Task name…')).not.toBeInTheDocument());
  });

  it('picking a range already behind "now" logs what happened (completed, with logged time)', async () => {
    const { onAddTodo } = setup({ todos: [] });
    pickRangeAt(3);
    const input = await screen.findByPlaceholderText('What happened then?');
    fireEvent.change(input, { target: { value: 'Late night reading' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(onAddTodo).toHaveBeenCalledTimes(1));
    const options = (onAddTodo.mock.calls[0] as unknown as [string, string, Record<string, unknown>])[2];
    expect(options).toMatchObject({ is_completed: true, progress: 100 });
    expect(options).toHaveProperty('timer_started_at');
    expect(options).not.toHaveProperty('plan_started_at');
  });

  it('does not add a block with an empty title', async () => {
    const { onAddTodo } = setup();
    pickRangeAt(14);
    const input = await screen.findByPlaceholderText('Task name…');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onAddTodo).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
  });

  it('Escape dismisses the creation card without adding', async () => {
    const { onAddTodo } = setup();
    pickRangeAt(14);
    const input = await screen.findByPlaceholderText('Task name…');
    fireEvent.change(input, { target: { value: 'Never mind' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByPlaceholderText('Task name…')).not.toBeInTheDocument());
    expect(onAddTodo).not.toHaveBeenCalled();
  });

  it('dropping a task from the list onto the timeline schedules it at the dropped time', () => {
    const { onDropTodo } = setup();
    const data: Record<string, string> = { 'text/plain': 't1' };
    const dataTransfer = { getData: (k: string) => data[k] ?? '', setData: vi.fn(), dropEffect: 'move' };
    // No DragEvent in jsdom: put coordinates and dataTransfer on the event itself.
    const fields = { clientY: yFor(15), clientX: 40, dataTransfer };
    fireEvent(canvas(), Object.assign(createEvent.dragOver(canvas()), fields));
    fireEvent(canvas(), Object.assign(createEvent.drop(canvas()), fields));
    expect(onDropTodo).toHaveBeenCalledTimes(1);
    const [id, startMin] = onDropTodo.mock.calls[0] as unknown as [string, number];
    expect(id).toBe('t1');
    expect(Math.floor(startMin / 60)).toBe(15);
  });

  // KNOWN BUG (reported, not fixed here): confirmSlotCreate decides "past" from
  // nowMin, which is END_TOTAL_MIN on any day that is not today. So planning a
  // block on TOMORROW's timeline (the card even says "Task name…") writes
  // timer_* + is_completed instead of plan_*: it logs the task as already done.
  // `it.fails` passes while the bug exists and starts failing once it is fixed,
  // at which point change it to a plain `it`.
  it.fails('planning a block on a future day writes plan times, not a completed log', async () => {
    cleanup();
    const { onAddTodo } = setup({ todos: [], date: '2026-06-11' });
    pickRangeAt(14);
    const input = await screen.findByPlaceholderText('Task name…');
    fireEvent.change(input, { target: { value: 'Tomorrow focus' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(onAddTodo).toHaveBeenCalledTimes(1));
    const options = (onAddTodo.mock.calls[0] as unknown as [string, string, Record<string, unknown>])[2];
    expect(options).toHaveProperty('plan_started_at');
    expect(options).not.toHaveProperty('is_completed');
  });
});
