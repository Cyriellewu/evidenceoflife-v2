import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/hooks/useTheme';
import { AccentColorProvider } from '@/hooks/useAccentColor';
import { SettingsPanel } from '@/components/profile/SettingsPanel';

vi.mock('@/hooks/useProfile', () => ({
  useProfile: () => ({ profile: { display_name: 'Ana', homepage_image_url: null, wake_hour: 8, wake_minute: 0, bedtime_hour: 23, bedtime_minute: 30 }, updateProfile: vi.fn(), uploadHomepageImage: vi.fn() }),
}));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', setLang: vi.fn(), t: (k: string) => k }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1', email: 'ana@example.com' }, isDemo: false, signOut: vi.fn() }) }));
vi.mock('@/components/GoogleCalendarButton', () => ({ GoogleCalendarButton: () => null }));
vi.mock('@/components/StorageImage', () => ({ StorageImage: () => null }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => true })) as unknown as typeof window.matchMedia;
});

describe('Settings for a signed-in account', () => {
  it('ends with an Account group: password, then Log out; Data holds only the export', () => {
    render(<MemoryRouter><ThemeProvider><AccentColorProvider><SettingsPanel moments={[]} onBack={() => {}} /></AccentColorProvider></ThemeProvider></MemoryRouter>);
    const heads = screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent);
    expect(heads).toEqual(['Profile', 'Your day', 'Look', 'Connections', 'Data', 'Account']);
    const account = screen.getByTestId('settings-section-account');
    const buttons = within(account).getAllByRole('button').map(b => b.textContent);
    expect(buttons).toEqual(['Set a password', 'Log out']);
    const data = screen.getByTestId('settings-section-data');
    expect(within(data).getAllByRole('button')).toHaveLength(1);
    expect(within(data).queryByText(/Log out|password/i)).toBeNull();
    // The email is shown once, under the name.
    expect(screen.getAllByText('ana@example.com')).toHaveLength(1);
  });
});
