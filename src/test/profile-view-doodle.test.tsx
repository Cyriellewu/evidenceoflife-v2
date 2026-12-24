import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ProfileView } from '@/components/views/ProfileView';
import { CircularTimeRing } from '@/components/CircularTimeRing';
import type { Moment } from '@/types';

vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: vi.fn() }, from: vi.fn() } }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));
const duesRef = vi.hoisted(() => ({ dues: [] as unknown[] }));
vi.mock('@/hooks/useDues', () => ({ useDues: () => ({ dues: duesRef.dues }) }));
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

describe('ProfileView coming up', () => {
  it('lists only deadlines from today on, never past-due ones (no-shame rule)', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 2, 6, 12));
    duesRef.dues = [
      { id: 'a', title: 'Old library books', due_date: '2026-03-02T10:00:00', is_completed: false, steps: [] },
      { id: 'b', title: 'Essay draft', due_date: '2026-03-09T10:00:00', is_completed: false, steps: [] },
    ];
    try {
      renderProfile();
      const list = screen.getByTestId('profile-coming-up');
      expect(within(list).getByText('Essay draft')).toBeTruthy();
      expect(within(list).queryByText('Old library books')).toBeNull();
    } finally {
      duesRef.dues = [];
      vi.useRealTimers();
    }
  });
});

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
  it('shows one headline per active day, no per-entry rows, no Show more, and no sticker art', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 2, 6, 12));
    renderProfile();
    vi.useRealTimers();
    const days = screen.getAllByTestId('recent-day');
    expect(days).toHaveLength(2);
    // Profile A without stickers (owner): no Recap sticker on a recent day.
    expect(screen.getByTestId('recent-timeline').querySelectorAll('[data-testid="recap-sticker"]')).toHaveLength(0);
    expect(screen.queryAllByTestId('recent-item')).toHaveLength(0);
    expect(screen.queryByText(/Show \d+ more/)).toBeNull();
    expect(within(days[0]).getByText('Thu, Mar 5')).toBeTruthy();
    expect(within(days[0]).getByText('Walked the canal')).toBeTruthy();
    expect(within(days[0]).getByText(/\+1 more/)).toBeTruthy();
    expect(within(days[0]).queryByText('Lunch')).toBeNull();
    // No-shame rule: no "This week: d days, m moments" tally above the days.
    expect(screen.queryByTestId('recent-week')).toBeNull();
    expect(document.body.textContent).not.toMatch(/This week: \d/);
  });

  it('writes each recent day straight on the page (no grey paper box) with its photos as small tilted prints', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 2, 6, 12));
    renderProfile();
    vi.useRealTimers();
    const tl = screen.getByTestId('recent-timeline');
    expect(within(tl).queryAllByTestId('recap-entry')).toHaveLength(0);
    const days = screen.getAllByTestId('recent-day');
    days.forEach(d => {
      expect(d.className).not.toMatch(/recap-card|bg-|rounded/);
      expect(d.firstElementChild?.className ?? '').not.toMatch(/recap-card|bg-/);
    });
    const prints = within(days[0]).getAllByRole('button', { name: 'View photos' });
    expect(prints).toHaveLength(2);
    prints.forEach(p => expect(p.style.transform).toMatch(/^rotate\(-?\d/));
    // No truncation of the headline.
    expect(within(days[0]).getByText('Walked the canal').className).not.toMatch(/line-clamp|truncate/);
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
  it('has no card frames or divider lines: sections are handwritten headings written on the page (Profile A)', () => {
    const { container } = renderProfile();
    expect(container.innerHTML).not.toContain('rounded-3xl');
    expect(container.querySelector('.divide-x')).toBeNull();
    const heading = screen.getByRole('heading', { name: 'Photos' });
    expect(heading.className).toContain('font-handwriting');
    const section = heading.closest('section');
    expect(section?.className).not.toContain('border-t');
    // Profile A has no divider of any kind: no sprig, no wavy rule, no hairline before Settings.
    expect(container.querySelector('[data-doodle="dd-27"]')).toBeNull();
    expect(container.querySelector('[data-testid="doodle-divider"]')).toBeNull();
    expect(screen.getByTestId('profile-settings-row').className).not.toContain('border-t');
    expect(heading.closest('section')?.className).not.toMatch(/rounded|bg-|shadow/);
  });

  it('tapes the cover on the page as a print, with no Settings button on it (pm-17)', () => {
    renderProfile();
    const print = screen.getByTestId('profile-cover-print');
    expect(print.querySelector('[data-testid="washi-tape"]')).toBeTruthy();
    expect(print.style.transform).toMatch(/rotate/);
    expect(within(screen.getByTestId('profile-hero')).queryByRole('button', { name: 'Settings' })).toBeNull();
  });

  it('lays real photos out as tilted, taped prints with deterministic angles, and leaves keepsake cut-outs out', () => {
    const withKeepsake = [...moments, { ...m('4', '2026-03-05T15:00:00', 'Kept the cup', ['sticker.webp']), tags: ['keepsake'] }];
    const { unmount } = render(<ProfileView stats={{ daysRecorded: 2, momentsCaptured: 4, placesVisited: 0, tasksDone: 0 }} moments={withKeepsake} dayRecords={new Map()} getMomentsForDate={() => []} />);
    const prints = screen.getAllByTestId('profile-photo-print');
    expect(prints.map(p => p.querySelector('img')?.getAttribute('data-src'))).toEqual(['p2.jpg', 'p1.jpg', 'p3.jpg']);
    prints.forEach(p => expect(p.querySelector('[data-testid="washi-tape"]')).toBeTruthy());
    const angles = prints.map(p => p.style.transform);
    expect(screen.getByRole('button', { name: /^All 3/ })).toBeTruthy();
    expect(document.querySelector('[data-src="sticker.webp"]')).toBeNull();
    unmount();
    render(<ProfileView stats={{ daysRecorded: 2, momentsCaptured: 4, placesVisited: 0, tasksDone: 0 }} moments={withKeepsake} dayRecords={new Map()} getMomentsForDate={() => []} />);
    expect(screen.getAllByTestId('profile-photo-print').map(p => p.style.transform)).toEqual(angles);
  });

  it('keeps the settings button and the stats as one small handwritten sentence, never "0m"', () => {
    renderProfile();
    expect(screen.getByRole('button', { name: 'Settings' })).toBeTruthy();
    const summary = screen.getByTestId('profile-summary');
    expect(summary.className).toContain('font-handwriting');
    expect(summary.className).toContain('text-subhead');
    expect(summary.textContent).toBe('2 days recorded so far.');
    expect(summary.textContent).not.toMatch(/\b0m\b/);
  });
});
