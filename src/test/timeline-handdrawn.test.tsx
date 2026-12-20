import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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

import { SketchOutline, sketchCornerRadii, sketchDashArray, sketchOutlinePaths, sketchRadiusCss } from '@/components/doodles/SketchOutline';
import { PlanTimelineView } from '@/components/views/PlanTimelineView';
import { TimelineIntervalPill } from '@/components/views/planTimeline/planTimelinePrimitives';
import { LanguageProvider } from '@/hooks/useLanguage';
import type { Todo } from '@/hooks/useTodos';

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
const view = (todos: Todo[]) => (
  <LanguageProvider>
    <PlanTimelineView todos={todos} moments={[]} importedEvents={[]} date={DATE} onUpdateTodo={vi.fn()} onAddTodo={vi.fn(async () => undefined)} onDropTodo={vi.fn()} />
  </LanguageProvider>
);
const blockOf = (title: string) => screen.getByText(title).closest('[data-plan-block="true"]') as HTMLElement;

describe('timeline blocks are pencilled, not filtered CSS borders', () => {
  it('a planned-only block has a sketch path outline with uneven dashes and no CSS filter', () => {
    render(view([todo()]));
    const outline = within(blockOf('Write report')).getByTestId('doodle-block-outline');
    expect(outline.getAttribute('data-handdrawn')).toBe('sketch');
    expect(outline.getAttribute('data-dashed')).toBe('true');
    expect(outline.getAttribute('data-seed')).toContain('t1');
    const path = outline.querySelector('path[data-sketch="main"]')!;
    expect(path.getAttribute('d')).toMatch(/C/);
    const dashes = path.getAttribute('stroke-dasharray')!.split(' ').map(Number);
    expect(new Set(dashes).size).toBeGreaterThan(2);
    expect(outline.getAttribute('style') ?? '').not.toContain('filter');
  });

  it('a completed block has a solid sketch outline with a lighter retrace pass', () => {
    render(view([todo({ is_completed: true, progress: 100, timer_started_at: `${DATE}T09:00:00`, timer_ended_at: `${DATE}T10:00:00`, timer_seconds: 3600 })]));
    const outlines = within(blockOf('Write report')).getAllByTestId('doodle-block-outline');
    const solid = outlines.find(o => o.getAttribute('data-dashed') === 'false')!;
    expect(solid.getAttribute('data-handdrawn')).toBe('sketch');
    expect(solid.querySelector('path[data-sketch="main"]')!.getAttribute('stroke-dasharray')).toBeNull();
    expect(solid.querySelector('path[data-sketch="retrace"]')).toBeInTheDocument();
  });

  it('block fills use the same irregular per-corner radii as the drawn outline', () => {
    render(view([todo()]));
    const block = blockOf('Write report');
    const expected = sketchRadiusCss('t1', 6);
    const shells = [block, ...Array.from(block.querySelectorAll<HTMLElement>('*'))].filter(el => el.style.borderRadius === expected);
    expect(shells.length).toBeGreaterThan(0);
    expect(expected.split(' ')).toHaveLength(4);
  });

  it('half-hour lines are sketchy SVG strokes, not CSS dashed borders', () => {
    const { container } = render(view([todo()]));
    expect(container.querySelectorAll('[data-testid="timeline-half-hour-line"]').length).toBeGreaterThan(10);
    const path = container.querySelector('[data-testid="timeline-half-hour-line"] path')!;
    expect(path.getAttribute('stroke-dasharray')).toBeTruthy();
    expect(Array.from(container.querySelectorAll<HTMLElement>('*')).filter(el => el.style.borderTopStyle === 'dashed')).toEqual([]);
  });
});

describe('"later" chip', () => {
  it('has a hand-inked arrow tick and a sketch outline', async () => {
    // jsdom has no layout: the chip only shows on blocks at least 170px wide.
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    render(view([todo({ timer_started_at: `${DATE}T09:27:00`, timer_ended_at: `${DATE}T10:00:00`, timer_seconds: 1980, is_completed: true, progress: 100 })]));
    const chip = await screen.findByTestId('timeline-delta-chip');
    expect(chip).toHaveTextContent('27m later');
    expect(within(chip).getByTestId('timeline-delta-tick').querySelector('path')!.getAttribute('d')).toMatch(/C/);
    expect(within(chip).getByTestId('doodle-block-outline').getAttribute('data-handdrawn')).toBe('sketch');
    expect(chip.style.boxShadow).toBe('');
  });
});

