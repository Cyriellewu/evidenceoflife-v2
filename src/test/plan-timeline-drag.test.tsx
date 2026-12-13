import { act, cleanup, createEvent, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Dragging a Plan timeline block to move it, and dragging its edge to resize.
// Mouse acts at once; touch needs a press-and-hold (a plain swipe scrolls the
// day) while the thin resize strips take the finger immediately.
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  return { supabase: createSupabaseMock().supabase };
});
const { authValue } = vi.hoisted(() => ({ authValue: { user: null, isDemo: true, authReady: true } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));

import { PlanTimelineView } from '@/components/views/PlanTimelineView';
import { LONG_PRESS_MS } from '@/components/views/planTimeline/planTimelineConstants';
import { PX_PER_MIN } from '@/components/views/planTimeline/planTimelinePrimitives';
import { LanguageProvider } from '@/hooks/useLanguage';
import type { Todo } from '@/hooks/useTodos';

const TODAY = '2026-06-10';
const NOW = new Date(`${TODAY}T07:00:00`);

function todo(over: Partial<Todo> = {}): Todo {
  return {
    id: 't1', title: 'Write report', date: TODAY, time_segment: 'anytime', progress: 0, is_completed: false,
    due_date: null, sort_order: 0, created_at: `${TODAY}T06:00:00.000Z`, timer_started_at: null, timer_ended_at: null,
    timer_seconds: 0, tags: [], plan_started_at: `${TODAY}T09:00:00`, plan_ended_at: `${TODAY}T10:00:00`, ...over,
  };
}

function setup() {
  const onUpdateTodo = vi.fn();
  const view = render(
    <LanguageProvider>
      <PlanTimelineView todos={[todo()]} moments={[]} date={TODAY} onUpdateTodo={onUpdateTodo} onAddTodo={vi.fn(async () => undefined)} onDropTodo={vi.fn()} />
    </LanguageProvider>,
  );
  return { onUpdateTodo, view };
}

const y = (min: number) => Math.round(min * PX_PER_MIN) + 1;
const block = () => document.querySelector('[data-plan-block="true"]') as HTMLElement;

function pointer(type: 'pointerDown' | 'pointerMove' | 'pointerUp', target: Element | Window, clientY: number, pointerType: 'mouse' | 'touch') {
  // jsdom has no PointerEvent, so the init dict is dropped: set the fields on the event itself.
  const fields = { clientY, clientX: 60, button: 0, pointerType, pointerId: 7 };
  fireEvent(target, Object.assign(createEvent[type](target), fields));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(NOW);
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

const startOf = (call: unknown[]) => new Date(String((call[1] as Record<string, unknown>).plan_started_at));
const endOf = (call: unknown[]) => new Date(String((call[1] as Record<string, unknown>).plan_ended_at));

describe('Plan timeline block drag', () => {
  it('a mouse drag moves the block to the new time', () => {
    const { onUpdateTodo } = setup();
    pointer('pointerDown', block(), y(9 * 60 + 20), 'mouse');
    pointer('pointerMove', window, y(10 * 60 + 20), 'mouse');
    pointer('pointerUp', window, y(10 * 60 + 20), 'mouse');
    expect(onUpdateTodo).toHaveBeenCalledTimes(1);
    const call = onUpdateTodo.mock.calls[0];
    expect(call[0]).toBe('t1');
    expect(startOf(call).getHours()).toBe(10);
    expect(endOf(call).getHours()).toBe(11);
  });

  it('a touch press-and-hold then drag moves the block', () => {
    const { onUpdateTodo } = setup();
    pointer('pointerDown', block(), y(9 * 60 + 20), 'touch');
    act(() => { vi.advanceTimersByTime(LONG_PRESS_MS + 20); });
    pointer('pointerMove', window, y(10 * 60 + 20), 'touch');
    pointer('pointerUp', window, y(10 * 60 + 20), 'touch');
    expect(onUpdateTodo).toHaveBeenCalledTimes(1);
    expect(startOf(onUpdateTodo.mock.calls[0]).getHours()).toBe(10);
  });

  it('a touch swipe over a block (moves before the hold) is left to scroll, not a drag', () => {
    const { onUpdateTodo } = setup();
    pointer('pointerDown', block(), y(9 * 60 + 20), 'touch');
    pointer('pointerMove', window, y(9 * 60 + 20) + 40, 'touch');
    act(() => { vi.advanceTimersByTime(LONG_PRESS_MS + 20); });
    pointer('pointerMove', window, y(10 * 60 + 20), 'touch');
    pointer('pointerUp', window, y(10 * 60 + 20), 'touch');
    expect(onUpdateTodo).not.toHaveBeenCalled();
  });

  it('dragging the bottom edge resizes the block, on touch with no hold', () => {
    const { onUpdateTodo } = setup();
    const strip = block().querySelector('.cursor-s-resize > div') as HTMLElement;
    // The strip must opt out of browser panning, or the browser cancels the pointer.
    expect(strip.className).toContain('touch-none');
    pointer('pointerDown', strip, y(10 * 60) - 4, 'touch');
    pointer('pointerMove', window, y(10 * 60 + 30) - 4, 'touch');
    pointer('pointerUp', window, y(10 * 60 + 30) - 4, 'touch');
    expect(onUpdateTodo).toHaveBeenCalledTimes(1);
    const call = onUpdateTodo.mock.calls[0];
    expect(startOf(call).getHours()).toBe(9);
    expect(endOf(call).getHours()).toBe(10);
    expect(endOf(call).getMinutes()).toBe(30);
  });

  it('dragging the top edge resizes from the start', () => {
    const { onUpdateTodo } = setup();
    const strip = block().querySelector('.cursor-n-resize > div') as HTMLElement;
    pointer('pointerDown', strip, y(9 * 60) + 4, 'mouse');
    pointer('pointerMove', window, y(8 * 60 + 30) + 4, 'mouse');
    pointer('pointerUp', window, y(8 * 60 + 30) + 4, 'mouse');
    const call = onUpdateTodo.mock.calls[0];
    expect(startOf(call).getHours()).toBe(8);
    expect(startOf(call).getMinutes()).toBe(30);
    expect(endOf(call).getHours()).toBe(10);
  });
});
