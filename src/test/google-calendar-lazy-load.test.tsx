import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { invoke, rpc, session } = vi.hoisted(() => ({
  invoke: vi.fn(),
  rpc: vi.fn(),
  session: { access_token: 'test-access-token' },
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke }, rpc },
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'user-1' }, session }),
}));

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));
vi.mock('sonner', () => ({
  toast: { error: toastError },
}));

/** What supabase-js hands back for a non-2xx edge function answer. */
function functionError(body: unknown, status: number) {
  return Object.assign(new Error('Edge Function returned a non-2xx status code'), {
    context: new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }),
  });
}

import { useGoogleCalendar } from '@/hooks/useGoogleCalendar';

describe('useGoogleCalendar', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: vi.fn(() => null),
        setItem: vi.fn(),
        removeItem: vi.fn(),
        clear: vi.fn(),
      },
    });
    invoke.mockReset();
    rpc.mockReset();
    rpc.mockResolvedValue({ data: true, error: null });
    invoke.mockResolvedValue({
      data: { calendars: [{ id: 'primary', summary: 'Primary', primary: true }] },
      error: null,
    });
  });

  it('does not refresh calendar credentials until calendar controls are opened', async () => {
    const { rerender } = renderHook(
      ({ loadCalendars }) => useGoogleCalendar({ loadCalendars }),
      { initialProps: { loadCalendars: false } },
    );

    await waitFor(() => expect(rpc).toHaveBeenCalledWith('is_google_calendar_connected'));
    expect(invoke).not.toHaveBeenCalled();

    await act(async () => {
      rerender({ loadCalendars: true });
    });

    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('google-calendar-sync', {
        headers: { Authorization: 'Bearer test-access-token' },
        body: { action: 'listCalendars' },
      });
    });
  });

  it('a failed background token refresh stays quiet: no toast, still connected, inline retry', async () => {
    toastError.mockReset();
    invoke.mockResolvedValueOnce({ data: null, error: functionError({ error: 'refresh failed', status: 401 }, 502) });
    const { result } = renderHook(() => useGoogleCalendar({ loadCalendars: true }));

    await waitFor(() => expect(result.current.calendarsStatus).toBe('failed'));
    expect(toastError).not.toHaveBeenCalled();
    expect(result.current.connected).toBe(true);

    act(() => result.current.reloadCalendars());
    await waitFor(() => expect(result.current.calendarsStatus).toBe('ready'));
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(result.current.calendars).toEqual([{ id: 'primary', summary: 'Primary', primary: true }]);
    expect(toastError).not.toHaveBeenCalled();
  });

  it('a revoked grant asks to reconnect instead of toasting', async () => {
    toastError.mockReset();
    invoke.mockResolvedValueOnce({ data: null, error: functionError({ error: 'reconnect' }, 401) });
    const { result } = renderHook(() => useGoogleCalendar({ loadCalendars: true }));
    await waitFor(() => expect(result.current.calendarsStatus).toBe('reconnect'));
    expect(toastError).not.toHaveBeenCalled();
    expect(result.current.connected).toBe(true);
  });
});