describe('sketch primitives', () => {
  it('are deterministic per seed and differ between seeds', () => {
    expect(sketchOutlinePaths(200, 60, 'a', 10)).toEqual(sketchOutlinePaths(200, 60, 'a', 10));
    expect(sketchOutlinePaths(200, 60, 'a', 10).main).not.toBe(sketchOutlinePaths(200, 60, 'b', 10).main);
    expect(sketchCornerRadii('a', 10)).toEqual(sketchCornerRadii('a', 10));
    expect(new Set(sketchCornerRadii('some-block', 10)).size).toBeGreaterThan(1);
    expect(sketchDashArray('a', '7 5')).toBe(sketchDashArray('a', '7 5'));
  });

  it('SketchOutline renders a closed wobbly path', () => {
    render(<SketchOutline seed="x" color="red" radius={10} />);
    const o = screen.getByTestId('doodle-block-outline');
    expect(o.tagName.toLowerCase()).toBe('svg');
    expect(o.querySelector('path')!.getAttribute('d')).toMatch(/^M.*C.*Z$/);
  });

  it('interval pills (the "27m" gap chips) are hand-cut and outlined with a sketch stroke', () => {
    render(<TimelineIntervalPill isDarkMode>27m</TimelineIntervalPill>);
    const pill = screen.getByTestId('timeline-interval-pill');
    expect(within(pill).getByTestId('doodle-block-outline').getAttribute('data-handdrawn')).toBe('sketch');
    expect(pill.style.borderRadius.split(' ')).toHaveLength(4);
    expect(pill.style.border).toBe('');
  });
});

describe('timeline journal polish', () => {
  const viewWithTimer = (todos: Todo[]) => (
    <LanguageProvider>
      <PlanTimelineView todos={todos} moments={[]} importedEvents={[]} date={DATE} onUpdateTodo={vi.fn()} onAddTodo={vi.fn(async () => undefined)} onDropTodo={vi.fn()} onStartTimer={vi.fn()} />
    </LanguageProvider>
  );

  it('block actions use doodle icons, keep their aria-labels, and no Lucide pencil/timer', () => {
    const { container } = render(viewWithTimer([todo()]));
    const block = blockOf('Write report');
    // No Rename button: tapping the block opens the shared editor instead.
    expect(within(block).queryByRole('button', { name: 'Rename' })).toBeNull();
    const timer = within(block).getByRole('button', { name: /focus timer/i });
    expect(within(timer).getByTestId('doodle-icon-clock')).toBeTruthy();
    expect(container.querySelector('.lucide-pencil, .lucide-timer')).toBeNull();
  });

  it('only the selected block opens its toolbar; tapping elsewhere closes it', () => {
    const { container } = render(viewWithTimer([
      todo(),
      todo({ id: 't2', title: 'Second task', plan_started_at: `${DATE}T11:00:00`, plan_ended_at: `${DATE}T12:00:00` }),
    ]));
    const state = (title: string) => blockOf(title).querySelector('[data-block-toolbar]')!.getAttribute('data-block-toolbar');
    expect(state('Write report')).toBe('closed');
    expect(state('Second task')).toBe('closed');
    // A tap opens the shared editor and selects the block; once the editor is
    // closed, the block's toolbar (timer, back to list…) is still there.
    const closeEditor = () => fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(blockOf('Write report'));
    closeEditor();
    expect(state('Write report')).toBe('open');
    expect(state('Second task')).toBe('closed');
    fireEvent.click(blockOf('Second task'));
    closeEditor();
    expect(state('Write report')).toBe('closed');
    expect(state('Second task')).toBe('open');
    fireEvent.pointerDown(container.querySelector('[data-plan-timeline="true"]') as HTMLElement);
    expect(container.querySelectorAll('[data-block-toolbar="open"]')).toHaveLength(0);
    // closed toolbars are inert so they can never cover a neighbour or their own text
    expect(blockOf('Write report').querySelector('[data-block-toolbar]')!.className).toContain('pointer-events-none');
  });

  it('a gap label is plain handwriting: no pill, border, background or sketch outline', () => {
    render(view([todo(), todo({ id: 't2', title: 'Later', plan_started_at: `${DATE}T13:00:00`, plan_ended_at: `${DATE}T14:00:00` })]));
    const label = screen.getByTestId('timeline-gap-label');
    expect(label.textContent).toMatch(/\d+h/);
    expect(label.className).toContain('font-handwriting');
    expect(label.className).not.toMatch(/\b(border|bg-|rounded|shadow|ring)/);
    expect(within(label).queryByTestId('doodle-block-outline')).toBeNull();
    expect(screen.queryByTestId('timeline-interval-pill')).toBeNull();
  });

  it('block outlines are thin (no heavier than 1px)', () => {
    render(view([todo({ is_completed: true, timer_started_at: null, timer_ended_at: `${DATE}T10:00:00`, timer_seconds: 3600 })]));
    const widths = within(blockOf('Write report')).getAllByTestId('doodle-block-outline')
      .map(o => Number(o.querySelector('path[data-sketch="main"]')!.getAttribute('stroke-width')));
    expect(widths.length).toBeGreaterThan(0);
    for (const w of widths) expect(w).toBeLessThanOrEqual(1);
  });

  it('the phone timeline frame is dropped via the plan-timeline marker', () => {
    const { container } = render(view([todo()]));
    expect(container.querySelector('[data-plan-timeline="true"]')).toBeTruthy();
    const css = readFileSync('src/index.css', 'utf8');
    expect(css).toMatch(/\[data-today-pane\]:has\(> \[data-plan-timeline\]\)\s*\{[^}]*backdrop-filter: none/);
  });
});
