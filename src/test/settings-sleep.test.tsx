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

describe('Your day section', () => {
  it('shows value rows and saves all four fields once per drag', () => {
    window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => true })) as unknown as typeof window.matchMedia;
    render(
      <MemoryRouter><ThemeProvider><AccentColorProvider><SettingsPanel moments={[]} onBack={() => {}} /></AccentColorProvider></ThemeProvider></MemoryRouter>,
    );
    expect(screen.getByText('08:00')).toBeInTheDocument();
    expect(screen.getByText('23:30')).toBeInTheDocument();
    // One line per row: no explanatory paragraph under the group (owner, 2026-12-28).
    expect(screen.queryByText('The Plan timeline runs from wake-up to bedtime.')).toBeNull();

    const track = screen.getByTestId('day-handle-wake').parentElement!;
    track.getBoundingClientRect = () => ({ left: 0, top: 0, width: 240, height: 44, right: 240, bottom: 44, x: 0, y: 0, toJSON: () => ({}) });
    fireEvent.pointerDown(screen.getByTestId('day-handle-wake'));
    fireEvent.pointerMove(window, { clientX: 60, clientY: 20 }); // 1/4 of the bar = 10:00 AM
    fireEvent.pointerMove(window, { clientX: 120, clientY: 20 }); // half = 4:00 PM
    expect(updateProfile).not.toHaveBeenCalled();
    fireEvent.pointerUp(window);
    expect(updateProfile).toHaveBeenCalledTimes(1);
    expect(updateProfile).toHaveBeenCalledWith({ wake_hour: 16, wake_minute: 0, bedtime_hour: 23, bedtime_minute: 30 });
  });
});
