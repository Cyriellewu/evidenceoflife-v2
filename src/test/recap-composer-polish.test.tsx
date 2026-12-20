import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
vi.mock('@/lib/geolocation', () => ({
  getGeoPosition: vi.fn(async () => ({ lat: 40.8, lng: -73.96 })),
  classifyGeoError: () => 'other',
}));
vi.mock('@/lib/geoClient', () => ({
  reversePlace: vi.fn(async () => ({ name: 'Joe Coffee', lat: 40.8, lng: -73.96, category: 'coffee' })),
}));
vi.mock('@/components/views/DayRouteSheet', () => ({ DayRouteCard: () => null }));

import { TodayView } from '@/components/views/TodayView';
import { LanguageProvider } from '@/hooks/useLanguage';
import { TodaySwitcherDock } from '@/components/TodaySwitcherDock';
import { useTextEntryFocus } from '@/hooks/useTextEntryFocus';

const NOW = new Date('2026-06-10T15:00:00');
const DATE = '2026-06-10';

function moment(over: Partial<Moment> & { id: string }): Moment {
  return {
    date: DATE, text: 'Morning coffee', photos: [], tags: [],
    createdAt: new Date(`${DATE}T09:00:00`).toISOString(),
    timer_started_at: null, timer_ended_at: null, timer_seconds: 0, ...over,
  } as Moment;
}

function todayTree(moments: Moment[] = []) {
  return (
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
    </LanguageProvider>
  );
}

function renderToday(moments: Moment[] = []) {
  return render(todayTree(moments));
}

beforeEach(() => {
  authValue.isDemo = false;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  localStorage.setItem('app-language', 'en');
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {} });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('Recap composer', () => {
  it('placeholder uses the normal muted-foreground level (not a faded /60)', () => {
    renderToday();
    const input = screen.getByPlaceholderText('What happened?');
    expect(input.className).toMatch(/placeholder:text-muted-foreground(\s|$)/);
    expect(input.className).not.toMatch(/placeholder:text-muted-foreground\/\d+/);
  });

  it('the box is frosted glass, not an opaque surface (phone; desktop is a ruled line)', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 390 });
    renderToday();
    const cls = screen.getByTestId('composer-box').className;
    expect(cls).toContain('glass-capsule'); // shared utility in index.css (see glass-capsule.test.tsx)
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1024 });
  });

  it('has a visible + button that opens one inline row (Photo, Link, Reminder, Place), not a sheet', async () => {
    renderToday();
    const plus = screen.getByRole('button', { name: 'Add' });
    expect(plus).toBeVisible();
    fireEvent.click(plus);
    const row = await screen.findByTestId('composer-options');
    expect(within(row).getAllByRole('button').map(b => b.textContent)).toEqual(['Photo', 'Link', 'Reminder', 'Place']);
    expect(screen.queryByRole('dialog')).toBeNull();
    // Reminder and Link open their small field in the row's place.
    fireEvent.click(within(row).getByText('Reminder'));
    expect(within(screen.getByTestId('composer-options')).getByRole('button', { name: '7d' })).toBeInTheDocument();
  });

  it('empty Recap: the animated arrow sits outside the card and is bigger', () => {
    renderToday();
    const arrow = screen.getByTestId('doodle-arrow');
    expect(screen.getByTestId('recap-empty-card')).not.toContainElement(arrow);
    expect(arrow.getAttribute('class')).toMatch(/doodle-nudge/);
    expect(arrow.getAttribute('class')).toMatch(/h-9 w-8/);
    // Sits low, close to the input it points at.
    expect(arrow.getAttribute('class')).toMatch(/\bmt-10\b/);
  });

  it('the stats line is one nowrap row; extra categories sit behind a tap', async () => {
    renderToday([
      moment({ id: 'a', text: 'Run', tags: ['fitness'], timer_started_at: `${DATE}T07:00:00`, timer_ended_at: `${DATE}T08:00:00`, timer_seconds: 3600 }),
      moment({ id: 'b', text: 'Read', tags: ['study'], timer_started_at: `${DATE}T09:00:00`, timer_ended_at: `${DATE}T09:30:00`, timer_seconds: 1800 }),
    ]);
    const line = await screen.findByTestId('recap-stats-line');
    expect(line.className).toContain('flex-nowrap');
    expect(line.className).not.toContain('flex-wrap');
    const more = screen.getByTestId('recap-stats-more');
    expect(screen.queryByTestId('recap-stats-rest')).toBeNull();
    fireEvent.click(more);
    expect(screen.getByTestId('recap-stats-rest')).toBeInTheDocument();
    expect(more).toHaveAttribute('aria-expanded', 'true');
  });

  it('day chart is labelled "Your day"', async () => {
    renderToday([
      moment({ id: 'a', text: 'Run', tags: ['fitness'], timer_started_at: `${DATE}T07:00:00`, timer_ended_at: `${DATE}T08:00:00`, timer_seconds: 3600 }),
    ]);
    const dist = await screen.findByTestId('recap-distribution');
    expect(dist).toHaveTextContent('Your day');
    expect(dist).not.toHaveTextContent(/distribution/i);
  });

  it('section labels are handwriting title3-size and flush left (no content-column indent)', async () => {
    renderToday([moment({ id: 'a', text: 'Run', timer_started_at: `${DATE}T07:00:00`, timer_ended_at: `${DATE}T08:00:00`, timer_seconds: 3600 })]);
    const phase = (await screen.findAllByTestId('recap-phase'))[0];
    expect(phase.className).toContain('text-title3');
    const row = phase.parentElement!.parentElement as HTMLElement;
    expect(row.className).not.toMatch(/\bpl-\[3\.125rem\]|sm:pl-\[5\.375rem\]/);
    expect(row.className).toContain('pl-0.5');
  });

  it('hides the day chart (and its heading) when nothing was recorded', async () => {
    renderToday([moment({ id: 'a', text: 'Note' })]);
    await screen.findAllByTestId('recap-phase');
    const dist = screen.queryByTestId('recap-distribution');
    if (dist) expect(dist.querySelectorAll('[data-testid="day-distribution-seg"]').length).toBeGreaterThan(0);
  });

  it('a moment added after load gets the sticker entrance; existing rows stay still', async () => {
    const a = moment({ id: 'a', text: 'First', timer_seconds: 1800 });
    const { rerender } = render(todayTree([a]));
    const dots = await screen.findAllByTestId('recap-sticker');
    expect(dots).toHaveLength(1);
    expect(dots[0].className).not.toContain('doodle-pop');
    const b = moment({ id: 'b', text: 'Second', createdAt: new Date(`${DATE}T10:00:00`).toISOString() });
    rerender(todayTree([a, b]));
    const after = await screen.findAllByTestId('recap-sticker');
    expect(after).toHaveLength(2);
    expect(after.filter(d => d.className.includes('doodle-pop'))).toHaveLength(1);
    expect(document.querySelectorAll('[data-fresh="true"]')).toHaveLength(1);
    expect(screen.getByText('Second').closest('[data-fresh="true"]')).not.toBeNull();
    expect(screen.getByText('First').closest('[data-fresh="true"]')).toBeNull();
  });

  it('tapping a recap photo opens the shared PhotoLightbox (doodle X), and it closes', async () => {
    renderToday([moment({ id: 'a', photos: ['user/p1.jpg'] })]);
    const thumb = await screen.findByTestId('photo-thumb');
    fireEvent.click(thumb.querySelector('img') ?? thumb);
    const box = await screen.findByTestId('photo-lightbox');
    expect(box.querySelector('.doodle-x-in')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByTestId('photo-lightbox')).toBeNull();
  });

  it('the hero photo is wider than the date column on phone', () => {
    renderToday();
    // The header is a grid: painting column first (64% on phone), date column takes the rest.
    const grid = screen.getByTestId('today-header').firstElementChild;
    expect(grid?.className).toContain('grid-cols-[64%_minmax(0,1fr)]');
  });

  it.each([
    ['a single photo', ['user/photo-1.jpg']],
    ['several photos', ['user/photo-1.jpg', 'user/photo-2.jpg', 'user/photo-3.jpg']],
  ])('tapping %s opens the viewer without opening the editor or focusing a field', async (_label, photos) => {
    renderToday([moment({ id: 'm1', photos })]);
    const thumb = (await screen.findAllByTestId('photo-thumb'))[0];
    const img = thumb.querySelector('img') ?? thumb;
    fireEvent.click(img);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByTestId('moment-edit-text')).toBeNull();
    const active = document.activeElement;
    expect(active?.tagName).not.toBe('TEXTAREA');
    expect(active?.tagName).not.toBe('INPUT');
    await waitFor(() => expect(screen.queryByTestId('moment-edit-text')).toBeNull());
  });
});

