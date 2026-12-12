import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mock, authValue, toastSpy, trackSpy } = vi.hoisted(() => ({
  mock: {} as { current: ReturnType<typeof import('./helpers/supabaseMock').createSupabaseMock> },
  authValue: { user: { id: 'user-1' } as { id: string } | null, isDemo: false, authReady: true },
  toastSpy: Object.assign(vi.fn(), { error: vi.fn(), warning: vi.fn(), success: vi.fn() }),
  trackSpy: vi.fn(),
}));
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  mock.current = createSupabaseMock();
  return { supabase: mock.current.supabase };
});
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));
vi.mock('sonner', () => ({ toast: toastSpy }));
vi.mock('@/lib/analytics', () => ({
  trackEvent: trackSpy,
  hasTrackedFirstAction: () => true,
  markFirstActionTracked: vi.fn(),
}));

import { useMoments } from '@/hooks/useMoments';

const row = (over: Record<string, unknown> = {}) => ({
  id: 'm1', date: '2026-06-10', text: 'hello', emoji: null, photos: [], links: [], tags: [],
  is_special: false, created_at: '2026-06-10T09:00:00.000Z',
  timer_started_at: null, timer_ended_at: null, timer_seconds: 0,
  location_name: null, location_lat: null, location_lng: null, location_category: null,
  ...over,
});

beforeEach(() => {
  mock.current.reset();
  authValue.user = { id: 'user-1' };
  authValue.isDemo = false;
  toastSpy.mockClear(); toastSpy.error.mockClear(); toastSpy.warning.mockClear();
  trackSpy.mockClear();
  mock.current.setResolver(call => {
    if (call.ops.some(o => o.method === 'insert')) {
      const payload = call.ops.find(o => o.method === 'insert')!.args[0] as Record<string, unknown>;
      return { data: row({ ...payload, id: payload.id ?? 'new-id', created_at: '2026-06-10T10:00:00.000Z' }), error: null };
    }
    if (call.ops.some(o => o.method === 'select')) return { data: [row()], error: null };
    return { data: null, error: null };
  });
});

async function loaded() {
  const hook = renderHook(() => useMoments());
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  return hook;
}

describe('useMoments list query shape (egress guard)', () => {
  it('never uses select("*") or an empty select on the moments table', async () => {
    await loaded();
    const selects = mock.current.selectArgs('moments');
    expect(selects.length).toBeGreaterThan(0);
    for (const columns of selects) {
      expect(columns).not.toBe('');
      expect(columns).not.toContain('*');
    }
  });

  it('asks for an explicit column list scoped to the user, newest first, in pages', async () => {
    await loaded();
    const list = mock.current.calls.find(c => c.table === 'moments' && c.ops.some(o => o.method === 'select'))!;
    const columns = String(mock.current.argsOf(list, 'select')![0]).split(',').map(s => s.trim());
    expect(columns).toEqual(expect.arrayContaining(['id', 'date', 'text', 'created_at', 'location_name', 'timer_seconds']));
    expect(mock.current.argsOf(list, 'eq')).toEqual(['user_id', 'user-1']);
    expect(mock.current.argsOf(list, 'order')).toEqual(['created_at', { ascending: false }]);
    expect(mock.current.argsOf(list, 'range')).toEqual([0, 19]);
  });

  it('drops inline data: photos from fetched rows so they never reach the UI state', async () => {
    mock.current.setResolver(() => ({
      data: [row({ photos: ['data:image/png;base64,AAAA', 'user-1/photo.webp'] })],
      error: null,
    }));
    const { result } = await loaded();
    expect(result.current.moments[0].photos).toEqual(['user-1/photo.webp']);
  });

  it('fetches the next page only when the previous page was full', async () => {
    const page = Array.from({ length: 20 }, (_, i) => row({ id: `m${i}`, created_at: `2026-06-10T09:${String(i).padStart(2, '0')}:00.000Z` }));
    let n = 0;
    mock.current.setResolver(() => ({ data: n++ === 0 ? page : [row({ id: 'last' })], error: null }));
    const { result } = await loaded();
    const ranges = mock.current.calls.filter(c => c.table === 'moments').map(c => mock.current.argsOf(c, 'range'));
    expect(ranges).toEqual([[0, 19], [20, 39]]);
    expect(result.current.moments).toHaveLength(21);
  });

  it('falls back to a links-free explicit list when the links column is missing', async () => {
    let n = 0;
    mock.current.setResolver(() => (n++ === 0
      ? { data: null, error: { message: 'column moments.links does not exist' } }
      : { data: [row()], error: null }));
    const { result } = await loaded();
    const selects = mock.current.selectArgs('moments');
    expect(selects).toHaveLength(2);
    expect(selects[0]).toContain('links');
    expect(selects[1]).not.toContain('links');
    for (const s of selects) expect(s).not.toContain('*');
    expect(result.current.moments).toHaveLength(1);
  });

  // moments.photos is currently part of the primary and fallback list selects
  // (only the last-resort "lean" fallback leaves it out). Left as a todo so the
  // gap is visible; see the PR notes.
  it.todo('keeps moments.photos out of the primary list query');
});

