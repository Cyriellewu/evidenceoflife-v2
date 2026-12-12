import { renderHook, waitFor, act } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { format } from 'date-fns';

const { invoke, rpc, auth } = vi.hoisted(() => ({
  invoke: vi.fn(),
  rpc: vi.fn(),
  auth: { user: { id: 'u1' } as unknown, session: { access_token: 'tok' } as unknown, isDemo: false },
}));

vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke }, rpc } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth }));

import {
  localDayBounds,
  mapGoogleEventsToImported,
  mergeGoogleWithImported,
  readShowInApp,
  GCAL_SHOW_IN_APP_EVENT,
} from '@/lib/googleCalendarTimeline';
import { useGoogleCalendarEvents } from '@/hooks/useGoogleCalendarEvents';
import { buildPlanBlocks } from '@/components/views/planTimeline/buildPlanBlocks';

const DAY = '2026-03-10';
const at = (h: number, m = 0) => new Date(2026, 2, 10, h, m).toISOString();

describe('localDayBounds', () => {
  it('spans the local day', () => {
    const b = localDayBounds(DAY)!;
    expect(new Date(b.timeMin).getTime()).toBe(new Date(2026, 2, 10, 0, 0, 0, 0).getTime());
    expect(new Date(b.timeMax).getTime()).toBe(new Date(2026, 2, 10, 23, 59, 59, 999).getTime());
    expect(Date.parse(b.timeMax) - Date.parse(b.timeMin)).toBeLessThanOrEqual(25 * 3600_000);
  });
  it('rejects malformed dates', () => {
    expect(localDayBounds('nope')).toBeNull();
    expect(localDayBounds('2026-02-31')).toBeNull();
  });
});

describe('mapGoogleEventsToImported', () => {
  const base = { id: 'e1', title: 'Standup', start: at(9), end: at(9, 30), allDay: false };
  it('maps timed events into the imported shape', () => {
    const [ev] = mapGoogleEventsToImported([base], DAY);
    expect(ev).toMatchObject({ id: 'gcal-e1', title: 'Standup', start_time: base.start, end_time: base.end, is_completed: false, import_batch_id: 'google-calendar' });
  });
  it('skips all-day, invalid and other-day events', () => {
    const out = mapGoogleEventsToImported([
      { ...base, id: 'a', allDay: true, start: '2026-03-10', end: '2026-03-11' },
      { ...base, id: 'b', start: 'garbage' },
      { ...base, id: 'c', start: new Date(2026, 2, 11, 9).toISOString() },
    ], DAY);
    expect(out).toEqual([]);
  });
  it('renders as a read-only imported block on the timeline', () => {
    const g = mapGoogleEventsToImported([base], DAY);
    const blocks = buildPlanBlocks([], g, [], undefined, undefined, undefined, DAY);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ source: 'imported', readOnly: true, startMin: 540, endMin: 570 });
  });
});

describe('mergeGoogleWithImported', () => {
  it('drops google events matching an ICS import by title and start', () => {
    const g = mapGoogleEventsToImported([
      { id: '1', title: ' standup ', start: at(9), end: at(10), allDay: false },
      { id: '2', title: 'Lunch', start: at(12), end: at(13), allDay: false },
    ], DAY);
    const imported = mapGoogleEventsToImported([{ id: 'x', title: 'Standup', start: at(9), end: at(10), allDay: false }], DAY)
      .map(e => ({ ...e, import_batch_id: 'ics' }));
    const merged = mergeGoogleWithImported(imported, g);
    expect(merged.map(e => e.title)).toEqual(['Standup', 'Lunch']);
  });
});

describe('showInApp gating', () => {
  beforeEach(() => {
    invoke.mockReset(); rpc.mockReset();
    rpc.mockResolvedValue({ data: true, error: null });
    invoke.mockResolvedValue({ data: { events: [{ id: 'e1', title: 'Standup', start: at(9), end: at(10), allDay: false }] }, error: null });
    auth.isDemo = false;
    window.localStorage.clear();
  });

  it('readShowInApp defaults on and honours false', () => {
    expect(readShowInApp()).toBe(true);
    window.localStorage.setItem('gcal.showInApp', 'false');
    expect(readShowInApp()).toBe(false);
  });

  it('fetches once with local bounds when connected and enabled', async () => {
    const { result } = renderHook(() => useGoogleCalendarEvents(DAY));
    await waitFor(() => expect(result.current).toHaveLength(1));
    expect(invoke).toHaveBeenCalledTimes(1);
    const body = invoke.mock.calls[0][1].body;
    expect(body).toMatchObject({ action: 'list', date: DAY, timeMin: localDayBounds(DAY)!.timeMin, timeMax: localDayBounds(DAY)!.timeMax });
    expect(format(new Date(body.timeMin), 'HH:mm')).toBe('00:00');
  });

  it('does not fetch when showInApp is off, then fetches when turned on', async () => {
    window.localStorage.setItem('gcal.showInApp', 'false');
    const { result } = renderHook(() => useGoogleCalendarEvents(DAY));
    await waitFor(() => expect(rpc).toHaveBeenCalled());
    await act(async () => { await Promise.resolve(); });
    expect(invoke).not.toHaveBeenCalled();
    expect(result.current).toEqual([]);
    act(() => { window.localStorage.setItem('gcal.showInApp', 'true'); window.dispatchEvent(new Event(GCAL_SHOW_IN_APP_EVENT)); });
    await waitFor(() => expect(result.current).toHaveLength(1));
  });

  it('skips entirely in demo mode', async () => {
    auth.isDemo = true;
    renderHook(() => useGoogleCalendarEvents(DAY));
    await act(async () => { await Promise.resolve(); });
    expect(rpc).not.toHaveBeenCalled();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('skips when not connected', async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    renderHook(() => useGoogleCalendarEvents(DAY));
    await waitFor(() => expect(rpc).toHaveBeenCalled());
    await act(async () => { await Promise.resolve(); });
    expect(invoke).not.toHaveBeenCalled();
  });

  it('fails silently with console.warn on a refresh failure', async () => {
    invoke.mockResolvedValue({ data: null, error: new Error('token expired') });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { result } = renderHook(() => useGoogleCalendarEvents(DAY));
    await waitFor(() => expect(warn).toHaveBeenCalled());
    expect(result.current).toEqual([]);
    warn.mockRestore();
  });
});
