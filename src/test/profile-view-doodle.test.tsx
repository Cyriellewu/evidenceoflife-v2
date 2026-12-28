import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ProfileView } from '@/components/views/ProfileView';
import { CircularTimeRing } from '@/components/CircularTimeRing';
import type { Moment } from '@/types';

vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: vi.fn() }, from: vi.fn() } }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));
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
  render(<ProfileView stats={{ daysRecorded: 2, momentsCaptured: 3, placesVisited: 0, tasksDone: 0 }} moments={moments} />);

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

  it('has a compact header (avatar, name, one line) with no cover print and no Settings button on it (pm-17)', () => {
    renderProfile();
    expect(screen.queryByTestId('profile-cover-print')).toBeNull();
    const hero = screen.getByTestId('profile-hero');
    expect(within(hero).getByRole('heading', { level: 1 })).toBeTruthy();
    expect(within(hero).queryByRole('button', { name: 'Settings' })).toBeNull();
  });

  it('lays real photos out as tilted, taped prints with deterministic angles, and leaves keepsake cut-outs out', () => {
    const withKeepsake = [...moments, { ...m('4', '2026-03-05T15:00:00', 'Kept the cup', ['sticker.webp']), tags: ['keepsake'] }];
    const { unmount } = render(<ProfileView stats={{ daysRecorded: 2, momentsCaptured: 4, placesVisited: 0, tasksDone: 0 }} moments={withKeepsake} />);
    const prints = screen.getAllByTestId('profile-photo-print');
    expect(prints.map(p => p.querySelector('img')?.getAttribute('data-src'))).toEqual(['p2.jpg', 'p1.jpg', 'p3.jpg']);
    prints.forEach(p => expect(p.querySelector('[data-testid="washi-tape"]')).toBeTruthy());
    const angles = prints.map(p => p.style.transform);
    expect(screen.getByRole('button', { name: /^All 3/ })).toBeTruthy();
    expect(document.querySelector('[data-src="sticker.webp"]')).toBeNull();
    unmount();
    render(<ProfileView stats={{ daysRecorded: 2, momentsCaptured: 4, placesVisited: 0, tasksDone: 0 }} moments={withKeepsake} />);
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