describe('useMoments writes', () => {
  it('addMoment inserts the mapped payload for the signed-in user and prepends the saved row', async () => {
    const { result } = await loaded();
    mock.current.reset();
    let saved: unknown;
    await act(async () => {
      saved = await result.current.addMoment({
        date: '2026-06-10', text: 'Iced latte', emoji: '☕', photos: [], tags: ['coffee'],
        location: { name: 'Joe Coffee', lat: 40.8, lng: -73.96, category: 'coffee' },
      });
    });
    const insert = mock.current.callsWith('moments', 'insert')[0];
    expect(mock.current.argsOf(insert, 'insert')![0]).toMatchObject({
      user_id: 'user-1', date: '2026-06-10', text: 'Iced latte', emoji: '☕', photos: [], tags: ['coffee'],
      location_name: 'Joe Coffee', location_lat: 40.8, location_lng: -73.96, location_category: 'coffee',
      is_special: false, links: [],
    });
    expect(saved).toMatchObject({ text: 'Iced latte', location: { name: 'Joe Coffee' } });
    expect(result.current.moments[0].text).toBe('Iced latte');
    expect(trackSpy).toHaveBeenCalledWith('moment_created', expect.objectContaining({ has_location: true, source: 'manual' }));
    // The insert-and-return uses a bare select(), which is the row it just wrote.
    expect(insert.ops.map(o => o.method)).toEqual(['insert', 'select', 'single']);
  });

  it('addMoment retries without links when that column is missing', async () => {
    const { result } = await loaded();
    mock.current.reset();
    let n = 0;
    mock.current.setResolver(call => {
      if (!call.ops.some(o => o.method === 'insert')) return undefined;
      return n++ === 0
        ? { data: null, error: { message: 'column "links" of relation "moments" does not exist' } }
        : { data: row({ text: 'retry ok', id: 'r1' }), error: null };
    });
    await act(async () => { await result.current.addMoment({ date: '2026-06-10', text: 'retry ok', photos: [] }); });
    const inserts = mock.current.callsWith('moments', 'insert');
    expect(inserts).toHaveLength(2);
    expect(mock.current.argsOf(inserts[0], 'insert')![0]).toHaveProperty('links');
    expect(mock.current.argsOf(inserts[1], 'insert')![0]).not.toHaveProperty('links');
    expect(result.current.moments[0].id).toBe('r1');
  });

  it('addMoment surfaces a save failure and leaves the list unchanged', async () => {
    const { result } = await loaded();
    const before = result.current.moments.length;
    mock.current.setResolver(call => (call.ops.some(o => o.method === 'insert') ? { data: null, error: { message: 'boom' } } : undefined));
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let saved: unknown = 'unset';
    await act(async () => { saved = await result.current.addMoment({ date: '2026-06-10', text: 'nope', photos: [] }); });
    errSpy.mockRestore();
    expect(saved).toBeUndefined();
    expect(toastSpy.error).toHaveBeenCalledWith('Failed to save moment');
    expect(result.current.moments).toHaveLength(before);
  });

  it('addMoment ignores a double submit of the same draft while the first is in flight', async () => {
    const { result } = await loaded();
    mock.current.reset();
    await act(async () => {
      await Promise.all([
        result.current.addMoment({ date: '2026-06-10', text: 'twice', photos: [] }),
        result.current.addMoment({ date: '2026-06-10', text: 'twice', photos: [] }),
      ]);
    });
    expect(mock.current.callsWith('moments', 'insert')).toHaveLength(1);
  });

  it('editMoment sends only the changed columns, scoped by id, and merges them into state', async () => {
    const { result } = await loaded();
    mock.current.reset();
    await act(async () => { await result.current.editMoment('m1', { text: 'edited', isSpecial: true, tags: ['a'] }); });
    const update = mock.current.callsWith('moments', 'update')[0];
    expect(mock.current.argsOf(update, 'update')![0]).toEqual({ text: 'edited', is_special: true, tags: ['a'] });
    expect(mock.current.argsOf(update, 'eq')).toEqual(['id', 'm1']);
    expect(result.current.moments.find(m => m.id === 'm1')).toMatchObject({ text: 'edited', isSpecial: true });
  });

  it('editMoment with a null location clears every location column', async () => {
    mock.current.setResolver(() => ({ data: [row({ location_name: 'Spot', location_lat: 1, location_lng: 2, location_category: 'park' })], error: null }));
    const { result } = await loaded();
    expect(result.current.moments[0].location?.name).toBe('Spot');
    mock.current.reset();
    await act(async () => { await result.current.editMoment('m1', { location: null }); });
    const update = mock.current.callsWith('moments', 'update')[0];
    expect(mock.current.argsOf(update, 'update')![0]).toEqual({
      location_name: null, location_lat: null, location_lng: null, location_category: null,
    });
    expect(result.current.moments[0].location).toBeUndefined();
  });

  it('editMoment keeps local state untouched when the write fails', async () => {
    const { result } = await loaded();
    mock.current.setResolver(call => (call.ops.some(o => o.method === 'update') ? { data: null, error: { message: 'boom' } } : undefined));
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => { await result.current.editMoment('m1', { text: 'lost' }); });
    errSpy.mockRestore();
    expect(result.current.moments[0].text).toBe('hello');
  });

  it('deleteMoment deletes by id then removes it; a failed delete keeps it', async () => {
    const { result } = await loaded();
    mock.current.reset();
    await act(async () => { await result.current.deleteMoment('m1'); });
    const del = mock.current.callsWith('moments', 'delete')[0];
    expect(mock.current.argsOf(del, 'eq')).toEqual(['id', 'm1']);
    expect(result.current.moments).toHaveLength(0);
  });

  it('deleteMoment keeps the moment when the delete fails', async () => {
    const { result } = await loaded();
    mock.current.setResolver(call => (call.ops.some(o => o.method === 'delete') ? { data: null, error: { message: 'boom' } } : undefined));
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => { await result.current.deleteMoment('m1'); });
    errSpy.mockRestore();
    expect(result.current.moments).toHaveLength(1);
  });

  it('restoreMoment (undo) re-inserts the original id and created_at, and rolls back on failure', async () => {
    const { result } = await loaded();
    const snapshot = result.current.moments[0];
    await act(async () => { await result.current.deleteMoment('m1'); });
    mock.current.reset();
    await act(async () => { await result.current.restoreMoment(snapshot); });
    const insert = mock.current.callsWith('moments', 'insert')[0];
    expect(mock.current.argsOf(insert, 'insert')![0]).toMatchObject({
      id: 'm1', user_id: 'user-1', text: 'hello', created_at: snapshot.createdAt,
    });
    expect(result.current.moments.map(m => m.id)).toEqual(['m1']);

    await act(async () => { await result.current.deleteMoment('m1'); });
    mock.current.setResolver(call => (call.ops.some(o => o.method === 'insert') ? { data: null, error: { message: 'boom' } } : undefined));
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => { await result.current.restoreMoment(snapshot); });
    errSpy.mockRestore();
    expect(result.current.moments).toHaveLength(0);
  });
});

describe('useMoments demo mode', () => {
  it('serves demo data and edits it locally without touching supabase', async () => {
    authValue.user = null;
    authValue.isDemo = true;
    const { result } = await loaded();
    expect(result.current.moments.length).toBeGreaterThan(0);
    const id = result.current.moments[0].id;
    await act(async () => { await result.current.editMoment(id, { text: 'demo edit' }); });
    expect(result.current.moments.find(m => m.id === id)?.text).toBe('demo edit');
    await act(async () => { await result.current.deleteMoment(id); });
    expect(result.current.moments.find(m => m.id === id)).toBeUndefined();
    expect(mock.current.calls).toHaveLength(0);
  });
});
