import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { auth, db } = vi.hoisted(() => ({
  auth: { user: { id: 'user-1' } as { id: string } | null, isDemo: false, authReady: true },
  db: {
    select: vi.fn(),
    upsert: vi.fn(),
    from: vi.fn(),
  },
}));

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: db.from } }));

import { useNoteCategories, CATEGORY_SYNC_DEBOUNCE_MS, categoriesDirtyKey, categoriesSyncedKey } from '@/hooks/useNoteCategories';
import { addCategory, categoriesKey, fromRemoteCategories, mergeCategories, MAX_CATEGORY_NAME, renameCategory } from '@/lib/noteCategories';

const row = (id: string, name: string, color: number, order: number) => ({ id, name, color, order });

function mockDb(selectResult: { data: unknown; error: unknown }, upsertResult: { error: unknown } = { error: null }) {
  db.select.mockResolvedValue(selectResult);
  db.upsert.mockResolvedValue(upsertResult);
  db.from.mockImplementation(() => ({
    select: (cols: string) => ({ eq: () => ({ maybeSingle: () => { db.select.mock.calls.push([cols]); return db.select(); } }) }),
    upsert: db.upsert,
  }));
}

beforeEach(() => {
  localStorage.clear();
  auth.user = { id: 'user-1' };
  auth.isDemo = false;
  auth.authReady = true;
  db.select.mockReset();
  db.upsert.mockReset();
  db.from.mockReset();
});
afterEach(() => vi.useRealTimers());

