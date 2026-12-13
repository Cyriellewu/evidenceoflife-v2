/**
 * Life Map cards stuck on "Area 3", "Area 5"…: city names must resolve from
 * the free reverse geocoder, never be a placeholder, and be remembered.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: vi.fn(async () => ({ data: { city: 'Edge City', name: 'Current location' }, error: null })) } },
}));

import { getCachedCityName, isUnknownCityName, photonLang, pickCityFromPhoton, resolveCityName } from '@/lib/cityName';

const okJson = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response;

describe('city names', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('treats placeholders as unknown', () => {
    for (const n of ['', 'Unknown', '未知', 'Current location', '当前位置', 'Area 5']) expect(isUnknownCityName(n)).toBe(true);
    expect(isUnknownCityName('Budapest')).toBe(false);
  });

  it('picks city, then town/village, then the place itself, then county/state', () => {
    expect(pickCityFromPhoton({ name: 'Cafe', city: 'Reno', state: 'Nevada' })).toBe('Reno');
    expect(pickCityFromPhoton({ name: 'Trailhead', village: 'Zephyr Cove', county: 'Douglas County' })).toBe('Zephyr Cove');
    expect(pickCityFromPhoton({ name: 'South Lake Tahoe', type: 'city', state: 'California' })).toBe('South Lake Tahoe');
    expect(pickCityFromPhoton({ name: 'Somewhere', county: 'El Dorado County', state: 'California' })).toBe('El Dorado County');
    expect(pickCityFromPhoton(undefined)).toBe('');
  });

  it('resolves through Photon, remembers the answer, and does not ask twice', async () => {
    const fetchMock = vi.fn(async () => okJson({ features: [{ properties: { name: '999 Pho', city: 'Reno' } }] }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await resolveCityName(39.53, -119.81, 'en')).toBe('Reno');
    expect(getCachedCityName(39.53, -119.81, 'en')).toBe('Reno');
    expect(await resolveCityName(39.531, -119.812, 'en')).toBe('Reno'); // same ~1 km cell
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('falls back to the edge function when Photon fails, and never keeps a placeholder', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    expect(await resolveCityName(47.5, 19.04, 'en')).toBe('Edge City');
  });
});

describe('neighbourhoods roll up to the city', () => {
  it('uses the city for a Fremont (Seattle) result, never the neighbourhood name', () => {
    expect(pickCityFromPhoton({ name: 'Fremont', type: 'district', city: 'Seattle', state: 'Washington' })).toBe('Seattle');
    expect(pickCityFromPhoton({ name: 'Fremont Troll', type: 'house', district: 'Fremont', locality: 'Fremont', city: 'Seattle' })).toBe('Seattle');
    expect(pickCityFromPhoton({ name: 'Fremont', type: 'suburb', suburb: 'Fremont', county: 'King County', state: 'Washington' })).toBe('King County');
  });

  it('never returns a district / suburb / locality as the city', () => {
    expect(pickCityFromPhoton({ name: 'Brooklyn', type: 'district', city: 'New York', state: 'New York' })).toBe('New York');
    expect(pickCityFromPhoton({ name: 'Fremont', type: 'locality', locality: 'Fremont', state: 'Washington' })).toBe('Washington');
    expect(pickCityFromPhoton({ name: 'Haidian', type: 'neighbourhood', neighbourhood: 'Haidian', city: 'Beijing' })).toBe('Beijing');
  });

  it('drops names cached before the fix (cache key is versioned)', () => {
    localStorage.setItem('eol-city-names-v1', JSON.stringify({ 'en:47.65,-122.35': 'Fremont' }));
    expect(getCachedCityName(47.65, -122.35, 'en')).toBe('');
  });

  it('resolves a Fremont point to Seattle end to end', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => okJson({ features: [{ properties: { name: 'Fremont', type: 'district', city: 'Seattle' } }] })));
    expect(await resolveCityName(47.6511, -122.3501, 'en')).toBe('Seattle');
    vi.unstubAllGlobals();
  });

  it('never sends a Photon lang the API rejects (zh used to be HTTP 400)', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (u: string) => {
      urls.push(String(u));
      return okJson({ features: [{ properties: { name: 'Seattle', type: 'city' } }] });
    }));
    for (const [i, lang] of ['zh', 'zh-CN', 'ja', 'en', 'en-US', 'de', 'fr'].entries()) {
      expect(await resolveCityName(47.61 + i, -122.33, lang)).toBe('Seattle');
    }
    const langs = urls.map((u) => new URL(u).searchParams.get('lang'));
    for (const l of langs) expect(['default', 'en', 'de', 'fr']).toContain(l);
    expect(langs).toEqual(['default', 'default', 'default', 'en', 'en', 'de', 'fr']);
    expect(photonLang('zh-Hans')).toBe('default');
  });
});
