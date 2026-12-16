import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Moment } from '@/types';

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

import { DoodleCheckbox, DoodleStrikeText, DoodleTick, doodleHatchBackground } from '@/components/DoodleCircle';
import { PlanTimelineView } from '@/components/views/PlanTimelineView';
import { TodayView } from '@/components/views/TodayView';
import { LanguageProvider } from '@/hooks/useLanguage';
import type { Todo } from '@/hooks/useTodos';

const DATE = '2026-06-10';
const NOW = new Date(`${DATE}T15:00:00`);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  localStorage.setItem('app-language', 'en');
  sessionStorage.clear();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe('task completion draws tick, then strike', () => {
  it('the tick draws in 300ms and the strike follows for 400ms, only inside the no-preference motion query', () => {
    const css = readFileSync(resolve(__dirname, '../index.css'), 'utf8');
    const start = css.indexOf('@media (prefers-reduced-motion: no-preference) {\n  [data-cal-slide="month-next"]');
    const block = css.slice(start, css.indexOf('\n}\n', start));
    expect(block).toMatch(/\.doodle-draw\.doodle-tick\s*\{\s*animation-duration:\s*300ms;\s*animation-delay:\s*0ms;/);
    expect(block).toMatch(/\.doodle-wipe\.doodle-strike-in\s*\{\s*animation-duration:\s*400ms;\s*animation-delay:\s*300ms;/);
    expect(css.replace(block, '')).not.toMatch(/\.doodle-(tick|strike-in)/);
  });

  it('DoodleCheckbox draws the tick with the completion timing when ticked on screen', () => {
    const { rerender } = render(<DoodleCheckbox checked={false} />);
    rerender(<DoodleCheckbox checked />);
    expect(screen.getByTestId('doodle-check').querySelector('path')).toHaveClass('doodle-draw', 'doodle-tick');
  });

  it('DoodleStrikeText is plain until done; a flip draws the strike, a done mount just shows it', () => {
    const { rerender } = render(<DoodleStrikeText done={false}>Pay rent</DoodleStrikeText>);
    expect(screen.queryByTestId('doodle-strike')).toBeNull();
    rerender(<DoodleStrikeText done>Pay rent</DoodleStrikeText>);
    const strike = screen.getByTestId('doodle-strike');
    expect(strike).toHaveClass('doodle-wipe', 'doodle-strike-in');
    expect(screen.getByTestId('doodle-strike-text')).toHaveTextContent('Pay rent');
    cleanup();

    render(<DoodleStrikeText done>Already done</DoodleStrikeText>);
    expect(screen.getByTestId('doodle-strike')).not.toHaveClass('doodle-wipe');
  });

  it('DoodleTick shows nothing until done, and draws on when it flips', () => {
    const { rerender } = render(<DoodleTick done={false} />);
    expect(screen.queryByTestId('doodle-check')).toBeNull();
    rerender(<DoodleTick done />);
    expect(screen.getByTestId('doodle-check').querySelector('path')).toHaveClass('doodle-tick');
  });

  it('no component strikes text with CSS line-through any more (only the inactive-reminder row and a left-out dish are left)', () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) { if (name !== 'ui') walk(full); continue; }
        if (!/\.(tsx|ts)$/.test(name)) continue;
        readFileSync(full, 'utf8').split('\n').forEach((line, i) => {
          if (/\bline-through\b/.test(line)) hits.push(`${full.split('/src/')[1]}:${i + 1}`);
        });
      }
    };
    walk(resolve(__dirname, '..'));
    const unexpected = hits.filter(h => !h.startsWith('test/') && !h.startsWith('components/views/PlanView.tsx') && !h.startsWith('components/views/FoodWheelView.tsx'));
    expect(unexpected).toEqual([]);
    // PlanView keeps exactly one: a switched-off reminder, which is not a task completion.
    expect(hits.filter(h => h.startsWith('components/views/PlanView.tsx'))).toHaveLength(1);
    // The food wheel dims and strikes a dish you left out of the draw: not a task completion either.
    expect(hits.filter(h => h.startsWith('components/views/FoodWheelView.tsx'))).toHaveLength(1);
  });
});

