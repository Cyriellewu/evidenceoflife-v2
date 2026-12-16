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

import { getTimelineTheme } from '@/components/views/planTimeline/planTimelineTheme';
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

describe('Auto plan chrome', () => {
  it('shows a labelled button and a panel with reasons', () => {
    setup({ todos: [todo({ id: 'a', title: 'Pay rent', due_date: TODAY }), todo({ id: 'b', title: 'Read paper' })] });
    const button = screen.getByTestId('auto-plan-button');
    expect(button).toHaveTextContent('Auto plan');
    fireEvent.click(button);

    const panel = screen.getByTestId('auto-plan-panel');
    expect(panel).toHaveTextContent('due today');
    expect(screen.getAllByTestId('auto-plan-item')).toHaveLength(2);
    // Every Auto plan surface: toolbar, count pill, accept all, panel.
    expect(screen.getByTestId('auto-plan-count')).toHaveTextContent('2');
  });

  it('accept all schedules both proposals', () => {
    const { onUpdateTodo } = setup({ todos: [todo({ id: 'a', title: 'Pay rent' }), todo({ id: 'b', title: 'Read paper' })] });
    fireEvent.click(screen.getByTestId('auto-plan-button'));
    fireEvent.click(screen.getByTestId('auto-plan-accept-all'));
    expect(onUpdateTodo).toHaveBeenCalledTimes(2);
  });
});

describe('Auto plan empty and layout states', () => {
  it('on desktop, proposals render in the left-column slot, outside the timeline', () => {
    const slot = document.createElement('div');
    slot.id = 'auto-plan-slot';
    document.body.appendChild(slot);
    const realMatchMedia = window.matchMedia;
    window.matchMedia = ((q: string) => ({ ...realMatchMedia(q), matches: true })) as typeof window.matchMedia;
    try {
      setup({ todos: [todo({ id: 'a', title: 'Pay rent' }), todo({ id: 'b', title: 'Read paper' })] });
      fireEvent.click(screen.getByTestId('auto-plan-button'));
      const panel = screen.getByTestId('auto-plan-panel');
      expect(slot.contains(panel)).toBe(true);
      expect(panel).toHaveTextContent('Auto plan');
      expect(screen.getAllByTestId('auto-plan-item')).toHaveLength(2);
      expect(screen.getByTestId('auto-plan-accept-all')).toBeInTheDocument();
      // The timeline chrome keeps only the toggle: no count pill.
      expect(screen.queryByTestId('auto-plan-count')).toBeNull();
      expect(screen.getByTestId('auto-plan-button')).toHaveAttribute('aria-pressed', 'true');
    } finally {
      window.matchMedia = realMatchMedia;
      slot.remove();
    }
  });

  it('with nothing to propose, shows only the empty line (no count pill, no Accept all)', () => {
    vi.setSystemTime(new Date(`${TODAY}T23:58:00`));
    setup({ todos: [todo({ id: 'a', title: 'Late thing' })] });
    fireEvent.click(screen.getByTestId('auto-plan-button'));
    expect(screen.getByTestId('auto-plan-panel')).toHaveTextContent('No free slot fits today');
    expect(screen.queryByTestId('auto-plan-count')).toBeNull();
    expect(screen.queryByTestId('auto-plan-accept-all')).toBeNull();
    expect(screen.getByTestId('auto-plan-dismiss')).toBeInTheDocument();
  });

  it('gap pills never sit under the "left today" pill', () => {
    setup({
      todos: [
        todo({ id: 'p1', title: 'Early', plan_started_at: `${TODAY}T06:30:00`, plan_ended_at: `${TODAY}T07:30:00` }),
        todo({ id: 'p2', title: 'Later', plan_started_at: `${TODAY}T08:30:00`, plan_ended_at: `${TODAY}T09:00:00` }),
        todo({ id: 'p3', title: 'Last', plan_started_at: `${TODAY}T16:00:00`, plan_ended_at: `${TODAY}T16:30:00` }),
      ],
    });
    const remaining = screen.getByText('left today').closest('div[style*="top"]') as HTMLElement;
    const remTop = parseFloat(remaining.style.top);
    for (const pill of screen.queryAllByTestId('timeline-interval-pill')) {
      const top = parseFloat((pill.parentElement as HTMLElement).style.top);
      if (Number.isNaN(top)) continue;
      expect(top + 36 <= remTop || top >= remTop + 30, `pill at ${top} vs left-today at ${remTop}`).toBe(true);
    }
  });
});

describe('Auto plan colours', () => {
  it.each([true, false])('every chrome / ghost token follows --primary or neutrals (dark=%s)', dark => {
    const theme = getTimelineTheme(dark);
    const keys = [
      'ghostFocusBg', 'ghostFocusEdge', 'ghostBgBg', 'ghostBgEdge', 'suggestionToolbarBorder',
      'suggestionToolbarLabelBg', 'suggestionToolbarLabelFg', 'suggestionToolbarActionBorder',
    ] as const;
    for (const k of keys) expect(theme[k], k).not.toMatch(/hsl\((24|150) /);
    for (const k of ['ghostFocusBg', 'ghostFocusEdge', 'suggestionToolbarLabelBg', 'suggestionToolbarLabelFg'] as const) {
      expect(theme[k], k).toContain('var(--primary)');
    }
  });

  it('the Plan view source has no hard-coded orange or green in the Auto plan UI', async () => {
    const src = (await import('node:fs')).readFileSync('src/components/views/PlanTimelineView.tsx', 'utf8');
    const start = src.indexOf('Auto-plan ghost preview');
    const ghost = src.slice(start, src.indexOf('{/* Empty state */}', start));
    const toolbar = src.slice(src.indexOf('data-testid="auto-plan-button"') - 900, src.indexOf('data-testid="auto-plan-panel"') + 3000);
    expect(ghost + toolbar).not.toMatch(/hsl\((24|150)[ _]/);
  });
});
