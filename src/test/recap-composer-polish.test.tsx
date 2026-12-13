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
    const cls = screen.getByTestId('composer-box').className;
    expect(cls).toContain('glass-thin');
    // Heavier glass tint + stronger blur and a hairline ring, drawn from the glass tokens.
    expect(cls).toContain('--glass-thin-bg:var(--glass-base-bg)');
    expect(cls).toContain('--glass-thin-blur:20px');
    expect(cls).toContain('ring-1');
  });

  it('has a visible + button that opens the menu', async () => {
    renderToday();
    const plus = screen.getByRole('button', { name: 'Add' });
    expect(plus).toBeVisible();
    fireEvent.click(plus);
    expect(await screen.findByText('Photo')).toBeInTheDocument();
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

  it('the hero photo is wider than the date column on phone', () => {
    const { container } = renderToday();
    const hero = container.querySelector('div.relative.flex-shrink-0.overflow-hidden.rounded-2xl');
    expect(hero?.className).toContain('w-[64%]');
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

  it('collapsed on scroll: a small hand-drawn icon button (no text) that expands on tap', () => {
    const onExpand = vi.fn();
    render(<LanguageProvider><TodaySwitcherDock {...props} onExpand={onExpand} state="collapsed" /></LanguageProvider>);
    const chip = screen.getByTestId('today-switcher-chip');
    expect(chip.querySelector('[data-testid="switcher-doodle"]')).not.toBeNull();
    expect(chip.querySelector('svg')).not.toBeNull();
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

describe('Recap day summary line', () => {
  it('renders once, as a single truncated line above the stats', async () => {
    renderToday([
      moment({ id: 'a', text: 'Standup', tags: ['work'] }),
      moment({ id: 'b', text: 'Review', tags: ['work'], createdAt: new Date(`${DATE}T10:00:00`).toISOString() }),
    ]);
    const lines = await screen.findAllByTestId('recap-summary-line');
    expect(lines).toHaveLength(1);
    expect(lines[0].textContent).toBe('A work-heavy morning.');
    expect(lines[0].className).toContain('truncate');
    expect(lines[0].className).toContain('whitespace-nowrap');
    expect(lines[0].className).toContain('text-subhead');
    expect(lines[0].className).not.toMatch(/\bline-clamp|whitespace-normal/);
    const stats = screen.getByTestId('recap-stats-line');
    expect(lines[0].compareDocumentPosition(stats) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('renders nothing on an empty day', () => {
    renderToday([]);
    expect(screen.queryByTestId('recap-summary-line')).toBeNull();
  });
});
