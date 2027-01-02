import { act, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccentColorProvider, useAccentColor } from '@/hooks/useAccentColor';
import { PROFILE_FOCUS_REFETCH_MS, resetProfileFocusThrottle } from '@/hooks/useProfile';

const patch = vi.fn().mockResolvedValue({ settings: {}, error: null });
vi.mock('@/lib/profileSettings', () => ({ patchProfileSettings: (...a: unknown[]) => patch(...a) }));

let auth: { user: { id: string } | null; isDemo: boolean } = { user: { id: 'u1' }, isDemo: false };
let profile: { settings: Record<string, unknown> } | null = null;
const refetch = vi.fn();
// Most tests drive `profile` by hand; the focus tests use the real hook
// against a mocked Supabase row.
let realProfileHook = false;
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth }));
vi.mock('@/hooks/useProfile', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useProfile')>();
  return {
    ...actual,
    useProfile: () => (realProfileHook ? actual.useProfile() : { profile, refetch }),
  };
});

let row: { user_id: string; settings: Record<string, unknown> } = { user_id: 'u1', settings: {} };
const profileSelect = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => ({
      select: (cols: string) => {
        profileSelect(cols);
        return { eq: () => ({ single: async () => ({ data: { ...row, settings: { ...row.settings } }, error: null }) }) };
      },
    }),
  },
}));

let api: ReturnType<typeof useAccentColor>;
function Probe() { api = useAccentColor(); return null; }
const mount = () => render(<AccentColorProvider><Probe /></AccentColorProvider>);

describe('accent follows the account', () => {
  beforeEach(() => {
    patch.mockClear();
    refetch.mockClear();
    realProfileHook = false;
    localStorage.clear();
    document.documentElement.removeAttribute('style');
    auth = { user: { id: 'u1' }, isDemo: false };
    profile = null;
  });

  it('choosing an accent saves it to profile settings', () => {
    mount();
    act(() => { void api.setAccent({ id: 'plum' }); });
    expect(patch).toHaveBeenCalledWith('u1', { accent: 'plum' });
    act(() => { void api.setAccent({ id: 'custom', hex: '#336699' }); });
    expect(patch).toHaveBeenLastCalledWith('u1', { accent: 'custom:#336699', accentCustom: '#336699' });
  });

  it('does not write in demo mode', () => {
    auth = { user: { id: 'demo-user-000' }, isDemo: true };
    mount();
    act(() => { void api.setAccent({ id: 'plum' }); });
    expect(patch).not.toHaveBeenCalled();
  });

  it('the account value wins over a stale local value', async () => {
    localStorage.setItem('app-accent', 'terracotta');
    profile = { settings: { accent: 'plum' } };
    mount();
    await waitFor(() => expect(api.saved.id).toBe('plum'));
    expect(document.documentElement.style.getPropertyValue('--primary')).toBe('285 30% 60%');
    expect(localStorage.getItem('app-accent')).toBe('plum');
  });
});

describe('accent race and account switch', () => {
  beforeEach(() => {
    patch.mockClear();
    refetch.mockClear();
    realProfileHook = false;
    localStorage.clear();
    document.documentElement.removeAttribute('style');
    auth = { user: { id: 'u1' }, isDemo: false };
    profile = null;
  });

  it('a pick made before the profile loads is not overwritten by the stale account value', async () => {
    let settle!: (v: { settings: object; error: null }) => void;
    patch.mockImplementationOnce(() => new Promise((r) => { settle = r; }));
    const view = mount();
    act(() => { void api.setAccent({ id: 'rose' }); });
    // The stale row lands while this device's save is still in flight.
    profile = { settings: { accent: 'indigo' } };
    view.rerender(<AccentColorProvider><Probe /></AccentColorProvider>);
    await new Promise((r) => setTimeout(r, 20));
    expect(api.saved.id).toBe('rose');
    await act(async () => { settle({ settings: {}, error: null }); });
    // Once saved it re-reads the account (replacing that stale row) without flickering.
    expect(refetch).toHaveBeenCalledTimes(1);
    view.rerender(<AccentColorProvider><Probe /></AccentColorProvider>);
    expect(api.saved.id).toBe('rose');
    expect(document.documentElement.style.getPropertyValue('--primary')).toBe('345 55% 62%');
    expect(localStorage.getItem('app-accent')).toBe('rose');
    // The echo of its own write is a no-op.
    profile = { settings: { accent: 'rose' } };
    view.rerender(<AccentColorProvider><Probe /></AccentColorProvider>);
    expect(api.saved.id).toBe('rose');
  });

  it('after its own save settles, a later pick from another device applies', async () => {
    profile = { settings: { accent: 'plum' } };
    const view = mount();
    await waitFor(() => expect(api.saved.id).toBe('plum'));
    await act(async () => { await api.setAccent({ id: 'rose' }); });
    profile = { settings: { accent: 'rose' } };
    view.rerender(<AccentColorProvider><Probe /></AccentColorProvider>);
    expect(api.saved.id).toBe('rose');
    profile = { settings: { accent: 'teal' } };
    view.rerender(<AccentColorProvider><Probe /></AccentColorProvider>);
    await waitFor(() => expect(api.saved.id).toBe('teal'));
    expect(localStorage.getItem('app-accent')).toBe('teal');
  });

  it('a different account gets its own accent, even after a local pick on the previous one', async () => {
    profile = { settings: { accent: 'plum' } };
    const view = mount();
    await waitFor(() => expect(api.saved.id).toBe('plum'));
    act(() => { void api.setAccent({ id: 'rose' }); });
    expect(api.saved.id).toBe('rose');
    auth = { user: { id: 'u2' }, isDemo: false };
    profile = { settings: { accent: 'teal' } };
    view.rerender(<AccentColorProvider><Probe /></AccentColorProvider>);
    await waitFor(() => expect(api.saved.id).toBe('teal'));
  });
});

