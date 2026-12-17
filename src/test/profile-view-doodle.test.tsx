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

describe('ProfileView recent digest', () => {
  it('shows one sticker per active day with a headline, no per-entry rows and no Show more', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 2, 6, 12));
    renderProfile();
    vi.useRealTimers();
    const tl = screen.getByTestId('recent-timeline');
    const days = screen.getAllByTestId('recent-day');
    expect(days).toHaveLength(2);
    days.forEach(d => {
      expect(d.querySelectorAll('[data-testid="recap-sticker"]')).toHaveLength(1);
      expect(d.querySelectorAll('[data-testid="doodle-node"]')).toHaveLength(0);
    });
    expect(screen.queryAllByTestId('recent-item')).toHaveLength(0);
    expect(screen.queryByText(/Show \d+ more/)).toBeNull();
    expect(within(days[0]).getByText('Thu, Mar 5')).toBeTruthy();
    expect(within(days[0]).getByText('Walked the canal')).toBeTruthy();
    expect(within(days[0]).getByText(/\+1 more/)).toBeTruthy();
    expect(within(days[0]).queryByText('Lunch')).toBeNull();
    expect(screen.getByTestId('recent-week').textContent).toContain('This week: 1 day, 2 moments');
  });

  it('draws each recent day as a journal card (the Recap StreamNode) with the day on its header', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 2, 6, 12));
    renderProfile();
    vi.useRealTimers();
    const cards = within(screen.getByTestId('recent-timeline')).getAllByTestId('recap-entry');
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByText('Thu, Mar 5')).toBeTruthy();
    expect(within(cards[0]).getByText('Walked the canal')).toBeTruthy();
    expect(within(cards[1]).getByText('Sat, Feb 14')).toBeTruthy();
    // Both days carry photos, so the card is taped like a pasted print.
    cards.forEach(c => expect(c.querySelector('[data-testid="recap-washi"]')).toBeTruthy());
  });

  it('expands a day inline on tap and opens its photos in the lightbox', () => {
    renderProfile();
    const day = screen.getAllByTestId('recent-day')[0];
    fireEvent.click(within(day).getByTestId('recent-day-toggle'));
    expect(within(day).getByText('Lunch')).toBeTruthy();
    fireEvent.click(within(day).getAllByRole('button', { name: 'View photos' })[0]);
    expect(screen.getByTestId('photo-lightbox')).toBeTruthy();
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

describe('ProfileView journal page', () => {
  it('has no rounded-3xl card frames or boxed stat strip; sections are handwritten headings under a short sprig, not a full-width rule', () => {
    const { container } = renderProfile();
    expect(container.innerHTML).not.toContain('rounded-3xl');
    expect(container.querySelector('.divide-x')).toBeNull();
    const heading = screen.getByRole('heading', { name: 'Photos' });
    expect(heading.className).toContain('font-handwriting');
    const section = heading.closest('section');
    expect(section?.className).not.toContain('border-t');
    expect(section?.querySelector('[data-doodle="dd-27"]')).not.toBeNull();
    expect(heading.closest('section')?.className).not.toMatch(/rounded|bg-|shadow/);
  });

  it('keeps the settings button and the stats as one handwritten sentence', () => {
    renderProfile();
    expect(screen.getByRole('button', { name: 'Settings' })).toBeTruthy();
    expect(screen.getByTestId('profile-summary').className).toContain('font-handwriting');
  });
});