describe('TodaySwitcherDock typing and collapse', () => {
  const props = { pane: 'timeline' as const, todayMode: 'plan' as const, onTodayModeChange: vi.fn(), onExpand: vi.fn() };

  it('is hidden while a text field has focus', () => {
    const { rerender } = render(<LanguageProvider><TodaySwitcherDock {...props} state="expanded" /></LanguageProvider>);
    expect(screen.getByTestId('today-switcher-dock')).toHaveAttribute('data-state', 'expanded');
    rerender(<LanguageProvider><TodaySwitcherDock {...props} state="expanded" typing /></LanguageProvider>);
    const dock = screen.getByTestId('today-switcher-dock');
    expect(dock).toHaveAttribute('data-state', 'hidden');
    expect(dock).toHaveAttribute('aria-hidden', 'true');
    expect(dock.className).toContain('opacity-0');
  });

  it('collapsed on scroll: a small pill with the pane\'s word that expands on tap', () => {
    const onExpand = vi.fn();
    render(<LanguageProvider><TodaySwitcherDock {...props} onExpand={onExpand} state="collapsed" /></LanguageProvider>);
    const chip = screen.getByTestId('today-switcher-chip');
    expect(chip.querySelector('[data-testid="switcher-word"]')).not.toBeNull();
    expect(chip.textContent).toBe('Timeline');
    expect(chip).toHaveAccessibleName(/show view switcher/);
    fireEvent.click(chip);
    expect(onExpand).toHaveBeenCalled();
  });

  it('motion honours reduced motion', () => {
    render(<LanguageProvider><TodaySwitcherDock {...props} state="expanded" /></LanguageProvider>);
    expect(screen.getByTestId('today-switcher-dock').className).toContain('motion-reduce:transition-none');
  });
});

describe('useTextEntryFocus', () => {
  function Probe() {
    const typing = useTextEntryFocus(true);
    return <div><output data-testid="typing-state">{typing ? 'yes' : 'no'}</output><textarea aria-label="t" /><button type="button">b</button></div>;
  }
  it('is true while a textarea is focused and false after focusing a button', async () => {
    render(<Probe />);
    const state = () => screen.getByTestId('typing-state').textContent;
    expect(state()).toBe('no');
    act(() => { screen.getByLabelText('t').focus(); });
    expect(state()).toBe('yes');
    act(() => { screen.getByRole('button', { name: 'b' }).focus(); });
    expect(state()).toBe('no');
  });
});
