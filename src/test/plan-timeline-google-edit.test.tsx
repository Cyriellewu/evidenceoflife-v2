import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Google Calendar blocks on the Plan timeline: only safe-to-PATCH events can be
// dragged, resized, renamed or deleted; everything else stays a read-only mirror.
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  return { supabase: createSupabaseMock().supabase };
});
const { authValue } = vi.hoisted(() => ({ authValue: { user: null, isDemo: true, authReady: true } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));

import { PlanTimelineView } from '@/components/views/PlanTimelineView';
import { PX_PER_MIN } from '@/components/views/planTimeline/planTimelinePrimitives';
import { LanguageProvider } from '@/hooks/useLanguage';
import { mapGoogleEventsToImported, type GoogleCalendarEventLike } from '@/lib/googleCalendarTimeline';

const DAY = '2026-06-10';
const at = (h: number, m = 0) => new Date(2026, 5, 10, h, m).toISOString();
const g = (over: Partial<GoogleCalendarEventLike> = {}): GoogleCalendarEventLike => ({
  id: 'e1', title: 'Standup', start: at(11), end: at(12), allDay: false, etag: '"v1"', ...over,
});

function setup(event: GoogleCalendarEventLike) {
  const onUpdateGoogleEvent = vi.fn(async () => true);
  const onDeleteGoogleEvent = vi.fn(async () => true);
  render(
    <LanguageProvider>
      <PlanTimelineView
        todos={[]} moments={[]} date={DAY}
        importedEvents={mapGoogleEventsToImported([event], DAY)}
        onUpdateTodo={vi.fn()} onAddTodo={vi.fn(async () => undefined)} onDropTodo={vi.fn()}
        onUpdateGoogleEvent={onUpdateGoogleEvent} onDeleteGoogleEvent={onDeleteGoogleEvent}
      />
    </LanguageProvider>,
  );
  return { onUpdateGoogleEvent, onDeleteGoogleEvent };
}

const y = (min: number) => Math.round(min * PX_PER_MIN) + 1;
const block = () => document.querySelector('[data-plan-block="true"]') as HTMLElement;

function pointer(type: 'pointerDown' | 'pointerMove' | 'pointerUp', target: Element | Window, clientY: number) {
  const fields = { clientY, clientX: 60, button: 0, pointerType: 'mouse', pointerId: 7 };
  fireEvent(target, Object.assign(createEvent[type](target), fields));
}

function drag(from: number, to: number) {
  pointer('pointerDown', block(), y(from));
  pointer('pointerMove', window, y(to));
  pointer('pointerUp', window, y(to));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(new Date(`${DAY}T07:00:00`));
  localStorage.setItem('app-language', 'en');
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
    { x: 0, y: 0, left: 0, top: 0, right: 400, bottom: 4000, width: 400, height: 4000, toJSON: () => ({}) } as DOMRect,
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('editable Google block', () => {
  it('moving it across the 12:00 Morning/Afternoon boundary sends the new start and end', () => {
    const { onUpdateGoogleEvent } = setup(g());
    drag(11 * 60 + 20, 12 * 60 + 20);
    expect(onUpdateGoogleEvent).toHaveBeenCalledTimes(1);
    const [id, patch] = onUpdateGoogleEvent.mock.calls[0] as unknown as [string, { start: string; end: string }];
    expect(id).toBe('e1');
    const start = new Date(patch.start);
    const end = new Date(patch.end);
    expect([start.getHours(), start.getMinutes()]).toEqual([12, 0]);
    expect([end.getHours(), end.getMinutes()]).toEqual([13, 0]);
  });

  it('resizing the bottom edge sends the new end only through start/end', () => {
    const { onUpdateGoogleEvent } = setup(g());
    const strip = block().querySelector('.cursor-s-resize > div') as HTMLElement;
    pointer('pointerDown', strip, y(12 * 60) - 4);
    pointer('pointerMove', window, y(12 * 60 + 30) - 4);
    pointer('pointerUp', window, y(12 * 60 + 30) - 4);
    const [, patch] = onUpdateGoogleEvent.mock.calls[0] as unknown as [string, { start: string; end: string }];
    expect(new Date(patch.start).getHours()).toBe(11);
    const end = new Date(patch.end);
    expect([end.getHours(), end.getMinutes()]).toEqual([12, 30]);
  });

  it('offers rename and delete', () => {
    setup(g());
    expect(document.querySelector('[aria-label="Rename"]')).not.toBeNull();
    expect(document.querySelector('[aria-label="Delete from Google Calendar"]')).not.toBeNull();
  });

  it('rename sends only the new title', () => {
    const { onUpdateGoogleEvent } = setup(g());
    fireEvent.click(document.querySelector('[aria-label="Rename"]') as HTMLElement);
    const input = block().querySelector('input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Planning' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onUpdateGoogleEvent).toHaveBeenCalledWith('e1', { title: 'Planning' });
  });

  it('delete asks for confirmation before calling Google', () => {
    const { onDeleteGoogleEvent } = setup(g());
    fireEvent.click(document.querySelector('[aria-label="Delete from Google Calendar"]') as HTMLElement);
    expect(onDeleteGoogleEvent).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onDeleteGoogleEvent).toHaveBeenCalledWith('e1');
  });
});

describe.each([
  ['recurring', g({ recurringEventId: 'series' })],
  ['etag-less', g({ etag: undefined })],
  ['guest-owned', g({ hasAttendees: true, organizerSelf: false })],
])('%s Google block', (_name, event) => {
  it('cannot be dragged or resized, and has no rename or delete', () => {
    const { onUpdateGoogleEvent, onDeleteGoogleEvent } = setup(event);
    expect(block()).not.toBeNull();
    expect(block().querySelector('.cursor-s-resize')).toBeNull();
    expect(block().querySelector('.cursor-n-resize')).toBeNull();
    expect(block().className).not.toContain('cursor-grab');
    drag(11 * 60 + 20, 12 * 60 + 20);
    expect(onUpdateGoogleEvent).not.toHaveBeenCalled();
    expect(document.querySelector('[aria-label="Rename"]')).toBeNull();
    expect(document.querySelector('[aria-label="Delete from Google Calendar"]')).toBeNull();
    expect(onDeleteGoogleEvent).not.toHaveBeenCalled();
  });
});
