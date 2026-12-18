import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { MapView } from '@/components/views/MapView';
import { SettingsPanel } from '@/components/profile/SettingsPanel';
import { ThemeProvider } from '@/hooks/useTheme';
import { AccentColorProvider } from '@/hooks/useAccentColor';
import type { CityWithPlaces } from '@/hooks/usePlaces';

const invoke = vi.fn().mockResolvedValue({ data: { boundaries: [] }, error: null });
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', setLang: vi.fn(), t: (key: string) => key }) }));
vi.mock('@/hooks/useDateLocale', () => ({ useDateLocale: () => ({ formatDate: () => 'Oct 5' }) }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null, updateProfile: vi.fn(), uploadHomepageImage: vi.fn() }) }));
let demo = false;
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: demo ? null : { id: 'u1', email: 'a@b.c' }, isDemo: demo, signOut: vi.fn() }),
}));
vi.mock('@/components/views/LifeGlobe', () => ({ LifeGlobe: () => <div data-testid="globe" /> }));
vi.mock('@/components/GoogleCalendarButton', () => ({ GoogleCalendarButton: () => null }));
vi.mock('@/components/RouteRecordingToggle', () => ({ RouteRecordingToggle: () => null }));
vi.mock('@/components/PasswordSetting', () => ({ PasswordSetting: () => null }));
vi.mock('@/components/StorageImage', () => ({ StorageImage: () => null }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const sea: CityWithPlaces = {
  id: 'sea', name: 'Seattle', country: 'United States', lat: 47.6, lng: -122.33, totalVisits: 9,
  places: [{ id: 'sea-p', city_id: 'sea', cityName: 'Seattle', name: 'Seattle Cafe', category: 'other', lat: 47.6, lng: -122.33,
    visits: [{ id: 'sea-v', place_id: 'sea-p', moment_id: null, date: '2026-04-01', note: null, photos: [] }] }],
};

const PILL = /\b(border|rounded-full|rounded-2xl|rounded-xl|bg-card|bg-secondary|bg-primary|shadow)(-|\b)/;

describe('Map world view in the journal style', () => {
  it('has no Connect widget control (it lives in Settings → Connections)', async () => {
    render(<MapView moments={[]} placesData={{ cities: [sea], loading: false }} />);
    await screen.findByRole('button', { name: /^Seattle / });
    expect(screen.queryByRole('button', { name: /Connect widget|连接小组件/ })).toBeNull();
    expect(screen.queryByText('Connect widget')).toBeNull();
  });

  it('draws the Day route button as an ink link: no border, pill or fill, 44px tall', async () => {
    render(<MapView moments={[]} placesData={{ cities: [sea], loading: false }} />);
    const btn = await screen.findByRole('button', { name: 'Day route' });
    expect(btn.className).not.toMatch(PILL);
    expect(btn.className).toContain('text-muted-foreground');
    expect(btn.className).toContain('h-11');
    expect(btn.textContent).toContain('Day route');
  });

  it('writes a visited city as a line: no card border, fill or radius, no filled badge', async () => {
    render(<MapView moments={[]} placesData={{ cities: [sea], loading: false }} />);
    const row = await screen.findByRole('button', { name: /^Seattle / });
    expect(row.className).not.toMatch(/\b(border|bg-card|shadow|rounded-2xl|rounded-xl|rounded-lg)(-|\b)/);
    expect(row.className).toContain('min-h-[44px]');
    const count = within(row).getByTestId('city-visit-count');
    expect(count.className).not.toMatch(/bg-|px-|py-|rounded|font-bold/);
    expect(within(row).getByTestId('doodle-icon-chevron')).toBeTruthy();
    expect(within(row).getByTestId('city-card-meta').textContent).toBe('1 place');
    fireEvent.click(row);
  });
});

describe('Settings → Connections', () => {
  const renderSettings = () => render(
    <MemoryRouter><ThemeProvider><AccentColorProvider><SettingsPanel moments={[]} onBack={() => {}} /></AccentColorProvider></ThemeProvider></MemoryRouter>,
  );

  it('has the Connect widget row inside the Connections group, and it asks widget-api for a key', async () => {
    demo = false;
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    renderSettings();
    const group = screen.getByTestId('settings-section-connections');
    const row = within(group).getByRole('button', { name: 'Connect widget' }) as HTMLButtonElement;
    expect(row.disabled).toBe(false);
    fireEvent.click(row);
    await vi.waitFor(() => expect(invoke).toHaveBeenCalledWith('widget-api', { body: { action: 'create-token' } }));
  });

  it('shows the row disabled in the public demo', () => {
    demo = true;
    renderSettings();
    const row = within(screen.getByTestId('settings-section-connections')).getByRole('button', { name: 'Connect widget' }) as HTMLButtonElement;
    expect(row.disabled).toBe(true);
  });
});
