import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Moment } from '@/types';

const { authValue } = vi.hoisted(() => ({
  authValue: { user: { id: 'demo-user' } as { id: string } | null, isDemo: true, authReady: true },
}));
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  return { supabase: createSupabaseMock().supabase };
});
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));

import { DuesView } from '@/components/views/DuesView';
import { LifeHeatmap } from '@/components/today/LifeHeatmap';
import { LanguageProvider } from '@/hooks/useLanguage';
import { buildRecentDigest } from '@/lib/recentDigest';
import { demoAnchorDate } from '@/lib/demoAnchor';

// The real clock is long past the demo's pinned day (8 Apr 2026).
const REAL_NOW = new Date('2026-12-17T10:00:00');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(REAL_NOW);
  localStorage.clear();
  localStorage.setItem('app-language', 'en');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  authValue.isDemo = true;
});

describe('the public demo uses one frozen "now"', () => {
  it('Upcoming counts demo deadlines from the pinned day, not the real date', async () => {
    render(<LanguageProvider><DuesView onBack={() => {}} initialMode="deadline" lockedMode /></LanguageProvider>);
    const essay = await screen.findByText('Essay draft');
    expect(essay).toBeTruthy();
    // Only the book return (due the day before the pinned day) is overdue, by a day, not 254.
    expect(document.body.textContent).not.toMatch(/due \d{2,}d ago/);
    // No-shame rule: a past deadline is stated ("due 1d ago"), never "overdue".
    expect(document.body.textContent).not.toMatch(/overdue/);
    expect(document.body.textContent).toContain("Essay draftFri · 2 days left");
    expect(document.body.textContent).toMatch(/Return library booksApr 7 · due \dd ago/);
    expect(document.body.textContent).toMatch(/This week/);
  });

  it('the activity heatmap ends on the pinned day', () => {
    const moments = [{ id: 'm', date: '2026-04-07', text: 'x', tags: [], photos: [] } as unknown as Moment];
    const { container } = render(<LifeHeatmap allMoments={moments} today={demoAnchorDate()} />);
    const days = Array.from(container.querySelectorAll('[data-testid="life-heatmap-cell"]'))
      .map(el => (el.getAttribute('title') ?? '').split('\n')[0]);
    expect(days).toContain('2026-04-07');
    // The grid runs to the end of the pinned week (Monday-first: Sun Apr 12), never into the real December.
    expect(days.every(d => d <= '2026-04-12')).toBe(true);
  });

  it('Recent never lists days after the pinned day', () => {
    const mk = (id: string, date: string) =>
      ({ id, date, createdAt: `${date}T09:00:00`, text: id, tags: [], photos: [] }) as unknown as Moment;
    const digest = buildRecentDigest([mk('a', '2026-04-08'), mk('b', '2026-04-09')], demoAnchorDate(), 3, { hideFuture: true });
    expect(digest.days.map(d => d.key)).toEqual(['2026-04-08']);
  });
});
