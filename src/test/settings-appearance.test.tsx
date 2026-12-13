import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/hooks/useTheme';
import { AccentColorProvider } from '@/hooks/useAccentColor';
import { SettingsPanel } from '@/components/profile/SettingsPanel';

vi.mock('@/hooks/useProfile', () => ({
  useProfile: () => ({ profile: null, updateProfile: vi.fn(), uploadHomepageImage: vi.fn() }),
}));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', setLang: vi.fn(), t: (key: string) => key }) }));
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: null, isDemo: true, signOut: vi.fn() }),
}));
vi.mock('@/components/CircularTimeRing', () => ({ CircularTimeRing: () => null }));
vi.mock('@/components/GoogleCalendarButton', () => ({ GoogleCalendarButton: () => null }));
vi.mock('@/components/PasswordSetting', () => ({ PasswordSetting: () => null }));
vi.mock('@/components/StorageImage', () => ({ StorageImage: () => null }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

let osDark = false;
const listeners = new Set<() => void>();

function mockMatchMedia() {
  window.matchMedia = ((query: string) => ({
    get matches() { return osDark && query.includes('dark'); },
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: (_: string, cb: () => void) => listeners.add(cb),
    removeEventListener: (_: string, cb: () => void) => listeners.delete(cb),
    dispatchEvent: () => true,
  })) as unknown as typeof window.matchMedia;
}

function tree(onBack: () => void, showSettings = true) {
  return (
    <MemoryRouter>
      <ThemeProvider>
        <AccentColorProvider>{showSettings && <SettingsPanel moments={[]} onBack={onBack} />}</AccentColorProvider>
      </ThemeProvider>
    </MemoryRouter>
  );
}

function renderSettings(onBack = vi.fn()) {
  const utils = render(tree(onBack));
  return { onBack, ...utils, leaveSettings: () => utils.rerender(tree(onBack, false)) };
}

const root = document.documentElement;
const pick = (name: RegExp) => fireEvent.click(screen.getByRole('tab', { name }));

beforeEach(() => {
  osDark = false;
  listeners.clear();
  mockMatchMedia();
  localStorage.clear();
  root.className = '';
  root.removeAttribute('style');
});
afterEach(() => { root.className = ''; root.removeAttribute('style'); });

describe('Settings header', () => {
  it('has a chevron Back button, the title, and no Profile crumb', () => {
    const { onBack } = renderSettings();
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.queryByText('Profile')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalled();
  });
});

describe('theme choice', () => {
  it('Light removes .dark, sets .light and color-scheme, and persists once applied', () => {
    osDark = true;
    localStorage.setItem('app-theme', 'dark');
    renderSettings();
    expect(root.classList.contains('dark')).toBe(true);
    pick(/^Light$/);
    expect(root.classList.contains('dark')).toBe(false);
    expect(root.classList.contains('light')).toBe(true);
    expect(root.style.colorScheme).toBe('light');
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(localStorage.getItem('app-theme')).toBe('light');
    expect(root.classList.contains('dark')).toBe(false);
  });

  it('Dark adds .dark', () => {
    renderSettings();
    pick(/^Dark$/);
    expect(root.classList.contains('dark')).toBe(true);
    expect(root.style.colorScheme).toBe('dark');
  });

  it('Auto follows the (mocked) OS preference, including later changes', () => {
    osDark = true;
    localStorage.setItem('app-theme', 'light');
    renderSettings();
    expect(root.classList.contains('dark')).toBe(false);
    pick(/^Auto$/);
    expect(root.classList.contains('dark')).toBe(true);
    osDark = false;
    act(() => listeners.forEach(cb => cb()));
    expect(root.classList.contains('dark')).toBe(false);
  });
});

describe('Apply bar', () => {
  it('appears only when dirty; Apply persists and confirms; Cancel reverts', () => {
    renderSettings();
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();

    pick(/^Dark$/);
    expect(screen.getByRole('button', { name: 'Apply' })).toBeInTheDocument();
    expect(localStorage.getItem('app-theme')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
    expect(root.classList.contains('dark')).toBe(false);
    expect(localStorage.getItem('app-theme')).toBeNull();

    pick(/^Dark$/);
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(localStorage.getItem('app-theme')).toBe('dark');
    expect(screen.getByText('Saved')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
  });

  it('reverts an unapplied preview when Settings unmounts', () => {
    const { leaveSettings } = renderSettings();
    pick(/^Dark$/);
    expect(root.classList.contains('dark')).toBe(true);
    leaveSettings();
    expect(root.classList.contains('dark')).toBe(false);
  });
});

describe('custom accent', () => {
  it('writes --primary and a contrasting --primary-foreground, committed on Apply', () => {
    renderSettings();
    const input = screen.getByLabelText('Custom accent color');
    fireEvent.change(input, { target: { value: '#ffeb3b' } });
    expect(root.style.getPropertyValue('--primary')).toBe('54 100% 62%');
    expect(root.style.getPropertyValue('--ring')).toBe('54 100% 62%');
    expect(root.style.getPropertyValue('--primary-foreground')).toBe('0 0% 0%');
    expect(localStorage.getItem('app-accent')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(localStorage.getItem('app-accent')).toBe('custom:#ffeb3b');

    fireEvent.change(input, { target: { value: '#1a237e' } });
    expect(root.style.getPropertyValue('--primary-foreground')).toBe('0 0% 100%');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(root.style.getPropertyValue('--primary')).toBe('54 100% 62%');
  });

  it('shows the eyedropper only where window.EyeDropper exists', () => {
    const { unmount } = renderSettings();
    expect(screen.queryByRole('button', { name: /from screen/i })).toBeNull();
    unmount();
    (window as unknown as { EyeDropper: unknown }).EyeDropper = class { open = async () => ({ sRGBHex: '#123456' }); };
    renderSettings();
    expect(screen.getByRole('button', { name: /from screen/i })).toBeInTheDocument();
    delete (window as unknown as { EyeDropper?: unknown }).EyeDropper;
  });
});

describe('Settings segmented controls', () => {
  it('Theme and Language are glass tablists', () => {
    renderSettings();
    for (const name of ['Theme', 'Language']) {
      const list = screen.getByRole('tablist', { name });
      expect(list.className).toContain('glass-thin');
    }
    expect(screen.getByRole('tab', { name: 'Auto' }).getAttribute('aria-selected')).toBe('true');
  });
});
