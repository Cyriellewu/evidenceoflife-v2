import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mock, authValue } = vi.hoisted(() => ({
  mock: {} as { current: ReturnType<typeof import('./helpers/supabaseMock').createSupabaseMock> },
  authValue: { user: { id: 'user-1' } as { id: string } | null, isDemo: false, authReady: true },
}));
vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  mock.current = createSupabaseMock();
  return { supabase: mock.current.supabase };
});
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));

import { usePlaces } from '@/hooks/usePlaces';

const CITY = { id: 'c1', user_id: 'user-1', name: 'New York', country: 'US', lat: 40.7, lng: -74, created_at: '2026-01-01' };
const PLACE = { id: 'p1', user_id: 'user-1', city_id: 'c1', name: 'Joe Coffee', category: 'coffee', lat: 40.8057, lng: -73.9655, created_at: '2026-01-01' };

function tables(over: Partial<Record<'cities' | 'places' | 'visits', unknown[]>> = {}) {
  const data = { cities: [CITY], places: [PLACE], visits: [], ...over };
  return (call: { table: string; ops: { method: string; args: unknown[] }[] }) => {
    if (call.ops.some(o => o.method === 'upsert')) {
      const payload = call.ops.find(o => o.method === 'upsert')!.args[0] as Record<string, unknown>;
      return { data: payload, error: null };
    }
    if (call.ops.some(o => o.method === 'select')) return { data: data[call.table as keyof typeof data] ?? [], error: null };
    return { data: null, error: null };
  };
}

beforeEach(() => {
  mock.current.reset();
  authValue.user = { id: 'user-1' };
  authValue.isDemo = false;
  mock.current.setResolver(tables());
});

async function loaded() {
  const hook = renderHook(() => usePlaces());
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  return hook;
}

describe('usePlaces fetchAll', () => {
  it('builds cities -> places -> visits and never selects * or visits.photos', async () => {
    mock.current.setResolver(tables({ visits: [{ id: 'v1', place_id: 'p1', moment_id: 'm1', date: '2026-06-10', note: 'n' }] }));
    const { result } = await loaded();
    expect(result.current.cities).toHaveLength(1);
    expect(result.current.cities[0].places[0]).toMatchObject({ name: 'Joe Coffee', cityName: 'New York' });
    expect(result.current.cities[0].totalVisits).toBe(1);
    // Legacy visit rows hold base64 photos; the list query must not pull them.
    expect(result.current.cities[0].places[0].visits[0].photos).toEqual([]);

    for (const table of ['cities', 'places', 'visits']) {
      const [columns] = mock.current.selectArgs(table);
      expect(columns, table).toBeTruthy();
      expect(columns, table).not.toContain('*');
    }
    const visitCols = mock.current.selectArgs('visits')[0].split(',').map(s => s.trim());
    expect(visitCols).not.toContain('photos');
  });

  it('is empty and makes no requests in demo mode', async () => {
    authValue.user = null;
    authValue.isDemo = true;
    const { result } = await loaded();
    expect(result.current.cities).toEqual([]);
    expect(mock.current.calls).toHaveLength(0);
  });
});

