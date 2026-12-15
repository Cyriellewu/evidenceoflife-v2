import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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

import { DoodlePhaseIcon, phaseForHour, type DoodlePhase } from '@/components/DoodlePhaseIcon';
import { DoodleTagLabel } from '@/components/DoodleEmoji';
import { TodayView } from '@/components/views/TodayView';
import { LanguageProvider } from '@/hooks/useLanguage';

const DATE = '2026-06-10';
const NOW = new Date(`${DATE}T15:00:00`);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  localStorage.setItem('app-language', 'en');
  sessionStorage.clear();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe('DoodlePhaseIcon', () => {
  const PHASES: DoodlePhase[] = ['morning', 'midday', 'afternoon', 'evening', 'night', 'anytime'];

  it.each(PHASES)('draws %s as a decorative svg with its own shape', (phase) => {
    const { container } = render(<DoodlePhaseIcon phase={phase} />);
    const svg = screen.getByTestId('doodle-phase-icon');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(svg.getAttribute('stroke')).toBe('currentColor');
    expect(svg.getAttribute('stroke-width')).toBe('1.6');
    expect(container.querySelectorAll('path').length).toBeGreaterThan(0);
    expect(container.innerHTML).not.toMatch(/#[0-9a-f]{3,6}/i);
  });

  it('every phase has a distinct outline', () => {
    const outlines = PHASES.map((phase) => {
      const { container, unmount } = render(<DoodlePhaseIcon phase={phase} />);
      const d = [...container.querySelectorAll('path')].at(-1)!.getAttribute('d');
      unmount();
      return d;
    });
    expect(new Set(outlines).size).toBe(PHASES.length);
  });

  it('maps hours to the Recap phases', () => {
    expect([6, 12, 14, 17, 20, 23].map(phaseForHour)).toEqual(['morning', 'midday', 'afternoon', 'evening', 'night', 'night']);
    expect(phaseForHour(11)).toBe('morning');
    // 凌晨 entries belong to the night, not the morning.
    expect([0, 1, 3, 4].map(phaseForHour)).toEqual(['night', 'night', 'night', 'night']);
    expect(phaseForHour(5)).toBe('morning');
    expect(phaseForHour(13)).toBe('midday');
    expect(phaseForHour(16)).toBe('afternoon');
    expect(phaseForHour(19)).toBe('evening');
  });
});

describe('quick-tag labels', () => {
  it.each(['🏋️ Gym', '📚 Study', '🍳 Dine', '☕ Coffee', '🚶 Walk', '🧹 Clean', '🛒 Shop', '💼 Work', '💻 Code', '🎨 Art', '📞 Call'])(
    '%s renders a doodle plus its word, no native emoji',
    (tag) => {
      const { container } = render(<span><DoodleTagLabel tag={tag} /></span>);
      expect(container.querySelectorAll('[data-testid="doodle-emoji"]')).toHaveLength(1);
      expect(container.querySelector('[data-testid="native-emoji"]')).toBeNull();
      expect(container.textContent).toBe(tag.split(' ')[1]);
    },
  );

  it('keeps a user-typed emoji native', () => {
    const { container } = render(<span><DoodleTagLabel tag="🦄 Magic" /></span>);
    expect(container.querySelector('[data-testid="doodle-emoji"]')).toBeNull();
    expect(container.querySelector('[data-testid="native-emoji"]')?.textContent).toBe('🦄');
    expect(container.textContent).toContain('Magic');
  });
});

describe('Today composer and Recap use the doodles', () => {
  const moment = (over: Partial<Moment> & { id: string }): Moment => ({
    date: DATE, text: 'Breakfast', photos: [], tags: [], createdAt: new Date(`${DATE}T09:30:00`).toISOString(),
    timer_started_at: null, timer_ended_at: null, timer_seconds: 0, ...over,
  } as Moment);

  const renderToday = (moments: Moment[], todayMode: 'recap' | 'plan' = 'recap') => render(
    <LanguageProvider>
      <TodayView
        selectedDate={NOW}
        onSelectedDateChange={vi.fn()}
        getMomentsForDate={(d: string) => moments.filter(m => m.date === d)}
        todayMode={todayMode}
        historyMoments={moments}
        allMoments={moments}
        completedTodos={[]}
        allTodos={[]}
        onAddMoment={vi.fn(async () => undefined)}
        onEditMoment={vi.fn()}
        onDeleteMoment={vi.fn()}
      />
    </LanguageProvider>,
  );

  it('each phase heading carries the doodle for its hour and no dot', () => {
    renderToday([
      moment({ id: 'a' }),
      moment({ id: 'b', text: 'Walk', createdAt: new Date(`${DATE}T12:30:00`).toISOString() }),
      moment({ id: 'c', text: 'Tea', createdAt: new Date(`${DATE}T21:00:00`).toISOString() }),
    ]);
    const phases = screen.getAllByTestId('recap-phase');
    const seen = phases.map((el) => ({
      label: el.textContent,
      icon: within(el.parentElement as HTMLElement).getByTestId('doodle-phase-icon').getAttribute('data-phase'),
    }));
    expect(seen).toEqual([
      { label: 'Morning', icon: 'morning' },
      { label: 'Midday', icon: 'midday' },
      { label: 'Night', icon: 'night' },
    ]);
    // The heading label keeps its headline size.
    expect(phases[0].className).toContain('text-headline');
  });

  it('a tag chip under a moment shows the doodle, not the native emoji', () => {
    renderToday([moment({ id: 'a', text: 'Leg day', tags: ['🏋️ Gym'], timer_seconds: 1800 })]);
    const chip = screen.getByText('Gym').parentElement as HTMLElement;
    expect(within(chip).getByTestId('doodle-emoji').getAttribute('aria-label')).toBe('Gym');
    expect(chip.textContent).not.toContain('🏋');
  });

  it('the auto-detected tag chip above the composer shows the doodle', () => {
    renderToday([]);
    const box = screen.getByPlaceholderText('What happened?');
    fireEvent.change(box, { target: { value: 'coffee with Sam' } });
    const label = screen.getAllByText('Coffee').find(el => el.closest('span.rounded-full'));
    expect(label).toBeTruthy();
    const chip = label!.closest('span.rounded-full') as HTMLElement;
    expect(within(chip).getByTestId('doodle-emoji')).toBeTruthy();
    expect(chip.textContent).not.toContain('☕');
  });
});
