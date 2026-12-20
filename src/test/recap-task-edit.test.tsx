import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Owner: every item on the Recap timeline is edited the same way. A task done from
// Tasks opens the same editor as a moment (title, note, start/end time, tags,
// delete) and saves back to its task row.
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  const mock = createSupabaseMock();
  return { supabase: { ...mock.supabase, storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: { message: 'offline' } }) }) } } };
});
// Stable identity: hooks key effects on `user`; a fresh object per render would loop.
const { authValue } = vi.hoisted(() => ({ authValue: { user: { id: 'demo-user' }, isDemo: true, authReady: true } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));
vi.mock('@/lib/geolocation', () => ({ getGeoPosition: vi.fn(async () => ({ lat: 40.8, lng: -73.96 })), classifyGeoError: () => 'other' }));
vi.mock('@/lib/geoClient', () => ({ reversePlace: vi.fn(async () => null) }));
vi.mock('@/components/views/DayRouteSheet', () => ({ DayRouteCard: () => null }));

import { TodayView } from '@/components/views/TodayView';
import { LanguageProvider } from '@/hooks/useLanguage';
import type { Todo } from '@/hooks/useTodos';
import type { Moment } from '@/types';
import { buildTodoEditPatch, todoEditSpan } from '@/components/views/today/todoEdit';

const DATE = '2026-06-10';
const at = (hhmm: string) => new Date(`${DATE}T${hhmm}:00`).toISOString();

const timedTodo: Todo = {
  id: 't-timed', title: 'Write report', date: DATE, time_segment: 'morning', progress: 100,
  is_completed: true, due_date: null, sort_order: 0, created_at: at('07:00'),
  timer_started_at: at('09:00'), timer_ended_at: at('10:00'), timer_seconds: 3600,
  tags: [], plan_started_at: null, plan_ended_at: null, note: null,
};

const moment: Moment = {
  id: 'm-1', text: 'Coffee', emoji: '☕', photos: [], tags: [], date: DATE,
  createdAt: at('11:00'), timer_started_at: at('11:00'), timer_ended_at: at('11:20'), timer_seconds: 1200,
} as unknown as Moment;

const MOMENTS = [moment];
const getMoments = () => MOMENTS;
afterEach(cleanup);

function renderRecap(todos: Todo[] = [timedTodo]) {
  const onUpdateTodo = vi.fn();
  const onDeleteTodo = vi.fn();
  const onEditMoment = vi.fn();
  render(
    <LanguageProvider>
      <TodayView
        selectedDate={new Date(`${DATE}T15:00:00`)}
        onSelectedDateChange={vi.fn()}
        getMomentsForDate={getMoments}
        todayMode="recap"
        historyMoments={MOMENTS}
        allMoments={MOMENTS}
        completedTodos={todos}
        allTodos={todos}
        onAddMoment={vi.fn(async () => undefined)}
        onEditMoment={onEditMoment}
        onDeleteMoment={vi.fn()}
        onUpdateTodo={onUpdateTodo}
        onDeleteTodo={onDeleteTodo}
      />
    </LanguageProvider>,
  );
  return { onUpdateTodo, onDeleteTodo, onEditMoment };
}

describe('Recap: a task opens the same editor as a moment', () => {
  it('shows title, note, start and end time and delete for a task, like a moment', async () => {
    renderRecap();
    fireEvent.click(screen.getAllByText('Write report')[0]);
    const title = await screen.findByTestId('recap-todo-edit-text');
    expect((title as HTMLTextAreaElement).value).toBe('Write report');
    expect(screen.getByTestId('recap-todo-note-input')).toBeTruthy();
    expect((screen.getByLabelText('Start time') as HTMLInputElement).value).toBe('09:00');
    expect((screen.getByLabelText('End time') as HTMLInputElement).value).toBe('10:00');
    expect(screen.getByTestId('entry-edit-delete')).toBeTruthy();
    // Close it and open the moment: the same core controls are there.
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getAllByText('Coffee')[0]);
    await screen.findByTestId('moment-edit-text');
    expect(screen.getByTestId('moment-edit-note')).toBeTruthy();
    expect(screen.getByLabelText('Start time')).toBeTruthy();
    expect(screen.getByLabelText('End time')).toBeTruthy();
    expect(screen.getByTestId('entry-edit-delete')).toBeTruthy();
  });

  it('saves title, note and a new time range back to the task row', async () => {
    const { onUpdateTodo, onEditMoment } = renderRecap();
    fireEvent.click(screen.getAllByText('Write report')[0]);
    const title = await screen.findByTestId('recap-todo-edit-text');
    fireEvent.change(title, { target: { value: 'Write the report' } });
    fireEvent.change(screen.getByTestId('recap-todo-note-input'), { target: { value: 'first draft' } });
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '09:30' } });
    fireEvent.change(screen.getByLabelText('End time'), { target: { value: '11:00' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save' })); });
    expect(onUpdateTodo).toHaveBeenCalledTimes(1);
    expect(onUpdateTodo).toHaveBeenCalledWith('t-timed', {
      title: 'Write the report',
      note: 'first draft',
      timer_started_at: at('09:30'),
      timer_ended_at: at('11:00'),
      timer_seconds: 90 * 60,
    });
    expect(onEditMoment).not.toHaveBeenCalled();
    expect(screen.queryByTestId('recap-todo-edit-text')).toBeNull();
  });

  it('deletes the task from the editor', async () => {
    const { onDeleteTodo, onUpdateTodo } = renderRecap();
    fireEvent.click(screen.getAllByText('Write report')[0]);
    await screen.findByTestId('recap-todo-edit-text');
    fireEvent.click(screen.getByTestId('entry-edit-delete'));
    expect(onDeleteTodo).toHaveBeenCalledWith('t-timed');
    expect(onUpdateTodo).not.toHaveBeenCalled();
  });

  it('cancel writes nothing', async () => {
    const { onUpdateTodo } = renderRecap();
    fireEvent.click(screen.getAllByText('Write report')[0]);
    const title = await screen.findByTestId('recap-todo-edit-text');
    fireEvent.change(title, { target: { value: 'Something else' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onUpdateTodo).not.toHaveBeenCalled();
  });

  it('a task has no place or photo buttons (the todos row has no place columns)', async () => {
    renderRecap();
    fireEvent.click(screen.getAllByText('Write report')[0]);
    const title = await screen.findByTestId('recap-todo-edit-text');
    const editor = title.closest('[data-edit-popover="true"]') as HTMLElement;
    expect(within(editor).queryByTestId('moment-edit-photo')).toBeNull();
    expect(within(editor).queryByRole('button', { name: 'Place' })).toBeNull();
  });
});

describe('todoEdit helpers', () => {
  it('a planned-only task edits its plan range', () => {
    const planned: Todo = { ...timedTodo, is_completed: false, timer_started_at: null, timer_ended_at: null, timer_seconds: 0, plan_started_at: at('14:00'), plan_ended_at: at('15:00') };
    const span = todoEditSpan(planned, new Date(at('14:00')));
    expect(span).toEqual({ start: '14:00', end: '15:00' });
    expect(buildTodoEditPatch(planned, { title: planned.title, note: '', tags: [], start: '14:30', end: '15:30' }, span))
      .toEqual({ plan_started_at: at('14:30'), plan_ended_at: at('15:30') });
  });

  it('a running timer shows no time to edit', () => {
    const running: Todo = { ...timedTodo, is_completed: false, timer_ended_at: null };
    expect(todoEditSpan(running, new Date(at('09:00'))).start).toBeNull();
  });

  it('a ticked-off task with no times keeps a closed span when only the start is set', () => {
    const ticked: Todo = { ...timedTodo, timer_started_at: null, timer_ended_at: null, timer_seconds: 0 };
    const span = todoEditSpan(ticked, new Date(at('12:00')));
    expect(span).toEqual({ start: '12:00', end: '' });
    expect(buildTodoEditPatch(ticked, { title: ticked.title, note: '', tags: [], start: '12:15', end: '' }, span))
      .toEqual({ timer_started_at: at('12:15'), timer_ended_at: at('12:15'), timer_seconds: 0 });
  });

  it('nothing changed → no patch', () => {
    const span = todoEditSpan(timedTodo, new Date(at('09:00')));
    expect(buildTodoEditPatch(timedTodo, { title: 'Write report', note: '', tags: [], start: span.start, end: span.end }, span)).toBeNull();
  });
});
