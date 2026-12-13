import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { ReactNode } from 'react';

const auth = vi.hoisted(() => ({ value: { user: { id: 'u1', email: 'a@b.c' } as { id: string; email: string } | null, isDemo: false } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ ...auth.value, signOut: vi.fn() }) }));
vi.mock('@/hooks/useProfile', () => ({
  useProfile: () => ({ profile: null, updateProfile: vi.fn(), uploadHomepageImage: vi.fn() }),
}));
vi.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ mode: 'system', setMode: vi.fn() }) }));
vi.mock('@/hooks/useAccentColor', () => ({
  useAccentColor: () => ({ accentId: 'a', setAccentId: vi.fn(), options: [] }),
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));
vi.mock('@/components/CircularTimeRing', () => ({ CircularTimeRing: () => null }));
vi.mock('@/components/GoogleCalendarButton', () => ({ GoogleCalendarButton: () => null }));
vi.mock('@/components/PasswordSetting', () => ({ PasswordSetting: () => null }));
vi.mock('@/components/StorageImage', () => ({ StorageImage: () => null }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { LanguageProvider } from '@/hooks/useLanguage';
import { SettingsPanel } from '@/components/profile/SettingsPanel';
import { isRouteRecordingEnabled } from '@/lib/routeRecorder';

const EN = 'Record location while the app is open';
const ZH = '打开 App 时记录位置';

const wrap = (node: ReactNode) => render(<LanguageProvider>{node}</LanguageProvider>);
const getCurrentPosition = vi.fn();

beforeEach(() => {
  localStorage.clear();
  getCurrentPosition.mockClear();
  auth.value = { user: { id: 'u1', email: 'a@b.c' }, isDemo: false };
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { getCurrentPosition, watchPosition: vi.fn(), clearWatch: vi.fn() },
  });
});

describe('location recording control in Settings', () => {
  it('renders in Settings and switches the same storage key the recorder reads', () => {
    localStorage.setItem('app-language', 'en');
    wrap(<SettingsPanel moments={[]} onBack={() => {}} />);
    expect(screen.getByText(EN)).toBeInTheDocument();
    const sw = screen.getByRole('switch');
    expect(sw).toHaveAttribute('aria-checked', 'false');
    const seen = vi.fn();
    window.addEventListener('eol:route-recording-change', seen);
    fireEvent.click(sw);
    expect(isRouteRecordingEnabled('u1')).toBe(true);
    expect(localStorage.getItem('eol:route-recording:v1:u1')).toBe('1');
    expect(seen).toHaveBeenCalledTimes(1);
    // The permission prompt comes from the tap.
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    fireEvent.click(sw);
    expect(isRouteRecordingEnabled('u1')).toBe(false);
    window.removeEventListener('eol:route-recording-change', seen);
  });

  it('starts on when it was already turned on', () => {
    localStorage.setItem('app-language', 'en');
    localStorage.setItem('eol:route-recording:v1:u1', '1');
    wrap(<SettingsPanel moments={[]} onBack={() => {}} />);
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
  });

  it('has Chinese copy', () => {
    localStorage.setItem('app-language', 'zh');
    wrap(<SettingsPanel moments={[]} onBack={() => {}} />);
    expect(screen.getByText(ZH)).toBeInTheDocument();
    expect(screen.queryByText(EN)).toBeNull();
  });

  it('is disabled in the demo and never records', () => {
    localStorage.setItem('app-language', 'en');
    auth.value = { user: null, isDemo: true };
    wrap(<SettingsPanel moments={[]} onBack={() => {}} />);
    const sw = screen.getByRole('switch');
    expect(sw).toBeDisabled();
    expect(screen.getByText('Not available in the demo.')).toBeInTheDocument();
    fireEvent.click(sw);
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });
});
