/**
 * Owner, midtown Manhattan, phone in Chinese: "fao" (FAO Schwarz, 30
 * Rockefeller Plaza) listed FAO in Supersano (Italy), Faro Airport and Al-Faw;
 * "rockerfeler", "rockerfe" and "洛克菲勒" never found Rockefeller Center; a
 * category word ("cafe", "咖啡") found nothing. All network replies here are
 * synthetic, shaped like Photon /api replies.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const invoke = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } },
}));

import { placeMatchScore, searchPlaces } from '@/lib/geoClient';

/** Midtown, a few blocks from Rockefeller Center. */
const midtown = { lat: 40.7570, lng: -73.9790 };

const feature = (name: string, lng: number, lat: number, extra: Record<string, string> = {}) => ({
  geometry: { coordinates: [lng, lat] },
  properties: { name, ...extra },
});
const faoItaly = feature('"FAO"', 18.35, 40.02, { city: 'Supersano', country: 'Italia', osm_key: 'amenity' });
const faroAirport = feature('Faro Airport', -7.97, 37.02, { city: 'Faro', osm_key: 'aeroway' });
const faoSchwarz = feature('FAO Schwarz', -73.9787, 40.7593, { osm_key: 'shop', osm_value: 'toys', city: 'New York', street: 'Rockefeller Plaza', housenumber: '30' });
const rockCenter = feature('Rockefeller Center', -73.9787, 40.7587, { osm_key: 'tourism', osm_value: 'attraction', city: 'New York' });
const rockUniversity = feature('Rockefeller University', -73.9551, 40.7625, { osm_key: 'amenity', osm_value: 'university', city: 'New York' });
const broadwayDiner = feature('Broadway Diner', -73.9795, 40.7572, { osm_key: 'amenity', osm_value: 'restaurant', city: 'New York' });
const joeCoffee = feature('Joe Coffee', -73.9800, 40.7580, { osm_key: 'amenity', osm_value: 'cafe', city: 'New York' });

const json = (body: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => body });
const fail = (status = 503) => Promise.resolve({ ok: false, status, json: async () => ({}) });

function route(handler: (url: URL) => Promise<unknown> | undefined) {
  const f = vi.fn((url: string) => handler(new URL(url)) ?? fail(404));
  vi.stubGlobal('fetch', f);
  return f;
}
const photonUrls = (f: ReturnType<typeof route>) =>
  f.mock.calls.map(c => new URL(String(c[0]))).filter(u => u.hostname.includes('photon'));

beforeEach(() => {
  invoke.mockReset().mockResolvedValue({ data: null, error: new Error('no backend') });
});
afterEach(() => vi.unstubAllGlobals());

describe('location bias', () => {
  it('sends lat/lon and a bias scale to Photon', async () => {
    const f = route(u => (u.hostname.includes('photon') ? json({ features: [faoSchwarz] }) : fail()));
    await searchPlaces({ q: 'fao', limit: 10, coords: midtown });
    const urls = photonUrls(f);
    expect(urls.length).toBeGreaterThan(0);
    for (const u of urls) {
      expect(u.searchParams.get('lat')).toBe(String(midtown.lat));
      expect(u.searchParams.get('lon')).toBe(String(midtown.lng));
      expect(u.searchParams.get('location_bias_scale')).toBeTruthy();
    }
  });

  it('"fao" near midtown: FAO Schwarz first, places thousands of km away dropped', async () => {
    route(u => (u.hostname.includes('photon') ? json({ features: [faoItaly, faroAirport, faoSchwarz] }) : fail()));
    const out = await searchPlaces({ q: 'fao', limit: 10, coords: midtown });
    expect(out[0].name).toBe('FAO Schwarz, New York');
    expect(out.map(r => r.name).join('|')).not.toMatch(/Supersano|Faro/);
  });

  it('far places stay when nothing nearby matches (the person may be planning a trip)', async () => {
    route(u => (u.hostname.includes('photon') ? json({ features: [faoItaly] }) : fail()));
    const out = await searchPlaces({ q: 'fao', limit: 10, coords: midtown });
    expect(out.map(r => r.name)).toEqual(['"FAO", Supersano']);
  });
});

describe('prefixes, typos and Chinese', () => {
  it('"Ro" ranks a place whose word starts with it above one that merely contains it', async () => {
    route(u => (u.hostname.includes('photon') ? json({ features: [broadwayDiner, rockCenter] }) : fail()));
    const out = await searchPlaces({ q: 'Ro', limit: 10, coords: midtown });
    expect(out[0].name).toBe('Rockefeller Center, New York');
  });

  it('"rockerfeler" finds Rockefeller Center with one extra prefix request', async () => {
    const f = route((u) => {
      if (!u.hostname.includes('photon')) return fail();
      return json({ features: u.searchParams.get('q') === 'rocke' ? [rockCenter, rockUniversity, broadwayDiner] : [] });
    });
    const out = await searchPlaces({ q: 'rockerfeler', limit: 10, coords: midtown });
    expect(out.map(r => r.name)).toEqual(['Rockefeller Center, New York', 'Rockefeller University, New York']);
    const retries = photonUrls(f).filter(u => u.searchParams.get('q') === 'rocke');
    expect(retries).toHaveLength(1);
  });

  it('"rockerfe" (cut short and misspelt) still finds it', async () => {
    route((u) => {
      if (!u.hostname.includes('photon')) return fail();
      return json({ features: u.searchParams.get('q') === 'rocke' ? [rockCenter] : [] });
    });
    const out = await searchPlaces({ q: 'rockerfe', limit: 10, coords: midtown });
    expect(out[0]?.name).toBe('Rockefeller Center, New York');
  });

  it('"洛克菲勒": a Photon hit under its English name is kept (Photon matched another-language name)', async () => {
    const f = route(u => (u.hostname.includes('photon') ? json({ features: [rockCenter] }) : fail()));
    const out = await searchPlaces({ q: '洛克菲勒', limit: 10, coords: midtown });
    expect(out[0]?.name).toBe('Rockefeller Center, New York');
    for (const u of photonUrls(f)) expect(u.searchParams.get('lang')).toBe('default');
  });

  it('fuzzy matching is not a free pass', () => {
    expect(placeMatchScore({ name: 'Rockefeller Center' }, 'rockerfeler')).toBeGreaterThan(0);
    expect(placeMatchScore({ name: 'Rockefeller Center' }, 'rockerfe')).toBeGreaterThan(0);
    expect(placeMatchScore({ name: 'Corner Cafe' }, 'Columbia university')).toBe(0);
    expect(placeMatchScore({ name: 'Lake Tahoe Vacation Resort' }, 'ha noi pho')).toBe(0);
    expect(placeMatchScore({ name: 'Broadway Diner' }, 'rockerfeler')).toBe(0);
  });
});

describe('category words', () => {
  it.each(['cafe', '咖啡'])('"%s" asks Photon for cafes near the person and keeps ones not named "cafe"', async (q) => {
    const f = route((u) => {
      if (!u.hostname.includes('photon')) return fail();
      return json({ features: u.searchParams.get('osm_tag') === 'amenity:cafe' ? [joeCoffee] : [] });
    });
    const out = await searchPlaces({ q, limit: 10, coords: midtown });
    expect(out.map(r => r.name)).toContain('Joe Coffee, New York');
    const tagged = photonUrls(f).filter(u => u.searchParams.get('osm_tag') === 'amenity:cafe');
    expect(tagged).toHaveLength(1);
    expect(tagged[0].searchParams.get('bbox')).toBeTruthy();
  });
});
