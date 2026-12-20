import { cleanup, createEvent, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Owner: every item on the timeline is edited the same way. On the Plan
// timeline, tapping a Recap moment block or a task block opens the same editor
// as the Recap (title, note, start/end time, category, tags, delete; place and
// photos for moments only). Moment blocks drag like task blocks; read-only
// calendar events say so.
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  return { supabase: createSupabaseMock().supabase };
});
const { authValue } = vi.hoisted(() => ({ authValue: { user: null, isDemo: true, authReady: true } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));
vi.mock('@/components/StorageImage', () => ({
  StorageImage: ({ src, alt }: { src: string; alt?: string }) => <img data-testid="storage-img" src={src} alt={alt ?? ''} />,
}));

import { PlanTimelineView } from '@/components/views/PlanTimelineView';
import { PX_PER_MIN } from '@/components/views/planTimeline/planTimelinePrimitives';
import { LanguageProvider } from '@/hooks/useLanguage';
import type { Moment } from '@/types';
import type { Todo } from '@/hooks/useTodos';
import type { ImportedEvent } from '@/hooks/useImportedEvents';

const TODAY = '2026-06-10';
const at = (hhmm: string) => new Date(`${TODAY}T${hhmm}:00`).toISOString();

function moment(over: Partial<Moment> = {}): Moment {
  return {
    id: 'm1', date: TODAY, text: 'Stopped by the bakery', photos: [], tags: [], createdAt: at('09:00'),
    timer_started_at: at('09:00'), timer_ended_at: at('09:45'), timer_seconds: 2700, ...over,
  } as Moment;
}

function todo(over: Partial<Todo> = {}): Todo {
  return {
    id: 't1', title: 'Write report', date: TODAY, time_segment: 'anytime', progress: 100, is_completed: true,
    due_date: null, sort_order: 0, created_at: at('06:00'), timer_started_at: at('09:00'), timer_ended_at: at('10:00'),
    timer_seconds: 3600, tags: [], plan_started_at: null, plan_ended_at: null, note: null, ...over,
  };
}

function setup({ moments = [], todos = [], importedEvents = [] }: { moments?: Moment[]; todos?: Todo[]; importedEvents?: ImportedEvent[] }) {
  const handlers = { onUpdateTodo: vi.fn(), onUpdateMoment: vi.fn(), onDeleteMoment: vi.fn(), onDeleteTodo: vi.fn() };
  render(
    <LanguageProvider>
      <PlanTimelineView
        todos={todos} moments={moments} importedEvents={importedEvents} date={TODAY}
        onAddTodo={vi.fn(async () => undefined)} onDropTodo={vi.fn()}
        {...handlers}
      />
    </LanguageProvider>,
  );
  return handlers;
}

const firstBlock = () => document.querySelector('[data-plan-block="true"]') as HTMLElement;
const editor = () => screen.getByTestId('timeline-entry-editor');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(new Date(`${TODAY}T12:00:00`));
  localStorage.setItem('app-language', 'en');
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Plan timeline: one editor for moments and tasks', () => {
  it('tapping a moment opens the shared editor with its time, place and photos (not the photo viewer)', () => {
    setup({ moments: [moment({ photos: ['https://example.test/a.jpg'], location: { name: 'Corner Bakery', lat: 1, lng: 2, category: 'other' } })] });
    fireEvent.click(firstBlock());
    const box = editor();
    expect((within(box).getByTestId('moment-edit-text') as HTMLTextAreaElement).value).toBe('Stopped by the bakery');
    expect((within(box).getByLabelText('Start time') as HTMLInputElement).value).toBe('09:00');
    expect((within(box).getByLabelText('End time') as HTMLInputElement).value).toBe('09:45');
    expect(within(box).getByText('Corner Bakery')).toBeTruthy();
    expect(within(box).getByTestId('moment-edit-photo')).toBeTruthy();
    expect(within(box).getByTestId('entry-edit-category')).toBeTruthy();
    expect(within(box).getByTestId('entry-edit-delete')).toBeTruthy();
    expect(screen.queryByTestId('photo-lightbox')).toBeNull();
    expect(screen.queryByTestId('event-detail-popup')).toBeNull();
  });

  it('saves a moment\'s new title, note and time through onUpdateMoment', () => {
    const { onUpdateMoment } = setup({ moments: [moment()] });
    fireEvent.click(firstBlock());
    fireEvent.change(screen.getByTestId('moment-edit-text'), { target: { value: 'Bakery run' } });
    fireEvent.change(screen.getByTestId('moment-edit-note'), { target: { value: 'still warm' } });
    fireEvent.change(screen.getByLabelText('End time'), { target: { value: '10:15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onUpdateMoment).toHaveBeenCalledTimes(1);
    const [id, patch] = onUpdateMoment.mock.calls[0];
    expect(id).toBe('m1');
    expect(patch).toMatchObject({
      text: 'Bakery run\n---DETAIL---\nstill warm',
      timer_started_at: at('09:00'),
      timer_ended_at: at('10:15'),
      timer_seconds: 75 * 60,
    });
    expect(screen.queryByTestId('timeline-entry-editor')).toBeNull();
  });

  it('tapping a task opens the same editor (title, note, time, category, delete; no place or photos)', () => {
    setup({ todos: [todo()] });
    fireEvent.click(firstBlock());
    const box = editor();
    expect((within(box).getByTestId('recap-todo-edit-text') as HTMLTextAreaElement).value).toBe('Write report');
    expect(within(box).getByTestId('recap-todo-note-input')).toBeTruthy();
    expect((within(box).getByLabelText('Start time') as HTMLInputElement).value).toBe('09:00');
    expect((within(box).getByLabelText('End time') as HTMLInputElement).value).toBe('10:00');
    expect(within(box).getByTestId('entry-edit-category')).toBeTruthy();
    expect(within(box).getByTestId('entry-edit-delete')).toBeTruthy();
    expect(within(box).queryByTestId('moment-edit-photo')).toBeNull();
    expect(within(box).queryByRole('button', { name: 'Place' })).toBeNull();
  });

  it('saves a task\'s title, note and time back to the task row', () => {
    const { onUpdateTodo } = setup({ todos: [todo()] });
    fireEvent.click(firstBlock());
    fireEvent.change(screen.getByTestId('recap-todo-edit-text'), { target: { value: 'Write the report' } });
    fireEvent.change(screen.getByTestId('recap-todo-note-input'), { target: { value: 'draft 1' } });
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '09:30' } });
    fireEvent.change(screen.getByLabelText('End time'), { target: { value: '11:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onUpdateTodo).toHaveBeenCalledWith('t1', {
      title: 'Write the report',
      note: 'draft 1',
      timer_started_at: at('09:30'),
      timer_ended_at: at('11:00'),
      timer_seconds: 90 * 60,
    });
  });

  it('delete in the editor removes a task or a moment', () => {
    const { onDeleteTodo } = setup({ todos: [todo()] });
    fireEvent.click(firstBlock());
    fireEvent.click(screen.getByTestId('entry-edit-delete'));
    expect(onDeleteTodo).toHaveBeenCalledWith('t1');
    cleanup();
    const { onDeleteMoment } = setup({ moments: [moment()] });
    fireEvent.click(firstBlock());
    fireEvent.click(screen.getByTestId('entry-edit-delete'));
    expect(onDeleteMoment).toHaveBeenCalledWith('m1');
  });

  it('the task toolbar has no Rename button (the editor covers it); timer and back-to-list stay', () => {
    setup({ todos: [todo({ is_completed: false, progress: 0, timer_started_at: null, timer_ended_at: null, timer_seconds: 0, plan_started_at: at('09:00'), plan_ended_at: at('10:00') })] });
    expect(within(firstBlock()).queryByRole('button', { name: 'Rename' })).toBeNull();
  });
});

