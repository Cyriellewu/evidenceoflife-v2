import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Tapping a moment block on the Plan timeline opens that moment's card (the
// Calendar's event card). Tapping a thumbnail in the card opens the photo viewer.
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  return { supabase: createSupabaseMock().supabase };
});
const { authValue } = vi.hoisted(() => ({ authValue: { user: null, isDemo: true, authReady: true } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));
vi.mock('@/components/StorageImage', () => ({
  StorageImage: ({ src, alt }: { src: string; alt?: string }) => <img data-testid="storage-img" src={src} alt={alt ?? ''} />,
}));

import { PlanTimelineView } from '@/components/views/PlanTimelineView';
import { LanguageProvider } from '@/hooks/useLanguage';
import type { Moment } from '@/types';

const TODAY = '2026-06-10';

function moment(over: Partial<Moment>): Moment {
  return {
    id: 'm1', date: TODAY, text: 'Stopped by the bakery', photos: [], createdAt: `${TODAY}T09:00:00`,
    timer_started_at: `${TODAY}T09:00:00`, timer_ended_at: `${TODAY}T09:45:00`, timer_seconds: 2700, ...over,
  } as Moment;
}

function setup(moments: Moment[]) {
  return render(
    <LanguageProvider>
      <PlanTimelineView todos={[]} moments={moments} date={TODAY} onUpdateTodo={vi.fn()} onAddTodo={vi.fn(async () => undefined)} onDropTodo={vi.fn()} onUpdateMoment={vi.fn()} onDeleteMoment={vi.fn()} />
    </LanguageProvider>,
  );
}

const momentBlock = () => document.querySelector('[data-plan-block="true"]') as HTMLElement;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(new Date(`${TODAY}T12:00:00`));
  localStorage.setItem('app-language', 'en');
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Plan timeline moment card', () => {
  it('opens the moment card, not the photo viewer, when a block with photos is tapped', () => {
    setup([moment({ photos: ['https://example.test/a.jpg', 'https://example.test/b.jpg'], location: { name: 'Corner Bakery', lat: 1, lng: 2 } })]);
    fireEvent.click(momentBlock());
    const card = screen.getByTestId('event-detail-popup');
    expect(within(card).getByText('Stopped by the bakery')).toBeTruthy();
    expect(within(card).getByText('Corner Bakery')).toBeTruthy();
    expect(within(card).getByTestId('event-duration').textContent).toContain('45m');
    expect(screen.queryByTestId('photo-lightbox')).toBeNull();
  });

  it('opens the photo viewer at the tapped thumbnail', () => {
    setup([moment({ photos: ['https://example.test/a.jpg', 'https://example.test/b.jpg'] })]);
    fireEvent.click(momentBlock());
    const card = screen.getByTestId('event-detail-popup');
    const thumbs = within(card).getAllByRole('button').filter(b => b.querySelector('img'));
    expect(thumbs).toHaveLength(2);
    fireEvent.click(thumbs[1]);
    const box = screen.getByTestId('photo-lightbox');
    expect(within(box).getAllByTestId('storage-img')[0].getAttribute('src')).toBe('https://example.test/b.jpg');
  });

  it('opens the same card for a moment without photos', () => {
    setup([moment({ photos: [] })]);
    fireEvent.click(momentBlock());
    expect(within(screen.getByTestId('event-detail-popup')).getByText('Stopped by the bakery')).toBeTruthy();
    expect(screen.queryByTestId('photo-lightbox')).toBeNull();
  });

  it('does not focus any input when the card opens', () => {
    setup([moment({ photos: ['https://example.test/a.jpg'] })]);
    fireEvent.click(momentBlock());
    expect(document.activeElement?.tagName).not.toBe('INPUT');
    expect(document.activeElement?.tagName).not.toBe('TEXTAREA');
  });
});
