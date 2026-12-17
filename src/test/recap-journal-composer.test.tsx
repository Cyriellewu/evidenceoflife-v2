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


describe('Recap composer is a journal line on desktop, glass on a phone', () => {
  const setWidth = (w: number) => Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: w });
  afterEach(() => setWidth(1024));

  it('desktop: one ruled line, no glass pill and no fade strip', () => {
    setWidth(1280);
    renderToday();
    const box = screen.getByTestId('composer-box');
    expect(box).toHaveAttribute('data-variant', 'ruled');
    expect(box.className).not.toContain('glass-capsule');
    expect(screen.queryByTestId('composer-fade')).toBeNull();
  });

  it('phone: unchanged, still the frosted glass pill', () => {
    setWidth(390);
    renderToday();
    const box = screen.getByTestId('composer-box');
    expect(box).not.toHaveAttribute('data-variant');
    expect(box.className).toContain('glass-capsule');
  });

  it('time-of-day headings are handwriting with a short underline, not a full-width rule', () => {
    setWidth(1280);
    renderToday([moment({ id: 'm1' })]);
    const phase = screen.getByTestId('recap-phase');
    expect(phase.className).toContain('font-handwriting');
    expect(phase.querySelector('[data-testid="doodle-underline"]')).not.toBeNull();
    expect(phase.parentElement?.parentElement?.querySelector('[class*="flex-1"][class*="border-border"]')).toBeNull();
  });
});
