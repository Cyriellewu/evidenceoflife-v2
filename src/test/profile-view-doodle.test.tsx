import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ProfileView } from '@/components/views/ProfileView';
import { CircularTimeRing } from '@/components/CircularTimeRing';
import type { Moment } from '@/types';

vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: vi.fn() }, from: vi.fn() } }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));
vi.mock('@/hooks/useDues', () => ({ useDues: () => ({ dues: [] }) }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));
vi.mock('@/components/today/LifeHeatmap', () => ({ LifeHeatmap: () => null }));
vi.mock('@/components/views/LifeCalendar', () => ({ LifeCalendar: () => null }));
vi.mock('@/components/StorageImage', () => ({
  StorageImage: ({ src, ...rest }: { src: string }) => <img data-testid="photo" data-src={src} alt="" {...rest} />,
}));

const m = (id: string, createdAt: string, text: string, photos: string[] = []): Moment => ({
  id, date: createdAt.slice(0, 10), createdAt, text, photos,
});

const moments = [
  m('1', '2026-03-05T10:00:00', 'Walked the canal', ['p1.jpg']),
  m('2', '2026-03-05T12:00:00', 'Lunch', ['p2.jpg']),
  m('3', '2026-02-14T09:00:00', 'Coffee with Sam', ['p3.jpg']),
];

const renderProfile = () =>
  render(<ProfileView stats={{ daysRecorded: 2, momentsCaptured: 3, placesVisited: 0, tasksDone: 0 }} moments={moments} dayRecords={new Map()} getMomentsForDate={() => []} />);

describe('ProfileView photos', () => {
  it('groups the album by month, newest first, with a doodle underline per month title', () => {
    renderProfile();
    fireEvent.click(screen.getByRole('button', { name: /^All 3/ }));
    const months = screen.getAllByTestId('photo-month');
    expect(months).toHaveLength(2);
    expect(within(months[0]).getByRole('heading', { name: 'March 2026' })).toBeTruthy();
    expect(within(months[1]).getByRole('heading', { name: 'February 2026' })).toBeTruthy();
    expect(months[0].querySelector('[data-testid="doodle-underline"]')).toBeTruthy();
    expect(months[0].querySelectorAll('img')).toHaveLength(2);
    expect(months[0].querySelector('img')?.getAttribute('loading')).toBe('lazy');
  });

  it('opens a tapped photo in the lightbox and closes it on a backdrop tap', () => {
    renderProfile();
    fireEvent.click(screen.getByRole('button', { name: /^All 3/ }));
    fireEvent.click(within(screen.getAllByTestId('photo-month')[0]).getAllByRole('button')[0]);
    const box = screen.getByTestId('photo-lightbox');
    fireEvent.click(box);
    expect(screen.queryByTestId('photo-lightbox')).toBeNull();
  });
});

describe('ProfileView recent list', () => {
  it('is a doodle timeline grouped by day with a wavy rail and a node per item', () => {
    renderProfile();
    const tl = screen.getByTestId('recent-timeline');
    expect(tl.querySelector('[data-testid="doodle-wavy-line"]')).toBeTruthy();
    expect(screen.getAllByTestId('recent-day')).toHaveLength(2);
    const items = screen.getAllByTestId('recent-item');
    expect(items).toHaveLength(3);
    items.forEach(i => expect(i.querySelector('[data-testid="doodle-node"]')).toBeTruthy());
    expect(within(tl).getByText('Walked the canal')).toBeTruthy();
    expect(within(screen.getAllByTestId('recent-day')[0]).getByText('Thu, Mar 5')).toBeTruthy();
  });
});

describe('CircularTimeRing awake stat', () => {
  it('uses the app type family and scale, not a one-off font', () => {
    render(<CircularTimeRing wakeHour={8} wakeMinute={0} bedtimeHour={23} bedtimeMinute={30} lang="en" onWakeChange={() => {}} onBedtimeChange={() => {}} />);
    const big = screen.getByTestId('awake-duration');
    expect(big.textContent).toBe('15h30');
    expect(big.getAttribute('font-family')).toBeNull();
    expect(big.getAttribute('class')).toContain('text-title1');
    expect(screen.getByTestId('awake-label').getAttribute('class')).toContain('text-caption');
    expect(document.body.innerHTML).not.toContain('Outfit');
  });
});
