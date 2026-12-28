import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/hooks/useTheme';
import { AccentColorProvider } from '@/hooks/useAccentColor';
import { SettingsPanel } from '@/components/profile/SettingsPanel';

const updateProfile = vi.hoisted(() => vi.fn());
const profile = vi.hoisted(() => ({ display_name: 'Ana', homepage_image_url: 'x.jpg', wake_hour: 8, wake_minute: 0, bedtime_hour: 23, bedtime_minute: 30 }));
vi.mock('@/hooks/useProfile', () => ({
  useProfile: () => ({
    profile,
    updateProfile, uploadHomepageImage: vi.fn(),
  }),
}));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', setLang: vi.fn(), t: (k: string) => k }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null, isDemo: true, signOut: vi.fn() }) }));
vi.mock('@/components/GoogleCalendarButton', () => ({ GoogleCalendarButton: () => null }));
vi.mock('@/components/PasswordSetting', () => ({ PasswordSetting: () => null }));
vi.mock('@/components/StorageImage', () => ({ StorageImage: () => null }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => true })) as unknown as typeof window.matchMedia;
});

const renderPanel = () => render(
  <MemoryRouter><ThemeProvider><AccentColorProvider><SettingsPanel moments={[]} onBack={() => {}} /></AccentColorProvider></ThemeProvider></MemoryRouter>,
);

describe('settings sections', () => {
  it('groups every setting under a headed section', () => {
    renderPanel();
    const section = (id: string) => screen.getByTestId(`settings-section-${id}`);
    expect(within(section('profile')).getByRole('heading', { name: 'Profile' })).toBeInTheDocument();
    expect(within(section('profile')).getByLabelText('Name')).toBeInTheDocument();
    expect(within(section('profile')).getByText('Home image')).toBeInTheDocument();
    expect(within(section('day')).getByRole('heading', { name: 'Your day' })).toBeInTheDocument();
    expect(within(section('day')).getByText('Wake up')).toBeInTheDocument();
    expect(within(section('day')).getByText('Bedtime')).toBeInTheDocument();
    expect(within(section('look')).getByRole('tablist', { name: 'Theme' })).toBeInTheDocument();
    // Accent is one row (current colour + chevron); the swatches open under it.
    const accentRow = within(section('look')).getByTestId('settings-accent-row');
    expect(accentRow).toHaveAttribute('aria-expanded', 'false');
    expect(within(section('look')).queryByLabelText('Custom accent color')).toBeNull();
    fireEvent.click(accentRow);
    expect(accentRow).toHaveAttribute('aria-expanded', 'true');
    expect(within(section('look')).getByLabelText('Custom accent color')).toBeInTheDocument();
    expect(within(section('look')).getByRole('tablist', { name: 'Language' })).toBeInTheDocument();
    expect(within(section('connections')).getByRole('switch')).toBeInTheDocument();
    expect(within(section('data')).getByRole('button', { name: /Export all records/ })).toBeInTheDocument();
  });

  it('section titles are sentence case', () => {
    renderPanel();
    for (const h of screen.getAllByRole('heading', { level: 2 })) {
      expect(h.textContent).not.toMatch(/[A-Z]{2,}/);
      expect(h.className).not.toContain('uppercase');
    }
  });
});

describe('bedtime control uses the accent token, not a fixed colour', () => {
  it('inks the awake stretch with --primary and keeps handles neutral', () => {
    renderPanel();
    expect(screen.getByTestId('day-awake').getAttribute('stroke')).toBe('hsl(var(--primary))');
    const html = screen.getByTestId('day-bar').outerHTML;
    expect(html).not.toMatch(/orange|terracotta|amber|#[0-9a-f]{3,8}\b|hsl\(\s*\d/i);
    for (const which of ['wake', 'bedtime']) {
      expect(screen.getByTestId(`day-handle-${which}`).innerHTML).not.toContain('text-primary');
    }
  });

  it('nudges bedtime with the arrow keys and saves once on key up', () => {
    updateProfile.mockClear();
    renderPanel();
    const bed = screen.getByTestId('day-handle-bedtime');
    fireEvent.keyDown(bed, { key: 'ArrowRight' });
    expect(screen.getByText('23:35')).toBeInTheDocument();
    fireEvent.keyUp(bed, { key: 'ArrowRight' });
    expect(updateProfile).toHaveBeenCalledWith({ wake_hour: 8, wake_minute: 0, bedtime_hour: 23, bedtime_minute: 35 });
  });

  it('uses neutral text: no accent-coloured text in the panel', () => {
    const { container } = renderPanel();
    const accentText = [...container.querySelectorAll('[class*="text-primary"]')].filter(
      el => !el.className.toString().includes('text-primary-foreground'),
    );
    expect(accentText).toEqual([]);
  });
});

describe('accent dots', () => {
  it('rings only the selected dot', () => {
    localStorage.setItem('app-accent', 'plum');
    renderPanel();
    fireEvent.click(screen.getByTestId('settings-accent-row'));
    const dots = screen.getAllByRole('button', { name: /accent$/ });
    expect(dots.length).toBeGreaterThan(3);
    const ringed = dots.filter(d => d.getAttribute('aria-pressed') === 'true');
    expect(ringed).toHaveLength(1);
    expect(ringed[0].style.boxShadow).not.toBe('');
    expect(dots.filter(d => d !== ringed[0]).every(d => d.style.boxShadow === '')).toBe(true);
  });
});

describe('profile folder has no hard-coded warm colours', () => {
  it('has no orange/terracotta/amber names, hex colours or warm hsl literals', () => {
    const dir = join(__dirname, '../components/profile');
    for (const f of readdirSync(dir).filter(n => n.endsWith('.tsx'))) {
      const src = readFileSync(join(dir, f), 'utf8');
      expect(src, f).not.toMatch(/orange|terracotta|amber|tangerine/i);
      expect(src, f).not.toMatch(/hsl\(\s*(?:[0-9]|[12][0-9]|3[0-9]|4[0-5])\s+\d/); // hues 0-45 are the warm band
      expect(src, f).not.toMatch(/text-\[\d+px\]/);
    }
  });
});

describe('Settings opens at the top', () => {
  it('resets a scroll position carried over from Me on its parents', () => {
    const host = document.createElement('div');
    let top = 640;
    Object.defineProperty(host, 'scrollTop', { configurable: true, get: () => top, set: v => { top = v; } });
    document.body.appendChild(host);
    render(
      <MemoryRouter><ThemeProvider><AccentColorProvider><SettingsPanel moments={[]} onBack={() => {}} /></AccentColorProvider></ThemeProvider></MemoryRouter>,
      { container: host },
    );
    expect(top).toBe(0);
    host.remove();
  });
});
