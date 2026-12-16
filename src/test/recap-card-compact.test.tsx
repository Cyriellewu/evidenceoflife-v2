import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Moment } from '@/types';

// Integration tests for TodayView's daily capture flows. The real component is
// rendered; only the network edge (supabase, auth, geolocation) is faked.
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  const mock = createSupabaseMock();
  return { supabase: { ...mock.supabase, storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: { message: 'offline' } }) }) } } };
});
// Stable identity: hooks key effects on `user`, a fresh object per render would loop.
const { authValue } = vi.hoisted(() => ({
  authValue: { user: { id: '00000000-0000-4000-8000-000000000001' }, isDemo: false, authReady: true },
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));
vi.mock('@/lib/geolocation', () => ({
  getGeoPosition: vi.fn(async () => ({ lat: 40.8, lng: -73.96 })),
  classifyGeoError: () => 'other',
}));
vi.mock('@/lib/geoClient', () => ({
  reversePlace: vi.fn(async () => ({ name: 'Joe Coffee', lat: 40.8, lng: -73.96, category: 'coffee' })),
}));

// The day-route card draws a Leaflet map, which needs real layout; not testable in jsdom.
vi.mock('@/components/views/DayRouteSheet', () => ({ DayRouteCard: () => null }));

import { TodayView } from '@/components/views/TodayView';

import { LanguageProvider } from '@/hooks/useLanguage';
import { getMomentDisplayTags } from '@/lib/momentTags';

// The owner's phone: a half-width recap card spent five lines on a duration,
// "Add note", an internal `step-session` chip and a `work` chip.
const NOW = new Date('2026-06-10T15:00:00');
const DATE = '2026-06-10';

function moment(over: Partial<Moment> & { id: string }): Moment {
  return {
    date: DATE, text: 'Morning coffee', photos: [], tags: [],
    createdAt: new Date(`${DATE}T09:00:00`).toISOString(),
    timer_started_at: null, timer_ended_at: null, timer_seconds: 0,
    ...over,
  } as Moment;
}

const stepSession = moment({
  id: 'm-step',
  text: 'payment reconcile',
  tags: ['focus-session', 'step-session', 'todo-session:t1', 'work'],
  createdAt: new Date(`${DATE}T11:45:00`).toISOString(),
  timer_started_at: new Date(`${DATE}T11:45:00`).toISOString(),
  timer_ended_at: new Date(`${DATE}T13:29:00`).toISOString(),
  timer_seconds: 104 * 60,
});
const neighbour = moment({
  id: 'm-photo', text: 'Cloudy view', photos: ['https://example.invalid/a.jpg'],
  location: { name: '3333 Broadway', lat: 40.8, lng: -73.96 } as Moment['location'],
  createdAt: new Date(`${DATE}T11:45:00`).toISOString(),
});

// A second timed card right after, so the two share a row as half cards.
const partner = moment({
  id: 'm-partner', text: 'Coffee', emoji: '☕',
  createdAt: new Date(`${DATE}T11:50:00`).toISOString(),
  timer_started_at: new Date(`${DATE}T11:50:00`).toISOString(),
  timer_ended_at: new Date(`${DATE}T12:50:00`).toISOString(),
  timer_seconds: 60 * 60,
} as Partial<Moment> & { id: string });

function renderToday(moments: Moment[]) {
  return render(
    <LanguageProvider>
      <TodayView
        selectedDate={NOW}
        onSelectedDateChange={vi.fn()}
        getMomentsForDate={(d: string) => moments.filter(m => m.date === d)}
        todayMode="recap"
        historyMoments={moments}
        allMoments={moments}
        onAddMoment={vi.fn(async () => undefined)}
        onEditMoment={vi.fn()}
        onDeleteMoment={vi.fn()}
      />
    </LanguageProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  localStorage.setItem('app-language', 'en');
  sessionStorage.clear();
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {} });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('recap card stays compact', () => {
  it('never shows the internal step-session tag', () => {
    expect(getMomentDisplayTags(['focus-session', 'step-session', 'todo-session:t1', 'work'])).toEqual(['work']);
  });

  it('puts duration, tag chips and Add note on one meta row, with no step-session chip', () => {
    renderToday([neighbour, stepSession, partner]);
    const title = screen.getAllByText('payment reconcile')[0];
    const card = title.closest('[data-testid="recap-entry"]') as HTMLElement;
    expect(card).toBeTruthy();
    expect(within(card).queryByText(/step-session/)).toBeNull();
    const row = within(card).getByTestId('recap-meta-row');
    const chips = within(card).getAllByTestId('recap-tag-chip');
    expect(chips.length).toBeGreaterThan(0);
    for (const chip of chips) expect(row.contains(chip)).toBe(true);
    expect(row.contains(within(card).getByTestId('recap-notes-toggle'))).toBe(true);
  });

  it('a note shows "Add note" with its label (it is a small paper note, not a half-width card)', () => {
    renderToday([neighbour, stepSession, partner]);
    const card = screen.getAllByText('payment reconcile')[0].closest('[data-testid="recap-entry"]') as HTMLElement;
    expect(card.className).not.toMatch(/col-span-2/);
    const toggle = within(card).getByTestId('recap-notes-toggle');
    expect(toggle).toHaveAccessibleName(/Add note/);
    expect(within(toggle).getByText(/Add note/)).not.toHaveClass('sr-only');
  });
});

describe('recap task card stays compact', () => {
  it('a task note keeps duration and Add note on one row', () => {
    const todo = {
      id: 't-short', title: 'Morning reset', is_completed: true, date: DATE, tags: [],
      timer_started_at: new Date(`${DATE}T07:12:00`).toISOString(),
      timer_ended_at: new Date(`${DATE}T07:34:00`).toISOString(),
      timer_seconds: 22 * 60, note: null, created_at: new Date(`${DATE}T07:12:00`).toISOString(), user_id: "u1",
    };
    render(
      <LanguageProvider>
        <TodayView
          selectedDate={NOW}
          onSelectedDateChange={vi.fn()}
          getMomentsForDate={(d: string) => [neighbour].filter(m => m.date === d)}
          todayMode="recap"
          historyMoments={[neighbour]}
          allMoments={[neighbour]}
          completedTodos={[todo, { ...todo, id: 't-two', title: 'Call home', timer_started_at: new Date(`${DATE}T07:40:00`).toISOString(), timer_ended_at: new Date(`${DATE}T08:06:00`).toISOString(), timer_seconds: 26 * 60 }] as never}
          allTodos={[todo] as never}
          onAddMoment={vi.fn(async () => undefined)}
          onEditMoment={vi.fn()}
          onDeleteMoment={vi.fn()}
        />
      </LanguageProvider>,
    );
    const card = screen.getAllByText('Morning reset')[0].closest('[data-testid="recap-entry"]') as HTMLElement;
    expect(card).toBeTruthy();
    expect(card.className).not.toMatch(/col-span-2/);
    const row = within(card).getByTestId('recap-meta-row');
    const toggle = within(row).getByTestId('recap-notes-toggle');
    expect(toggle).toHaveAccessibleName(/Add note/);
    expect(within(toggle).getByText(/Add note/)).not.toHaveClass('sr-only');
  });
});

describe('recap card sticker sits by the time', () => {
  it('the sticker is in the card header, not in the title row', () => {
    renderToday([neighbour, stepSession, partner]);
    const title = screen.getAllByText('Coffee')[0];
    const card = title.closest('[data-testid="recap-entry"]') as HTMLElement;
    const sticker = within(card).getByTestId('recap-sticker');
    expect(sticker.contains(title)).toBe(false);
    expect(sticker).toHaveAttribute('data-sticker', 'coffee');
    expect(within(card).queryByTestId('doodle-node')).toBeNull();
    // The title's own row holds no sticker.
    expect(title.parentElement!.querySelector('[data-testid="recap-sticker"]')).toBeNull();
    expect(title.parentElement!.children[0]).toBe(title);
  });

  it('tapping the sticker by the time still opens the full edit card', async () => {
    renderToday([neighbour, stepSession, partner]);
    const card = screen.getAllByText('Coffee')[0].closest('[data-testid="recap-entry"]') as HTMLElement;
    within(card).getByTestId('recap-sticker').closest('button')!.click();
    expect(await screen.findByTestId('moment-edit-text')).toBeInTheDocument();
  });

  it('a task done from the task list gets a category sticker too, and no plain dot', () => {
    const todo = {
      id: 't-lunch', title: 'Lunch with Sam', is_completed: true, date: DATE, tags: [],
      timer_started_at: new Date(`${DATE}T12:10:00`).toISOString(),
      timer_ended_at: new Date(`${DATE}T12:40:00`).toISOString(),
      timer_seconds: 30 * 60, note: null, created_at: new Date(`${DATE}T12:10:00`).toISOString(), user_id: 'u1',
    };
    render(
      <LanguageProvider>
        <TodayView
          selectedDate={NOW}
          onSelectedDateChange={vi.fn()}
          getMomentsForDate={() => []}
          todayMode="recap"
          historyMoments={[]}
          allMoments={[]}
          completedTodos={[todo] as never}
          allTodos={[todo] as never}
          onAddMoment={vi.fn(async () => undefined)}
          onEditMoment={vi.fn()}
          onDeleteMoment={vi.fn()}
        />
      </LanguageProvider>,
    );
    const card = screen.getAllByText('Lunch with Sam')[0].closest('[data-testid="recap-entry"]') as HTMLElement;
    expect(within(card).getAllByTestId('recap-sticker')).toHaveLength(1);
    expect(within(card).getByTestId('recap-sticker')).toHaveAttribute('data-sticker', 'meal');
    expect(within(card).queryByTestId('doodle-node')).toBeNull();
    expect(within(card).queryByTestId('recap-stream-dot')).toBeNull();
  });
});

describe('small hours are night, not morning', () => {
  it('a 00:40 entry opens under the Night phase', () => {
    const late = moment({ id: 'm-late', text: 'Still up writing', createdAt: new Date(`${DATE}T00:40:00`).toISOString() });
    renderToday([late, { ...neighbour, createdAt: new Date(`${DATE}T09:00:00`).toISOString() }]);
    const phases = screen.getAllByTestId('recap-phase').map(el => el.textContent);
    expect(phases[0]).toBe('Night');
    expect(phases).toContain('Morning');
  });
});
