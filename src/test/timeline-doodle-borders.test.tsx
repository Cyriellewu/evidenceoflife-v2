import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, render, screen, within } from '@testing-library/react';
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

import { DoodleBlockOutline, DoodleWobbleDefs } from '@/components/DoodleCircle';
import { PlanTimelineView } from '@/components/views/PlanTimelineView';
import { LanguageProvider } from '@/hooks/useLanguage';
import type { Todo } from '@/hooks/useTodos';
import type { ImportedEvent } from '@/hooks/useImportedEvents';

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
const imported = (): ImportedEvent => ({
  id: 'ev1', title: 'Standup', start_time: `${DATE}T11:00:00`, end_time: `${DATE}T11:45:00`, is_completed: false,
  import_batch_id: 'google-calendar',
} as unknown as ImportedEvent);

const view = (todos: Todo[], importedEvents: ImportedEvent[] = []) => (
  <LanguageProvider>
    <PlanTimelineView todos={todos} moments={[]} importedEvents={importedEvents} date={DATE} onUpdateTodo={vi.fn()} onAddTodo={vi.fn(async () => undefined)} onDropTodo={vi.fn()} />
  </LanguageProvider>
);

const blockOf = (title: string) => screen.getByText(title).closest('[data-plan-block="true"]') as HTMLElement;

/** The frame of a block is the doodle outline, never a straight CSS border. */
function expectDoodleFrame(block: HTMLElement) {
  expect(within(block).getAllByTestId('doodle-block-outline').length).toBeGreaterThan(0);
  [block, ...Array.from(block.querySelectorAll<HTMLElement>('*'))]
    .filter(el => el.getAttribute('data-testid') !== 'doodle-block-outline')
    .forEach(el => {
      expect(el.className?.toString() ?? '').not.toMatch(/\bborder-solid\b/);
      expect(el.style.border).not.toMatch(/(^|\s)(solid|dashed|dotted)\s/);
    });
}

describe('Timeline block borders are hand-drawn', () => {
  it('planned-only block: dashed, wobbly outline instead of a CSS dash', () => {
    render(view([todo()]));
    const block = blockOf('Write report');
    expectDoodleFrame(block);
    const outline = within(block).getByTestId('doodle-block-outline');
    expect(outline.querySelector('rect')?.getAttribute('stroke-dasharray')).toBeTruthy();
    expect(outline.getAttribute('style')).toContain('url(#doodle-block-wobble)');
  });

  it('completed without a timer: solid wobbly outline plus hatching', () => {
    render(view([todo({ is_completed: true, progress: 100 })]));
    const block = blockOf('Write report');
    expectDoodleFrame(block);
    expect(within(block).getByTestId('timeline-done-hatch')).toBeInTheDocument();
    expect(within(block).getByTestId('doodle-block-outline').tagName.toLowerCase()).toBe('div');
  });

  it('completed with a timer: actual block keeps its outline', () => {
    render(view([todo({ is_completed: true, progress: 100, timer_started_at: `${DATE}T09:00:00`, timer_ended_at: `${DATE}T10:00:00`, timer_seconds: 3600 })]));
    expectDoodleFrame(blockOf('Write report'));
  });

  it('imported calendar block (non-todo shell) has an outline', () => {
    render(view([], [imported()]));
    expectDoodleFrame(blockOf('Standup'));
  });

  it('empty-day placeholder is a dashed doodle outline, not a CSS dashed border', () => {
    render(view([]));
    const card = screen.getByText('Drag tasks here').parentElement as HTMLElement;
    expect(within(card).getAllByTestId('doodle-block-outline')).toHaveLength(2);
    expect(card.className).not.toMatch(/border-dashed/);
  });

  it('the Rest chip is outlined by the doodle stroke', () => {
    render(view([todo()]));
    const rest = screen.getByRole('button', { name: /Rest/ });
    expect(within(rest).getByTestId('doodle-block-outline')).toBeInTheDocument();
    expect(rest.style.border).not.toMatch(/solid\s+(rgb|hsl|var)/);
  });

  it('one shared wobble filter serves every outline', () => {
    render(view([todo(), todo({ id: 't2', title: 'Second', plan_started_at: `${DATE}T11:00:00`, plan_ended_at: `${DATE}T12:00:00` })]));
    expect(document.querySelectorAll('#doodle-block-wobble')).toHaveLength(1);
  });

  it('the view source has no CSS dashed/solid block borders left', () => {
    const src = readFileSync(resolve(__dirname, '../components/views/PlanTimelineView.tsx'), 'utf8');
    expect(src).not.toMatch(/\bborder-solid\b/);
    expect(src.split('\n').filter(l => /border-dashed/.test(l) && !/border-l border-dashed/.test(l))).toEqual([]);
    expect(src).not.toMatch(/border: `[^`]*(dashed|dotted)/);
  });
});

describe('DoodleBlockOutline dashed variant', () => {
  it('is an svg rect with the dash pattern and the shared filter', () => {
    render(<><DoodleWobbleDefs /><DoodleBlockOutline color="red" dash="7 5" width={2} /></>);
    const o = screen.getByTestId('doodle-block-outline');
    expect(o.tagName.toLowerCase()).toBe('svg');
    expect(o.getAttribute('style')).toContain('url(#doodle-block-wobble)');
    const rect = o.querySelector('rect')!;
    expect(rect.getAttribute('stroke-dasharray')).toBe('7 5');
    expect(rect.getAttribute('stroke-width')).toBe('4');
  });
});
