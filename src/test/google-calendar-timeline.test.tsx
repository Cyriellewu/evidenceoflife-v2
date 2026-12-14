import { renderHook, waitFor, act } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { format } from 'date-fns';

const { invoke, rpc, auth } = vi.hoisted(() => ({
  invoke: vi.fn(),
  rpc: vi.fn(),
  auth: { user: { id: 'u1' } as unknown, session: { access_token: 'tok' } as unknown, isDemo: false },
}));

vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke }, rpc } }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth }));

import {
  localDayBounds,
  mapGoogleEventsToImported,
  mergeGoogleWithImported,
  readShowInApp,
  isGoogleEventEditable,
  GCAL_SHOW_IN_APP_EVENT,
} from '@/lib/googleCalendarTimeline';
import { toast } from 'sonner';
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
  it('renders as a read-only imported block when there is no etag', () => {
    const g = mapGoogleEventsToImported([base], DAY);
    const blocks = buildPlanBlocks([], g, [], undefined, undefined, undefined, DAY);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ source: 'imported', readOnly: true, startMin: 540, endMin: 570 });
  });
  it('maps etag and edit metadata, and makes plain events editable', () => {
    const [ev] = mapGoogleEventsToImported([{ ...base, etag: '"e1"', updated: '2026-03-01T00:00:00Z' }], DAY);
    expect(ev.gcal).toEqual({ eventId: 'e1', etag: '"e1"', editable: true });
    const blocks = buildPlanBlocks([], [ev], [], undefined, undefined, undefined, DAY);
    expect(blocks[0].readOnly).toBeUndefined();
    expect(blocks[0].gcalEventId).toBe('e1');
  });
  it('keeps recurring and guest-owned events read-only, but allows organiser-owned guest events', () => {
    const etag = '"x"';
    expect(isGoogleEventEditable({ ...base, etag, recurringEventId: 'series' })).toBe(false);
    expect(isGoogleEventEditable({ ...base, etag, hasAttendees: true, organizerSelf: false })).toBe(false);
    expect(isGoogleEventEditable({ ...base, etag, hasAttendees: true, organizerSelf: true })).toBe(true);
    expect(isGoogleEventEditable({ ...base, etag, allDay: true })).toBe(false);
    const g = mapGoogleEventsToImported([
      { ...base, id: 'r', etag, recurringEventId: 'series' },
      { ...base, id: 'g', etag, hasAttendees: true },
    ], DAY);
    const blocks = buildPlanBlocks([], g, [], undefined, undefined, undefined, DAY);
    expect(blocks.every(b => b.readOnly === true && !b.gcalEventId)).toBe(true);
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
    await waitFor(() => expect(result.current.events).toHaveLength(1));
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
    expect(result.current.events).toEqual([]);
    act(() => { window.localStorage.setItem('gcal.showInApp', 'true'); window.dispatchEvent(new Event(GCAL_SHOW_IN_APP_EVENT)); });
    await waitFor(() => expect(result.current.events).toHaveLength(1));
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
    expect(result.current.events).toEqual([]);
    warn.mockRestore();
  });
});

describe('Google Calendar write-back', () => {
  const listed = (over = {}) => ({ id: 'e1', title: 'Standup', start: at(9), end: at(10), allDay: false, etag: '"v1"', ...over });
  const newStart = at(11);
  const newEnd = at(12);

  beforeEach(() => {
    invoke.mockReset(); rpc.mockReset();
    vi.mocked(toast.error).mockReset();
    rpc.mockResolvedValue({ data: true, error: null });
    auth.isDemo = false;
    window.localStorage.clear();
  });

  const setup = async (list = [listed()]) => {
    invoke.mockImplementation(async (_fn: string, opts: { body: { action: string } }) =>
      opts.body.action === 'list' ? { data: { events: list }, error: null } : { data: { event: { id: 'e1' } }, error: null });
    const hook = renderHook(() => useGoogleCalendarEvents(DAY));
    await waitFor(() => expect(hook.result.current.events).toHaveLength(1));
    invoke.mockClear();
    return hook;
  };

  it('PATCHes with the etag and tz, then refetches immediately', async () => {
    const { result } = await setup();
    await act(async () => { await result.current.updateEvent('e1', { start: newStart, end: newEnd }); });
    const calls = invoke.mock.calls.map(c => c[1].body);
    expect(calls[0]).toMatchObject({
      action: 'update', eventId: 'e1', etag: '"v1"',
      patch: { start: { dateTime: newStart }, end: { dateTime: newEnd } },
    });
    expect(typeof calls[0].patch.timeZone).toBe('string');
    expect(calls[1]).toMatchObject({ action: 'list', date: DAY });
  });

  it('renames via summary only (no times, no timeZone)', async () => {
    const { result } = await setup();
    await act(async () => { await result.current.updateEvent('e1', { title: 'Sync' }); });
    expect(invoke.mock.calls[0][1].body.patch).toEqual({ summary: 'Sync' });
  });

  it('on a 412 conflict it refetches and toasts', async () => {
    const { result } = await setup();
    invoke.mockImplementation(async (_fn: string, opts: { body: { action: string } }) =>
      opts.body.action === 'update' ? { data: { conflict: true }, error: null } : { data: { events: [listed({ etag: '"v2"', title: 'Remote' })] }, error: null });
    let ok = true;
    await act(async () => { ok = await result.current.updateEvent('e1', { start: newStart, end: newEnd }); });
    expect(ok).toBe(false);
    expect(toast.error).toHaveBeenCalled();
    expect(invoke.mock.calls.map(c => c[1].body.action)).toEqual(['update', 'list']);
    await waitFor(() => expect(result.current.events[0].title).toBe('Remote'));
  });

  it('on gone it refetches and drops the event', async () => {
    const { result } = await setup();
    invoke.mockImplementation(async (_fn: string, opts: { body: { action: string } }) =>
      opts.body.action === 'update' ? { data: { gone: true }, error: null } : { data: { events: [] }, error: null });
    await act(async () => { await result.current.updateEvent('e1', { title: 'x' }); });
    await waitFor(() => expect(result.current.events).toEqual([]));
  });

  it('delete calls the delete action, then refetches', async () => {
    const { result } = await setup();
    invoke.mockImplementation(async (_fn: string, opts: { body: { action: string } }) =>
      opts.body.action === 'delete' ? { data: { success: true }, error: null } : { data: { events: [] }, error: null });
    await act(async () => { await result.current.deleteEvent('e1'); });
    expect(invoke.mock.calls.map(c => c[1].body.action)).toEqual(['delete', 'list']);
    await waitFor(() => expect(result.current.events).toEqual([]));
  });

  it('makes no calls at all in demo mode', async () => {
    auth.isDemo = true;
    const { result } = renderHook(() => useGoogleCalendarEvents(DAY));
    await act(async () => { await result.current.updateEvent('e1', { title: 'x' }); await result.current.deleteEvent('e1'); });
    expect(invoke).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
});