describe('Plan timeline: moment drag and read-only events', () => {
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
      { x: 0, y: 0, left: 0, top: 0, right: 400, bottom: 4000, width: 400, height: 4000, toJSON: () => ({}) } as DOMRect,
    );
  });
  const y = (min: number) => Math.round(min * PX_PER_MIN) + 1;
  const pointer = (type: 'pointerDown' | 'pointerMove' | 'pointerUp', target: Element | Window, clientY: number) => {
    const fields = { clientY, clientX: 60, button: 0, pointerType: 'mouse', pointerId: 7 };
    fireEvent(target, Object.assign(createEvent[type](target), fields));
  };

  it('dragging a moment block moves its span through onUpdateMoment', () => {
    const { onUpdateMoment } = setup({ moments: [moment()] });
    pointer('pointerDown', firstBlock(), y(9 * 60 + 10));
    pointer('pointerMove', window, y(10 * 60 + 10));
    pointer('pointerUp', window, y(10 * 60 + 10));
    expect(onUpdateMoment).toHaveBeenCalledTimes(1);
    const [id, patch] = onUpdateMoment.mock.calls[0] as [string, { timer_started_at: string; timer_ended_at: string }];
    expect(id).toBe('m1');
    expect(new Date(patch.timer_started_at).getHours()).toBe(10);
    expect(new Date(patch.timer_ended_at).getHours()).toBe(10);
    expect(new Date(patch.timer_ended_at).getMinutes()).toBe(45);
  });

  it('a press that does not move a moment writes nothing', () => {
    const { onUpdateMoment } = setup({ moments: [moment()] });
    pointer('pointerDown', firstBlock(), y(9 * 60 + 10));
    pointer('pointerUp', window, y(9 * 60 + 10));
    expect(onUpdateMoment).not.toHaveBeenCalled();
  });

  it('an imported calendar event that cannot be edited is marked read-only', () => {
    const ev = {
      id: 'ics1', user_id: 'u', title: 'Lecture', start_time: at('14:00'), end_time: at('15:00'),
      location: null, description: null, source_file: 'school.ics', is_completed: false, created_at: at('06:00'),
      timer_started_at: null, timer_ended_at: null, timer_seconds: 0,
    } as unknown as ImportedEvent;
    setup({ importedEvents: [ev] });
    expect(within(firstBlock()).getByTestId('readonly-event-mark').getAttribute('aria-label')).toBe('Read-only');
  });
});
