import { act, render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccentColorProvider, useAccentColor } from '@/hooks/useAccentColor';

const patch = vi.fn().mockResolvedValue({ settings: {}, error: null });
vi.mock('@/lib/profileSettings', () => ({ patchProfileSettings: (...a: unknown[]) => patch(...a) }));

let auth: { user: { id: string } | null; isDemo: boolean } = { user: { id: 'u1' }, isDemo: false };
let profile: { settings: Record<string, unknown> } | null = null;
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile }) }));

let api: ReturnType<typeof useAccentColor>;
function Probe() { api = useAccentColor(); return null; }
const mount = () => render(<AccentColorProvider><Probe /></AccentColorProvider>);

describe('accent follows the account', () => {
  beforeEach(() => {
    patch.mockClear();
    localStorage.clear();
    document.documentElement.removeAttribute('style');
    auth = { user: { id: 'u1' }, isDemo: false };
    profile = null;
  });

  it('choosing an accent saves it to profile settings', () => {
    mount();
    act(() => api.setAccent({ id: 'plum' }));
    expect(patch).toHaveBeenCalledWith('u1', { accent: 'plum' });
    act(() => api.setAccent({ id: 'custom', hex: '#336699' }));
    expect(patch).toHaveBeenLastCalledWith('u1', { accent: 'custom:#336699' });
  });

  it('does not write in demo mode', () => {
    auth = { user: { id: 'demo-user-000' }, isDemo: true };
    mount();
    act(() => api.setAccent({ id: 'plum' }));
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