describe('Plan timeline blocks on completion', () => {
  const todo = (over: Partial<Todo> = {}): Todo => ({
    id: 't1', title: 'Write report', date: DATE, time_segment: 'anytime', progress: 0, is_completed: false,
    due_date: null, sort_order: 0, created_at: `${DATE}T06:00:00.000Z`, timer_started_at: null, timer_ended_at: null,
    timer_seconds: 0, tags: [], plan_started_at: `${DATE}T09:00:00`, plan_ended_at: `${DATE}T10:00:00`, ...over,
  });
  const view = (todos: Todo[]) => (
    <LanguageProvider>
      <PlanTimelineView todos={todos} moments={[]} date={DATE} onUpdateTodo={vi.fn()} onAddTodo={vi.fn(async () => undefined)} onDropTodo={vi.fn()} />
    </LanguageProvider>
  );

  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
      { x: 0, y: 0, left: 0, top: 0, right: 400, bottom: 4000, width: 400, height: 4000, toJSON: () => ({}) } as DOMRect,
    );
  });

  it('a completed block on the timeline is a record, never crossed out', () => {
    const { rerender } = render(view([todo()]));
    expect(screen.queryByTestId('doodle-strike')).toBeNull();
    rerender(view([todo({ is_completed: true, progress: 100, timer_started_at: `${DATE}T09:00:00`, timer_ended_at: `${DATE}T10:00:00`, timer_seconds: 3600 })]));
    const title = screen.getByText('Write report').closest('[data-block-title="true"]') as HTMLElement;
    expect(title).toBeTruthy();
    expect(within(title).queryByTestId('doodle-strike')).toBeNull();
    expect(within(title).queryByTestId('doodle-strike-text')).toBeNull();
    expect(title.className).not.toMatch(/line-through/);
  });

  it('a completed block wears diagonal pencil hatching; an open block has none', () => {
    const { rerender } = render(view([todo()]));
    expect(screen.queryByTestId('timeline-done-hatch')).toBeNull();
    rerender(view([todo({ is_completed: true, progress: 100, timer_started_at: `${DATE}T09:00:00`, timer_ended_at: `${DATE}T10:00:00`, timer_seconds: 3600 })]));
    const hatch = screen.getByTestId('timeline-done-hatch');
    expect(screen.getAllByTestId('timeline-done-hatch')).toHaveLength(1);
    expect(hatch).toHaveAttribute('aria-hidden', 'true');
    expect(hatch).toHaveClass('pointer-events-none');
    // jsdom drops gradients with var() colours from inline style, so check the generator too.
    const bg = doodleHatchBackground('hsl(var(--primary) / 0.4)');
    expect(bg).toContain('repeating-linear-gradient(135deg');
    expect(bg).not.toContain('--background');
    expect(bg).not.toMatch(/rgba\(0,\s*0,\s*0/);
    expect(hatch.getAttribute('style') ?? '').not.toMatch(/--background|rgba\(0,\s*0,\s*0/);
    const title = screen.getByText('Write report').closest('[data-block-title="true"]') as HTMLElement;
    expect(within(title).queryByTestId('doodle-strike')).toBeNull();
    expect(title.contains(hatch)).toBe(false);
  });

  it('no block shows a text check glyph', () => {
    render(view([todo({ is_completed: true, progress: 100, timer_started_at: `${DATE}T09:00:00`, timer_ended_at: `${DATE}T10:00:00`, timer_seconds: 3600 })]));
    expect(document.body.textContent).not.toContain('✓');
  });

  it('hour gridlines are wobbly doodle strokes and the now line is a doodle stroke with a doodle dot', () => {
    render(view([todo()]));
    const lines = screen.getAllByTestId('timeline-hour-line');
    expect(lines.length).toBeGreaterThan(10);
    expect(lines[0].querySelector('path')!.getAttribute('d')).toContain('C');
    // Neighbouring hours use different wobbles.
    expect(lines[0].querySelector('path')!.getAttribute('d')).not.toBe(lines[1].querySelector('path')!.getAttribute('d'));
    expect(screen.getByTestId('timeline-now-line')).toBeInTheDocument();
    const nowDot = screen.getAllByTestId('doodle-node');
    expect(nowDot.length).toBeGreaterThan(0);
  });
});

describe('Recap stream', () => {
  const moment = (over: Partial<Moment> & { id: string }): Moment => ({
    date: DATE, text: 'Breakfast', photos: [], tags: [], createdAt: new Date(`${DATE}T09:30:00`).toISOString(),
    timer_started_at: null, timer_ended_at: null, timer_seconds: 0, ...over,
  } as Moment);

  const renderToday = (moments: Moment[], completedTodos: Todo[] = []) => render(
    <LanguageProvider>
      <TodayView
        selectedDate={NOW}
        onSelectedDateChange={vi.fn()}
        getMomentsForDate={(d: string) => moments.filter(m => m.date === d)}
        todayMode="recap"
        historyMoments={moments}
        allMoments={moments}
        completedTodos={completedTodos}
        allTodos={completedTodos}
        onAddMoment={vi.fn(async () => undefined)}
        onEditMoment={vi.fn()}
        onDeleteMoment={vi.fn()}
      />
    </LanguageProvider>,
  );

  it('phase headers use a hand-drawn phase doodle, not the ☀ / ✦ star glyphs or a dot', () => {
    renderToday([
      moment({ id: 'a' }),
      moment({ id: 'b', text: 'Walk', createdAt: new Date(`${DATE}T12:00:00`).toISOString() }),
      moment({ id: 'c', text: 'Tea', createdAt: new Date(`${DATE}T21:00:00`).toISOString() }),
    ]);
    const phases = screen.getAllByTestId('recap-phase');
    expect(phases.length).toBeGreaterThanOrEqual(2);
    for (const phase of phases) {
      const header = phase.parentElement as HTMLElement;
      expect(within(header).getAllByTestId('doodle-phase-icon')).toHaveLength(1);
      expect(within(header).queryByTestId('doodle-node')).toBeNull();
      expect(header.textContent).not.toMatch(/[☀✦✳✶★🌤🌙]/u);
    }
  });

  it('a completed task in the stream carries the doodle done tick', () => {
    const done = {
      id: 'done1', title: 'Send invoice', date: DATE, time_segment: 'anytime', progress: 100, is_completed: true,
      due_date: null, sort_order: 0, created_at: `${DATE}T08:00:00.000Z`, timer_started_at: `${DATE}T10:00:00`, timer_ended_at: `${DATE}T10:30:00`,
      timer_seconds: 1800, tags: [], plan_started_at: null, plan_ended_at: null,
    } as Todo;
    renderToday([moment({ id: 'a' })], [done]);
    const title = screen.getByText('Send invoice');
    // The done tick sits in the card header, by the time.
    const card = title.closest('[data-testid="recap-entry"]')!;
    expect(within(card as HTMLElement).getAllByTestId('doodle-check').length).toBeGreaterThan(0);
    expect(card.querySelector('.lucide-check')).toBeNull();
  });
});