describe('note categories sync', () => {
  it('uploads local categories when the database row is empty', async () => {
    mockDb({ data: null, error: null });
    renderHook(() => useNoteCategories());
    await waitFor(() => expect(db.upsert).toHaveBeenCalledTimes(1));
    const [payload, opts] = db.upsert.mock.calls[0];
    expect(payload.user_id).toBe('user-1');
    expect(payload.categories.map((c: { id: string }) => c.id)).toEqual(['free-time', 'reminder']);
    expect(payload.categories[0]).toEqual(row('free-time', "When I'm Free", 0, 0));
    expect(opts).toEqual({ onConflict: 'user_id' });
  });

  it('reads only the categories column', async () => {
    mockDb({ data: { categories: [row('a', 'A', 2, 0)] }, error: null });
    renderHook(() => useNoteCategories());
    await waitFor(() => expect(db.select).toHaveBeenCalled());
    expect(db.select.mock.calls.some(c => c[0] === 'categories')).toBe(true);
  });

  it('prefers the database order and keeps local-only ids', async () => {
    localStorage.setItem(categoriesKey('user-1'), JSON.stringify([
      { id: 'a', name: 'Old A', colorIndex: 0 },
      { id: 'local', name: 'Local', colorIndex: 3 },
    ]));
    mockDb({ data: { categories: [row('b', 'B', 1, 0), row('a', 'New A', 4, 1)] }, error: null });
    const { result } = renderHook(() => useNoteCategories());
    await waitFor(() => expect(result.current.categories.map(c => c.id)).toEqual(['b', 'a', 'local']));
    expect(result.current.categories[1]).toEqual({ id: 'a', name: 'New A', colorIndex: 4 });
    // the local-only category is pushed back so other devices get it
    await waitFor(() => expect(db.upsert).toHaveBeenCalledTimes(1));
    expect(db.upsert.mock.calls[0][0].categories.map((c: { id: string }) => c.id)).toEqual(['b', 'a', 'local']);
  });

  it('merge helper is union by id, remote first', () => {
    expect(mergeCategories([{ id: 'x', name: 'X', colorIndex: 0 }], [{ id: 'x', name: 'old', colorIndex: 1 }, { id: 'y', name: 'Y', colorIndex: 2 }]).map(c => c.id))
      .toEqual(['x', 'y']);
    expect(fromRemoteCategories('nope')).toBeNull();
    expect(fromRemoteCategories([row('b', 'B', 0, 1), row('a', 'A', 0, 0)])?.map(c => c.id)).toEqual(['a', 'b']);
  });

  it('a fresh device (untouched defaults) takes the database list as is', () => {
    const defaults = [{ id: 'free-time', name: "When I'm Free", colorIndex: 0 }, { id: 'reminder', name: 'Reminders', colorIndex: 1 }];
    expect(mergeCategories([{ id: 'x', name: 'X', colorIndex: 0 }], defaults).map(c => c.id)).toEqual(['x']);
  });

  it('debounces writes after changes', async () => {
    mockDb({ data: { categories: [row('a', 'A', 0, 0)] }, error: null });
    const { result } = renderHook(() => useNoteCategories());
    await waitFor(() => expect(result.current.categories.map(c => c.id)).toEqual(['a']));
    await waitFor(() => expect(db.select).toHaveBeenCalled());
    await act(async () => { await new Promise(r => setTimeout(r, 0)); });
    db.upsert.mockClear();
    vi.useFakeTimers();
    act(() => { result.current.rename('a', 'B'); });
    act(() => { result.current.cycleColor('a'); });
    act(() => { vi.advanceTimersByTime(CATEGORY_SYNC_DEBOUNCE_MS - 50); });
    expect(db.upsert).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    expect(db.upsert).toHaveBeenCalledTimes(1);
    expect(db.upsert.mock.calls[0][0].categories).toEqual([row('a', 'B', 1, 0)]);
  });

  it('demo mode makes no calls', async () => {
    auth.isDemo = true;
    mockDb({ data: null, error: null });
    const { result } = renderHook(() => useNoteCategories());
    act(() => { result.current.add('n', 'New'); });
    await new Promise(r => setTimeout(r, CATEGORY_SYNC_DEBOUNCE_MS + 100));
    expect(db.from).not.toHaveBeenCalled();
  });

  it('signed-out makes no calls', async () => {
    auth.user = null;
    mockDb({ data: null, error: null });
    renderHook(() => useNoteCategories());
    await new Promise(r => setTimeout(r, 50));
    expect(db.from).not.toHaveBeenCalled();
  });

  it.each([
    ['PGRST205', { code: 'PGRST205', message: 'not found' }],
    ['42P01', { code: '42P01', message: 'relation does not exist' }],
  ])('missing table (%s) stays local and silent', async (_n, error) => {
    mockDb({ data: null, error });
    const { result } = renderHook(() => useNoteCategories());
    await waitFor(() => expect(db.select).toHaveBeenCalled());
    act(() => { result.current.add('n', 'New'); });
    await new Promise(r => setTimeout(r, CATEGORY_SYNC_DEBOUNCE_MS + 100));
    expect(db.upsert).not.toHaveBeenCalled();
    expect(result.current.categories.map(c => c.id)).toContain('n');
    expect(JSON.parse(localStorage.getItem(categoriesKey('user-1')) ?? '[]').map((c: { id: string }) => c.id)).toContain('n');
  });

  it('flushes a pending write when the view unmounts before the debounce fires', async () => {
    mockDb({ data: { categories: [row('a', 'A', 0, 0)] }, error: null });
    const { result, unmount } = renderHook(() => useNoteCategories());
    await waitFor(() => expect(result.current.categories.map(c => c.id)).toEqual(['a']));
    await act(async () => { await new Promise(r => setTimeout(r, 20)); });
    db.upsert.mockClear();
    act(() => { result.current.rename('a', 'Renamed'); });
    expect(db.upsert).not.toHaveBeenCalled();
    unmount();
    await waitFor(() => expect(db.upsert).toHaveBeenCalledTimes(1));
    expect(db.upsert.mock.calls[0][0].categories).toEqual([row('a', 'Renamed', 0, 0)]);
  });

  it('a failed write is not reverted by the next first sync (local wins while dirty)', async () => {
    mockDb({ data: { categories: [row('a', 'A', 0, 0)] }, error: null });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const first = renderHook(() => useNoteCategories());
    await waitFor(() => expect(first.result.current.categories.map(c => c.id)).toEqual(['a']));
    await act(async () => { await new Promise(r => setTimeout(r, 20)); });
    db.upsert.mockClear();
    db.upsert.mockResolvedValue({ error: { code: '500', message: 'boom' } });
    act(() => { first.result.current.rename('a', 'Offline edit'); });
    first.unmount();
    await waitFor(() => expect(db.upsert).toHaveBeenCalled());
    expect(localStorage.getItem(categoriesDirtyKey('user-1'))).toBe('1');
    expect(warn).toHaveBeenCalled();

    db.upsert.mockReset();
    db.upsert.mockResolvedValue({ error: null });
    const second = renderHook(() => useNoteCategories());
    await waitFor(() => expect(db.upsert).toHaveBeenCalledTimes(1));
    expect(second.result.current.categories[0].name).toBe('Offline edit');
    expect(db.upsert.mock.calls[0][0].categories).toEqual([row('a', 'Offline edit', 0, 0)]);
    await waitFor(() => expect(localStorage.getItem(categoriesDirtyKey('user-1'))).toBeNull());
    warn.mockRestore();
  });

  it('a deletion on another device is not resurrected after this device has synced once', async () => {
    localStorage.setItem(categoriesKey('user-1'), JSON.stringify([
      { id: 'a', name: 'A', colorIndex: 0 },
      { id: 'gone', name: 'Deleted elsewhere', colorIndex: 1 },
    ]));
    localStorage.setItem(categoriesSyncedKey('user-1'), '1');
    mockDb({ data: { categories: [row('a', 'A', 0, 0)] }, error: null });
    const { result } = renderHook(() => useNoteCategories());
    await waitFor(() => expect(result.current.categories.map(c => c.id)).toEqual(['a']));
    await act(async () => { await new Promise(r => setTimeout(r, 20)); });
    expect(db.upsert).not.toHaveBeenCalled();
  });

  it('caps over-long names and the list size', () => {
    const long = 'x'.repeat(500);
    const added = addCategory([], 'a', long);
    expect(added[0].name).toHaveLength(MAX_CATEGORY_NAME);
    expect(renameCategory(added, 'a', long)[0].name).toHaveLength(MAX_CATEGORY_NAME);
    expect(fromRemoteCategories([row('a', long, 0, 0)])?.[0].name).toHaveLength(MAX_CATEGORY_NAME);
    const full = Array.from({ length: 50 }, (_, i) => ({ id: `c${i}`, name: 'n', colorIndex: 0 }));
    expect(addCategory(full, 'extra', 'More')).toBe(full);
  });

  it.each([
    ['PGRST205', { code: 'PGRST205', message: 'not in schema cache' }],
    ['42P01', { code: '42P01', message: 'relation does not exist' }],
  ])('a write hitting a missing table (%s) goes local-only and stops retrying', async (_n, error) => {
    mockDb({ data: null, error: null }, { error });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { result } = renderHook(() => useNoteCategories());
    await waitFor(() => expect(db.upsert).toHaveBeenCalledTimes(1)); // first-sync upload fails
    act(() => { result.current.add('n', 'New'); });
    act(() => { result.current.rename('n', 'Newer'); });
    await new Promise(r => setTimeout(r, CATEGORY_SYNC_DEBOUNCE_MS + 150));
    expect(db.upsert).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
    expect(result.current.categories.map(c => c.name)).toContain('Newer');
    warn.mockRestore();
  });

  it('an account switch never writes one user\'s list under another user_id', async () => {
    mockDb({ data: { categories: [row('a', 'A', 0, 0)] }, error: null });
    db.from.mockImplementation(() => ({
      select: () => ({ eq: (_c: string, uid: string) => ({ maybeSingle: async () => (
        uid === 'user-1' ? { data: { categories: [row('a', 'A', 0, 0)] }, error: null } : { data: { categories: [row('b', 'B', 0, 0)] }, error: null }
      ) }) }),
      upsert: db.upsert,
    }));
    const { result, rerender } = renderHook(() => useNoteCategories());
    await waitFor(() => expect(result.current.categories.map(c => c.id)).toEqual(['a']));
    await act(async () => { await new Promise(r => setTimeout(r, 20)); });
    db.upsert.mockClear();
    act(() => { result.current.rename('a', 'A edited, unsent'); });
    auth.user = { id: 'user-2' };
    rerender();
    await waitFor(() => expect(result.current.categories.map(c => c.id)).toEqual(['b']));
    await new Promise(r => setTimeout(r, CATEGORY_SYNC_DEBOUNCE_MS + 150));
    for (const [payload] of db.upsert.mock.calls) {
      const ids = payload.categories.map((c: { id: string }) => c.id);
      if (payload.user_id === 'user-2') {
        expect(ids).toEqual(['b']);
        expect(JSON.stringify(payload)).not.toContain('A edited');
      } else {
        expect(ids).not.toContain('b'); // B's list never lands under A either
      }
    }
  });

  it('two devices both dirty: last writer wins, the second device overwrites the first', async () => {
    // Device 1 already pushed [r]; this device has its own unsynced edit.
    localStorage.setItem(categoriesKey('user-1'), JSON.stringify([{ id: 'mine', name: 'Mine', colorIndex: 2 }]));
    localStorage.setItem(categoriesDirtyKey('user-1'), '1');
    mockDb({ data: { categories: [row('r', 'Other device', 0, 0)] }, error: null });
    const { result } = renderHook(() => useNoteCategories());
    await waitFor(() => expect(db.upsert).toHaveBeenCalledTimes(1));
    expect(db.upsert.mock.calls[0][0].categories).toEqual([row('mine', 'Mine', 2, 0)]);
    expect(result.current.categories.map(c => c.id)).toEqual(['mine']);
  });

  it('fromRemoteCategories tolerates malformed jsonb', () => {
    for (const bad of [null, undefined, 'x', 3, {}, { id: 'a' }]) expect(fromRemoteCategories(bad)).toBeNull();
    expect(fromRemoteCategories([])).toEqual([]);
    const out = fromRemoteCategories([
      null, 5, 'str', { name: 'no id' }, { id: '' },
      { id: 'dup', name: 'First', color: 1, order: 0 },
      { id: 'dup', name: 'Second', color: 2, order: 1 },
      { id: 'neg', name: 'Neg', color: -3, order: 2 },
      { id: 'nan', name: 'Nan', color: Number.NaN, order: 3 },
      { id: 'big', name: 'Big', color: 13, order: 4 },
      { id: 'noorder', name: 'NoOrder', color: 1 },
      { id: 'badname', name: 42, color: 1, order: 6 },
      { id: 'blank', name: '   ', color: 1, order: 7 },
    ]);
    expect(out?.map(c => c.id)).toEqual(['dup', 'neg', 'nan', 'big', 'noorder', 'badname', 'blank'].sort((a, b) => {
      const order: Record<string, number> = { dup: 0, neg: 2, nan: 3, big: 4, noorder: 10, badname: 6, blank: 7 };
      return order[a] - order[b];
    }));
    const byId = Object.fromEntries((out ?? []).map(c => [c.id, c]));
    expect(byId.dup.name).toBe('First');
    expect(byId.neg.colorIndex).toBe(0);
    expect(byId.nan.colorIndex).toBe(0);
    expect(byId.big.colorIndex).toBe(1);
    expect(byId.badname.name).toBe('badname');
    expect(byId.blank.name).toBe('blank');
    for (const c of out ?? []) expect(Number.isInteger(c.colorIndex) && c.colorIndex >= 0 && c.colorIndex < 6).toBe(true);
  });
});
