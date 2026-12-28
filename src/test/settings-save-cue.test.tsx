import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/hooks/useTheme';
import { AccentColorProvider } from '@/hooks/useAccentColor';

const profile = vi.hoisted(() => ({ display_name: null, wake_hour: 8, wake_minute: 0, bedtime_hour: 23, bedtime_minute: 30 }));
const updateProfile = vi.hoisted(() => vi.fn());
vi.mock('@/hooks/useProfile', () => ({
  useProfile: () => ({ profile, updateProfile, uploadHomepageImage: vi.fn() }),
}));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', setLang: vi.fn(), t: (k: string) => k }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null, isDemo: true, signOut: vi.fn() }) }));
vi.mock('@/components/GoogleCalendarButton', () => ({ GoogleCalendarButton: () => null }));
vi.mock('@/components/PasswordSetting', () => ({ PasswordSetting: () => null }));
vi.mock('@/components/StorageImage', () => ({ StorageImage: () => null }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

if (!('PointerEvent' in window)) {
  (window as unknown as { PointerEvent: typeof MouseEvent }).PointerEvent = class PointerEvent extends MouseEvent {};
}

import { SettingsPanel } from '@/components/profile/SettingsPanel';

function renderSettings() {
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => true })) as unknown as typeof window.matchMedia;
  render(<MemoryRouter><ThemeProvider><AccentColorProvider><SettingsPanel moments={[]} onBack={() => {}} /></AccentColorProvider></ThemeProvider></MemoryRouter>);
}

function dragWake() {
  const handle = screen.getByTestId('day-handle-wake');
  handle.parentElement!.getBoundingClientRect = () => ({ left: 0, top: 0, width: 240, height: 44, right: 240, bottom: 44, x: 0, y: 0, toJSON: () => ({}) });
  fireEvent.pointerDown(handle);
  fireEvent.pointerMove(window, { clientX: 60, clientY: 20 });
  fireEvent.pointerUp(window);
}

const dayCue = () => within(screen.getByTestId('settings-section-day')).getByTestId('save-cue');

describe('quiet save confirmation', () => {
  beforeEach(() => { updateProfile.mockReset(); localStorage.clear(); });

  it('says Saved next to Your day once the wake/bedtime write lands', async () => {
    updateProfile.mockResolvedValue(true);
    renderSettings();
    expect(dayCue().textContent).toBe('');
    dragWake();
    expect(updateProfile).toHaveBeenCalledTimes(1);
    expect(await within(screen.getByTestId('settings-section-day')).findByText('Saved')).toBeInTheDocument();
  });

  it('says it did not save when the write fails, instead of failing silently', async () => {
    updateProfile.mockResolvedValue(false);
    renderSettings();
    dragWake();
    expect(await within(screen.getByTestId('settings-section-day')).findByText("Couldn't save, try again")).toBeInTheDocument();
    expect(dayCue().getAttribute('data-state')).toBe('failed');
  });

  it('confirms an accent pick in the Look section (demo: kept on this device)', async () => {
    renderSettings();
    fireEvent.click(screen.getByTestId('settings-accent-row'));
    fireEvent.click(screen.getByRole('button', { name: 'Plum accent' }));
    expect(await within(screen.getByTestId('settings-section-look')).findByText('Saved')).toBeInTheDocument();
  });
});
