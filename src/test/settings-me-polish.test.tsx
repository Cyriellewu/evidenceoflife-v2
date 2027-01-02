import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/hooks/useTheme';
import { AccentColorProvider } from '@/hooks/useAccentColor';
import { SettingsPanel } from '@/components/profile/SettingsPanel';
import { ProfileView } from '@/components/views/ProfileView';
import { MonthStrip, monthStripAnchor } from '@/components/profile/MonthStrip';
import type { Moment } from '@/types';

// Owner (2027-01): "Settings is also really ugly" and the Me page is "too bare".
// Synthetic data only.
vi.mock('@/hooks/useProfile', () => ({
  useProfile: () => ({
    profile: { display_name: 'Sample Person', wake_hour: 8, wake_minute: 0, bedtime_hour: 23, bedtime_minute: 30 },
    updateProfile: vi.fn(), uploadHomepageImage: vi.fn(),
  }),
}));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', setLang: vi.fn(), t: (k: string) => k }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null, isDemo: true, signOut: vi.fn() }) }));
vi.mock('@/components/GoogleCalendarButton', () => ({ GoogleCalendarButton: () => null }));
vi.mock('@/components/PasswordSetting', () => ({ PasswordSetting: () => null }));
vi.mock('@/components/StorageImage', () => ({ StorageImage: () => null }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: vi.fn() }, from: vi.fn() } }));

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => true })) as unknown as typeof window.matchMedia;
});

const renderPanel = () => render(
  <MemoryRouter><ThemeProvider><AccentColorProvider><SettingsPanel moments={[]} onBack={() => {}} /></AccentColorProvider></ThemeProvider></MemoryRouter>,
);

describe('Settings, one hand and nothing cut short', () => {
  it('has no pointed chevron back: the way back is the word "Me", visible on every width with a 44px target', () => {
    renderPanel();
    const back = screen.getByTestId('settings-back');
    expect(back).toHaveTextContent('Me');
    expect(back.querySelector('svg')).toBeNull();
    expect(back.className).not.toContain('sr-only');
    expect(back.className).toContain('min-h-[44px]');
    expect(back).toHaveAccessibleName('Back');
  });

  it('writes group titles and rows in WenKai on a faint wash, not a grey card', () => {
    renderPanel();
    const look = screen.getByTestId('settings-section-look');
    expect(within(look).getByRole('heading', { name: 'Look' }).className).toContain('font-handwriting');
    const group = look.querySelector('.rounded-2xl')!;
    expect(group.className).toContain('font-handwriting');
    expect(group.className).not.toMatch(/(^| )(bg-card|border)( |$)/);
  });

  it('never truncates a label: Theme may drop its words to a second line instead', () => {
    renderPanel();
    for (const section of screen.getAllByTestId(/^settings-section-/)) expect(section.querySelector('.truncate')).toBeNull();
    const theme = screen.getByRole('tablist', { name: 'Theme' });
    expect(theme.parentElement!.className).toContain('flex-wrap');
    expect(theme.className).toContain('ml-auto');
  });
});

const day = (id: string, date: string): Moment => ({ id, date, createdAt: `${date}T10:00:00`, text: 't', photos: [] });

describe('Me glimpses', () => {
  it('Settings is a row with a coloured tile and an ink label, never the accent colour', () => {
    render(<ProfileView stats={{ daysRecorded: 0, momentsCaptured: 0, placesVisited: 0, tasksDone: 0 }} moments={[]} />);
    const row = screen.getByTestId('profile-settings-row');
    expect(row.querySelector('svg')).not.toBeNull();
    expect(row.className).not.toMatch(/(^| )hover:text-primary/);
    expect(row.querySelector('.text-foreground')).toHaveTextContent('Settings');
  });

  it('month strip: this month when it has a record, else the latest month; hidden with no records', () => {
    const now = new Date(2027, 0, 2);
    expect(monthStripAnchor(new Set(['2027-01-01']), now)).toBe(now);
    expect(monthStripAnchor(new Set(['2026-04-08', '2026-03-01']), now)?.getMonth()).toBe(3);
    expect(monthStripAnchor(new Set(), now)).toBeNull();
  });

  it('inks one dot per recorded day and counts only what is there', () => {
    render(<MonthStrip recordedDays={new Set(['2026-04-05', '2026-04-08'])} lang="en" now={new Date(2027, 0, 2)} />);
    expect(screen.getByRole('heading', { name: 'April 2026' })).toBeInTheDocument();
    expect(screen.getAllByTestId('profile-month-day-recorded')).toHaveLength(2);
    expect(screen.getByRole('img', { name: 'April 2026: 2 days recorded' })).toBeInTheDocument();
    expect(screen.queryByText(/of 30|missed/)).toBeNull();
  });

  it('Me shows the strip from the days it already has (no query)', () => {
    render(<ProfileView stats={{ daysRecorded: 2, momentsCaptured: 2, placesVisited: 0, tasksDone: 0 }} moments={[day('a', '2026-04-05'), day('b', '2026-04-06')]} />);
    expect(screen.getByTestId('profile-month')).toBeInTheDocument();
  });
});