describe('usePlaces.findOrCreatePlace', () => {
  it('returns the existing place without writing when name and coordinates match (case-insensitive)', async () => {
    const { result } = await loaded();
    mock.current.reset();
    let id: string | null = null;
    await act(async () => { id = await result.current.findOrCreatePlace('c1', 'Joe Coffee', 40.8057, -73.9655, 'coffee'); });
    expect(id).toBe('p1');
    expect(mock.current.calls).toHaveLength(0);
  });

  it('updates the existing row when the pin moved, then still returns its id', async () => {
    const { result } = await loaded();
    mock.current.reset();
    let id: string | null = null;
    await act(async () => { id = await result.current.findOrCreatePlace('c1', 'joe coffee', 40.81, -73.95, 'coffee'); });
    expect(id).toBe('p1');
    const update = mock.current.callsWith('places', 'update')[0];
    expect(mock.current.argsOf(update, 'update')![0]).toEqual({ name: 'joe coffee', category: 'coffee', lat: 40.81, lng: -73.95 });
    expect(update.ops.filter(o => o.method === 'eq').map(o => o.args)).toEqual([['id', 'p1'], ['user_id', 'user-1']]);
    expect(mock.current.callsWith('places', 'upsert')).toHaveLength(0);
  });

  it('creates a new place with a deterministic id when none exists', async () => {
    const { result } = await loaded();
    mock.current.reset();
    let a: string | null = null;
    let b: string | null = null;
    await act(async () => { a = await result.current.findOrCreatePlace('c1', 'Blue Bottle', 40.8073, -73.9645, 'coffee'); });
    const upsert = mock.current.callsWith('places', 'upsert')[0];
    const payload = mock.current.argsOf(upsert, 'upsert')![0] as Record<string, unknown>;
    expect(payload).toMatchObject({ user_id: 'user-1', city_id: 'c1', name: 'Blue Bottle', category: 'coffee' });
    expect(a).toBe(payload.id);
    expect(mock.current.argsOf(upsert, 'upsert')![1]).toEqual({ onConflict: 'id' });

    // Same logical place again -> same id, so a retry converges on one row.
    await act(async () => { b = await result.current.findOrCreatePlace('c1', 'blue bottle', 1, 2, 'coffee'); });
    expect(b).toBe(a);
  });

  it('reuses a place that exists in the database but is not in local state yet', async () => {
    const { result } = await loaded();
    mock.current.reset();
    mock.current.setResolver(call => (call.table === 'places' && call.ops.some(o => o.method === 'select')
      ? { data: [{ id: 'p9', name: 'Hidden Gem', lat: 1, lng: 2, category: 'park' }], error: null }
      : undefined));
    let id: string | null = null;
    await act(async () => { id = await result.current.findOrCreatePlace('c-other', 'Hidden Gem', 1, 2, 'park'); });
    expect(id).toBe('p9');
    expect(mock.current.callsWith('places', 'upsert')).toHaveLength(0);
    expect(mock.current.selectArgs('places')[0]).toBe('id, name, lat, lng, category');
  });

  it('returns null and logs when the create fails', async () => {
    const { result } = await loaded();
    mock.current.setResolver(call => (call.ops.some(o => o.method === 'upsert') ? { data: null, error: { message: 'boom' } } : { data: [], error: null }));
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let id: string | null = 'unset';
    await act(async () => { id = await result.current.findOrCreatePlace('c1', 'New Spot', 1, 2, 'other'); });
    errSpy.mockRestore();
    expect(id).toBeNull();
  });

  it('does nothing in demo mode', async () => {
    authValue.user = null;
    authValue.isDemo = true;
    const { result } = await loaded();
    let id: string | null = 'unset';
    await act(async () => { id = await result.current.findOrCreatePlace('c1', 'X', 1, 2, 'other'); });
    expect(id).toBeNull();
    expect(mock.current.calls).toHaveLength(0);
  });
});

describe('usePlaces.createVisit', () => {
  it('upserts a moment-bound visit under the moment id and strips inline data: photos', async () => {
    const { result } = await loaded();
    mock.current.reset();
    mock.current.setResolver(() => ({ data: [], error: null }));
    await act(async () => {
      await result.current.createVisit('p1', '2026-06-10', 'm1', 'note', ['a.jpg', 'a.jpg', 'data:image/png;base64,AAAA', '  ']);
    });
    const upsert = mock.current.callsWith('visits', 'upsert')[0];
    expect(mock.current.argsOf(upsert, 'upsert')![0]).toMatchObject({
      id: 'm1', moment_id: 'm1', place_id: 'p1', user_id: 'user-1', note: 'note', photos: ['a.jpg'],
    });
  });
});
