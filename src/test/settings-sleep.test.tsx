import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/hooks/useTheme';
import { AccentColorProvider } from '@/hooks/useAccentColor';

const profile = vi.hoisted(() => ({ display_name: null, wake_hour: 8, wake_minute: 0, bedtime_hour: 23, bedtime_minute: 30 }));
const updateProfile = vi.hoisted(() => vi.fn());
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

// jsdom has no PointerEvent; a MouseEvent subclass carries clientX/clientY.
if (!('PointerEvent' in window)) {
  (window as unknown as { PointerEvent: typeof MouseEvent }).PointerEvent = class PointerEvent extends MouseEvent {};
}

import { SettingsPanel } from '@/components/profile/SettingsPanel';

describe('Sleep group', () => {
  it('shows value rows and saves all four fields once per drag', () => {
    window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => true })) as unknown as typeof window.matchMedia;
    const { container } = render(
      <MemoryRouter><ThemeProvider><AccentColorProvider><SettingsPanel moments={[]} onBack={() => {}} /></AccentColorProvider></ThemeProvider></MemoryRouter>,
    );
    expect(screen.getByText('8:00 AM')).toBeInTheDocument();
    expect(screen.getByText('11:30 PM')).toBeInTheDocument();
    expect(screen.getByText('The Plan timeline runs from wake-up to bedtime.')).toBeInTheDocument();

    const svg = [...container.querySelectorAll('svg')].find(s => s.querySelector('[data-testid="ring-track"]'))!;
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 264, height: 264, right: 264, bottom: 264, x: 0, y: 0, toJSON: () => ({}) });
    fireEvent.pointerDown(screen.getByTestId('ring-hit-wake'));
    fireEvent.pointerMove(window, { clientX: 132, clientY: 20 }); // top = 7:00
    fireEvent.pointerMove(window, { clientX: 232, clientY: 132 }); // right = 13:00
    expect(updateProfile).not.toHaveBeenCalled();
    fireEvent.pointerUp(window);
    expect(updateProfile).toHaveBeenCalledTimes(1);
    expect(updateProfile).toHaveBeenCalledWith({ wake_hour: 13, wake_minute: 0, bedtime_hour: 23, bedtime_minute: 30 });
  });
});
