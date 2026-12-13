import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

function renderToday(moments: Moment[] = []) {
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

  it('the box is frosted glass, not an opaque surface', () => {
    renderToday();
    expect(screen.getByTestId('composer-box').className).toContain('glass-thin');
  });

  it('has a visible + button that opens the menu', async () => {
    renderToday();
    const plus = screen.getByRole('button', { name: 'Add' });
    expect(plus).toBeVisible();
    fireEvent.click(plus);
    expect(await screen.findByText('Photo')).toBeInTheDocument();
  });

  it('empty Recap has no floating doodle arrow', () => {
    renderToday();
    expect(screen.queryByTestId('doodle-arrow')).toBeNull();
  });

  it('tapping a photo opens the viewer without opening the editor or focusing a field', async () => {
    renderToday([moment({ id: 'm1', photos: ['user/photo-1.jpg'] })]);
    const thumb = await screen.findByTestId('photo-thumb');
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

  it('collapsed on scroll: a small hand-drawn icon button (no text) that expands on tap', () => {
    const onExpand = vi.fn();
    render(<LanguageProvider><TodaySwitcherDock {...props} onExpand={onExpand} state="collapsed" /></LanguageProvider>);
    const chip = screen.getByTestId('today-switcher-chip');
    expect(chip.querySelector('[data-testid="switcher-doodle"]')).not.toBeNull();
    expect(chip.textContent).toBe('');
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
