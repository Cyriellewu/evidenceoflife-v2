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

import { doodleCrayonBackground, doodleHatchBackground, loggedGrainBackground } from '@/components/DoodleCircle';
import { MobileNavChrome } from '@/components/MobileNavChrome';
import { PlanTimelineView } from '@/components/views/PlanTimelineView';
import { LanguageProvider } from '@/hooks/useLanguage';
import type { Todo } from '@/hooks/useTodos';
import type { ImportedEvent } from '@/hooks/useImportedEvents';

const DATE = '2026-06-10';
const realWidth = window.innerWidth;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${DATE}T15:00:00`));
  localStorage.setItem('app-language', 'en');
  sessionStorage.clear();
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
    { x: 0, y: 0, left: 0, top: 0, right: 400, bottom: 4000, width: 400, height: 4000, toJSON: () => ({}) } as DOMRect,
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: realWidth });
});

const setWidth = (w: number) => Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });

const todo = (over: Partial<Todo> = {}): Todo => ({
  id: 't1', title: 'Write report', date: DATE, time_segment: 'anytime', progress: 0, is_completed: false,
  due_date: null, sort_order: 0, created_at: `${DATE}T06:00:00.000Z`, timer_started_at: null, timer_ended_at: null,
  timer_seconds: 0, tags: [], plan_started_at: `${DATE}T09:00:00`, plan_ended_at: `${DATE}T10:00:00`, ...over,
});
const LONG = 'A long logged title that would have ended in an ellipsis on a phone';
const imported = (over: Partial<ImportedEvent> = {}): ImportedEvent => ({
  id: 'ev1', title: LONG, start_time: `${DATE}T11:00:00`, end_time: `${DATE}T12:30:00`, is_completed: false,
  import_batch_id: 'google-calendar', ...over,
} as unknown as ImportedEvent);

const view = (todos: Todo[], importedEvents: ImportedEvent[] = []) => (
  <LanguageProvider>
    <PlanTimelineView todos={todos} moments={[]} importedEvents={importedEvents} date={DATE} onUpdateTodo={vi.fn()} onAddTodo={vi.fn(async () => undefined)} onDropTodo={vi.fn()} />
  </LanguageProvider>
);
const blockOf = (title: string) => screen.getByText(title).closest('[data-plan-block="true"]') as HTMLElement;

describe('phone timeline uses the width (owner: empty space left and right)', () => {
  it('the hour rail is narrower on a phone and unchanged on desktop', () => {
    setWidth(390);
    const { unmount } = render(view([todo()]));
    expect(screen.getByTestId('timeline-time-rail').style.width).toBe('38px');
    unmount();
    setWidth(1280);
    render(view([todo()]));
    expect(screen.getByTestId('timeline-time-rail').style.width).toBe('48px');
  });

  it('a tall logged block wraps its title instead of ending in an ellipsis', () => {
    setWidth(390);
    render(view([], [imported()]));
    const title = screen.getByText(LONG);
    expect(title.className).not.toMatch(/\btruncate\b/);
    expect(title.style.whiteSpace).not.toBe('nowrap');
    // jsdom drops -webkit-line-clamp from inline style, so the clamp is mirrored on a data attribute.
    expect(title.style.display).toBe('-webkit-box');
    expect(Number(title.getAttribute('data-title-lines'))).toBeGreaterThanOrEqual(2);
  });
});

describe('every timeline block reads hand-drawn (owner: "why are some fills not hand-drawn?")', () => {
  it('a logged block (solid fill) wears the crayon grain, not the done hatch', () => {
    render(view([], [imported()]));
    const block = blockOf(LONG);
    const grain = within(block).getByTestId('timeline-logged-grain');
    expect(grain).toHaveAttribute('aria-hidden', 'true');
    expect(grain).toHaveClass('pointer-events-none');
    expect(within(block).queryByTestId('timeline-done-hatch')).toBeNull();
  });

  it('the default logged texture is a soft 45° wash, never the 135° done hatch; ?grain=plain drops it', () => {
    const c = 'hsl(var(--primary) / 0.2)';
    const wash = loggedGrainBackground(c, 'wash')!;
    expect(wash).toContain('45deg');
    expect(wash).not.toContain('135deg');
    expect(loggedGrainBackground(c, 'plain')).toBeUndefined();
    expect(loggedGrainBackground(c, 'crayon')).toBe(doodleCrayonBackground(c));
  });

  it('a done block keeps its diagonal hatch and gets no grain on top', () => {
    render(view([todo({ is_completed: true, progress: 100 })]));
    const block = blockOf('Write report');
    expect(within(block).getByTestId('timeline-done-hatch')).toBeInTheDocument();
    expect(within(block).queryByTestId('timeline-logged-grain')).toBeNull();
  });

  it('a planned-only block stays a dashed outline with no fill texture', () => {
    render(view([todo({ plan_started_at: `${DATE}T17:00:00`, plan_ended_at: `${DATE}T18:00:00` })]));
    const block = blockOf('Write report');
    expect(within(block).queryByTestId('timeline-logged-grain')).toBeNull();
    expect(within(block).queryByTestId('timeline-done-hatch')).toBeNull();
  });

  it('the grain is a different stroke from the 135° done hatch, uses only the given colour, and never animates', () => {
    const bg = doodleCrayonBackground('hsl(var(--primary) / 0.2)');
    expect(bg).toContain('repeating-linear-gradient');
    expect(bg).not.toContain('135deg');
    expect(bg).not.toBe(doodleHatchBackground('hsl(var(--primary) / 0.2)'));
    expect(bg).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });
});

describe('Day keeps the status bar clear', () => {
  it('Day (no top bar) gets a fixed, opaque band over the top safe area', () => {
    render(<LanguageProvider><MobileNavChrome open={false} onOpenChange={vi.fn()} activeTab="today" onTabChange={vi.fn()} hideBar /></LanguageProvider>);
    const scrim = screen.getByTestId('safe-area-top-scrim');
    expect(scrim.className).toContain('h-[env(safe-area-inset-top)]');
    expect(scrim.className).toMatch(/\bfixed\b/);
    expect(scrim.className).toMatch(/\btop-0\b/);
    expect(scrim.className).toMatch(/\bbg-background\b/);
    expect(scrim.className).toMatch(/\bpointer-events-none\b/);
    // The menu mark is not inside the fixed band (it must not float over the page while scrolling).
    expect(scrim.contains(screen.getByRole('button', { name: 'Open menu' }))).toBe(false);
  });
});