describe('accent from another device on return', () => {
  const setVisibility = (v: DocumentVisibilityState) =>
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v });
  const returnToApp = async () => {
    setVisibility('visible');
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  };

  beforeEach(() => {
    patch.mockClear();
    profileSelect.mockClear();
    localStorage.clear();
    document.documentElement.removeAttribute('style');
    auth = { user: { id: 'u1' }, isDemo: false };
    realProfileHook = true;
    row = { user_id: 'u1', settings: { accent: 'plum' } };
    resetProfileFocusThrottle();
  });

  // The mount fetch counts as fresh, so the first return is a minute later.
  let t = 1_000_000;
  beforeEach(() => {
    t = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => t);
  });
  afterEach(() => { vi.restoreAllMocks(); });
  const later = () => { t += PROFILE_FOCUS_REFETCH_MS; };

  it('refetches the profile when the page becomes visible and applies the new accent', async () => {
    mount();
    await waitFor(() => expect(api.saved.id).toBe('plum'));
    later();
    expect(profileSelect).toHaveBeenCalledTimes(1);
    // Narrow column list, never select('*').
    expect(profileSelect.mock.calls[0][0]).not.toContain('*');
    row.settings.accent = 'teal';
    await returnToApp();
    await waitFor(() => expect(api.saved.id).toBe('teal'));
    expect(document.documentElement.style.getPropertyValue('--primary')).toBe('182 40% 44%');
  });

  it('refetches at most once a minute', async () => {
    mount();
    await waitFor(() => expect(api.saved.id).toBe('plum'));
    // Right after the mount fetch (a PWA launch also fires focus): no second query.
    await returnToApp();
    expect(profileSelect).toHaveBeenCalledTimes(1);
    later();
    await returnToApp();
    await waitFor(() => expect(profileSelect).toHaveBeenCalledTimes(2));
    t += 30_000;
    await returnToApp();
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    expect(profileSelect).toHaveBeenCalledTimes(2);
    later();
    row.settings.accent = 'sage';
    await returnToApp();
    await waitFor(() => expect(api.saved.id).toBe('sage'));
    expect(profileSelect).toHaveBeenCalledTimes(3);
  });

  it('a hidden page does not refetch', async () => {
    mount();
    await waitFor(() => expect(api.saved.id).toBe('plum'));
    later();
    setVisibility('hidden');
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(profileSelect).toHaveBeenCalledTimes(1);
    setVisibility('visible');
  });

  it('demo mode never refetches on return', async () => {
    auth = { user: { id: 'demo-user-000' }, isDemo: true };
    mount();
    later();
    await returnToApp();
    expect(profileSelect).not.toHaveBeenCalled();
  });

  it("this device's own pick is not reverted by a stale row arriving during its save", async () => {
    mount();
    await waitFor(() => expect(api.saved.id).toBe('plum'));
    let settle!: (v: { settings: object; error: null }) => void;
    patch.mockImplementationOnce(() => new Promise((r) => { settle = r; }));
    let saving!: Promise<unknown>;
    act(() => { saving = api.setAccent({ id: 'rose' }); });
    // Focus refetch returns the account as it was before the write.
    row.settings.accent = 'indigo';
    later();
    await returnToApp();
    await new Promise((r) => setTimeout(r, 20));
    expect(api.saved.id).toBe('rose');
    // The write lands; the follow-up read sees it.
    row.settings.accent = 'rose';
    await act(async () => { settle({ settings: {}, error: null }); await saving; });
    await new Promise((r) => setTimeout(r, 20));
    expect(api.saved.id).toBe('rose');
    expect(document.documentElement.style.getPropertyValue('--primary')).toBe('345 55% 62%');
  });
});
