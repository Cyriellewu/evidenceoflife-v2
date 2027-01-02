import { act, fireEvent, render, screen, within } from '@testing-library/react';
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
  it('has a Back button (the word "Me", no pointed chevron) and the title', () => {
    const { onBack } = renderSettings();
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalled();
  });
});

describe('theme choice', () => {
  it('Light removes .dark, sets .light and color-scheme, and persists immediately', () => {
    osDark = true;
    localStorage.setItem('app-theme', 'dark');
    renderSettings();
    expect(root.classList.contains('dark')).toBe(true);
    pick(/^Light$/);
    expect(root.classList.contains('dark')).toBe(false);
    expect(root.classList.contains('light')).toBe(true);
    expect(root.style.colorScheme).toBe('light');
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

describe('no Apply bar', () => {
  it('has no Apply/Cancel buttons; Dark persists on tap', () => {
    renderSettings();
    pick(/^Dark$/);
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(screen.queryByText('Unsaved changes')).toBeNull();
    expect(localStorage.getItem('app-theme')).toBe('dark');
  });

  it('keeps the choice when Settings unmounts', () => {
    const { leaveSettings } = renderSettings();
    pick(/^Dark$/);
    leaveSettings();
    expect(root.classList.contains('dark')).toBe(true);
  });
});

describe('group order', () => {
  it('lists Profile, Your day, Look, Connections, Data (Account only when signed in)', () => {
    renderSettings();
    const heads = screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent);
    expect(heads).toEqual(['Profile', 'Your day', 'Look', 'Connections', 'Data']);
    expect(screen.queryByText('Day rhythm')).toBeNull();
    expect(screen.queryByText('General')).toBeNull();
  });

  it('has no Today only / Every day buttons', () => {
    renderSettings();
    expect(screen.queryByText('Today only')).toBeNull();
    expect(screen.queryByText('Every day')).toBeNull();
  });
});

describe('custom accent', () => {
  it('previews --primary and a contrasting --primary-foreground as it is dragged, and persists when it settles', () => {
    renderSettings();
    fireEvent.click(screen.getByTestId('settings-accent-row'));
    const input = screen.getByLabelText('Custom accent color');
    fireEvent.change(input, { target: { value: '#ffeb3b' } });
    expect(root.style.getPropertyValue('--primary')).toBe('54 100% 62%');
    expect(root.style.getPropertyValue('--ring')).toBe('54 100% 62%');
    expect(root.style.getPropertyValue('--primary-foreground')).toBe('0 0% 0%');
    fireEvent.blur(input);
    expect(localStorage.getItem('app-accent')).toBe('custom:#ffeb3b');

    fireEvent.change(input, { target: { value: '#1a237e' } });
    expect(root.style.getPropertyValue('--primary-foreground')).toBe('0 0% 100%');
    fireEvent.blur(input);
    expect(localStorage.getItem('app-accent')).toBe('custom:#1a237e');
  });

  it('shows the eyedropper only where window.EyeDropper exists', () => {
    const { unmount } = renderSettings();
    fireEvent.click(screen.getByTestId('settings-accent-row'));
    expect(screen.queryByRole('button', { name: /from screen/i })).toBeNull();
    unmount();
    (window as unknown as { EyeDropper: unknown }).EyeDropper = class { open = async () => ({ sRGBHex: '#123456' }); };
    renderSettings();
    fireEvent.click(screen.getByTestId('settings-accent-row'));
    expect(screen.getByRole('button', { name: /from screen/i })).toBeInTheDocument();
    delete (window as unknown as { EyeDropper?: unknown }).EyeDropper;
  });
});

describe('Settings segmented controls', () => {
  it('Theme and Language are the slashed words (owner, 2026-12-30), with 44px targets', () => {
    renderSettings();
    for (const name of ['Theme', 'Language']) {
      const list = screen.getByRole('tablist', { name });
      expect(list).not.toHaveAttribute('data-variant');
      expect(list.className).toContain('font-handwriting');
      expect(list.querySelector('[data-testid="sliding-ink"]')).toBeNull();
      for (const tab of within(list).getAllByRole('tab')) expect(tab.className).toContain('min-h-[44px]');
    }
    expect(screen.getByRole('tablist', { name: 'Language' })).toHaveTextContent('中文/English');
    expect(screen.getByRole('tab', { name: 'Auto' }).getAttribute('aria-selected')).toBe('true');
  });
});
