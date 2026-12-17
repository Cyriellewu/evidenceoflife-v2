/**
 * Owner, signed in, in Morningside Heights: typing "Columbia university" in
 * Choose a place showed no results at all. Production logs at that moment:
 * every Photon call from the phone failing (each reverse lookup fell through
 * to the edge proxy) and the edge 'geo' search answering HTTP 500. Search must
 * still find well-known places when Photon is down: the Overpass by-name
 * lookup must not hang on one slow mirror, and Nominatim is asked directly.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const invoke = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } },
}));

import { mapNominatimHits, searchPlaces } from '@/lib/geoClient';

/** 10025, about 1 km from the campus. */
const here = { lat: 40.7987, lng: -73.9665 };

// Trimmed from real Photon /api replies.
const photonColumbia = {
  features: [
    {
      geometry: { coordinates: [-73.9618, 40.8075] },
      properties: {
        osm_type: 'W', osm_id: 1, osm_key: 'amenity', osm_value: 'university', type: 'house',
        name: 'Columbia University', housenumber: '116', street: 'West 116th Street',
        district: 'Manhattan', city: 'New York', state: 'New York', country: 'United States', postcode: '10027',
      },
    },
  ],
};
const photonCentralPark = {
  features: [
    {
      geometry: { coordinates: [-73.9654, 40.7826] },
      properties: { osm_key: 'leisure', osm_value: 'park', type: 'other', name: 'Central Park', district: 'Manhattan', city: 'New York' },
    },
  ],
};
// Trimmed from a real Overpass reply (out center tags).
const overpassColumbia = {
  elements: [
    { type: 'way', id: 2, center: { lat: 40.8075, lon: -73.9619 }, tags: { name: 'Columbia University', amenity: 'university', 'addr:city': 'New York' } },
    { type: 'node', id: 3, lat: 40.806, lon: -73.963, tags: { name: 'Columbia University Bookstore', shop: 'books' } },
    { type: 'node', id: 4, lat: 40.80, lon: -73.96, tags: { name: 'Corner Cafe', amenity: 'cafe' } },
  ],
};
// Trimmed from a real Nominatim /search?format=jsonv2&addressdetails=1 reply.
const nominatimColumbia: Parameters<typeof mapNominatimHits>[0] = [
  {
    lat: '40.8075355', lon: '-73.9625727', category: 'amenity', type: 'university', name: 'Columbia University',
    display_name: 'Columbia University, West 116th Street, Morningside Heights, Manhattan, New York, 10027, United States',
    address: { amenity: 'Columbia University', road: 'West 116th Street', neighbourhood: 'Morningside Heights', city: 'New York', postcode: '10027' },
  },
];
nominatimColumbia.unshift({
  lat: '40.8065', lon: '-73.9630', category: 'shop', type: 'books', name: 'Columbia University Bookstore',
  display_name: 'Columbia University Bookstore, 2922, Broadway, New York', address: { house_number: '2922', road: 'Broadway', city: 'New York' },
});
const nominatimBroadway = [
  {
    lat: '40.8187', lon: '-73.9585', category: 'building', type: 'apartments', name: '',
    display_name: '3333, Broadway, Manhattanville, Manhattan, New York, 10031, United States',
    address: { house_number: '3333', road: 'Broadway', suburb: 'Manhattan', city: 'New York', postcode: '10031' },
  },
];

const json = (body: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => body });
const fail = (status = 503) => Promise.resolve({ ok: false, status, json: async () => ({}) });
const hang = (init?: RequestInit) =>
  new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))));

type Route = (url: string, init?: RequestInit) => Promise<unknown> | undefined;
function route(handler: Route) {
  const f = vi.fn((url: string, init?: RequestInit) => handler(url, init) ?? fail(404));
  vi.stubGlobal('fetch', f);
  return f;
}

beforeEach(() => {
  // The edge 'geo' search as seen in production: HTTP 500.
  invoke.mockReset().mockResolvedValue({ data: null, error: new Error('Edge Function returned a non-2xx status code') });
});
afterEach(() => vi.unstubAllGlobals());

describe('well-known places are found', () => {
  it('Photon up: "Columbia university" and "Central Park" come back first', async () => {
    route((url) => {
      if (url.includes('photon')) return json(url.includes('Central') ? photonCentralPark : photonColumbia);
      if (url.includes('overpass')) return fail();
      return undefined;
    });
    expect((await searchPlaces({ q: 'Columbia university', limit: 10, coords: here }))[0].name).toBe('Columbia University, New York');
    expect((await searchPlaces({ q: 'Central Park', limit: 10, coords: here }))[0].name).toBe('Central Park, New York');
  });

  it('Photon down and the first Overpass mirror hanging: the next mirror still answers in time', async () => {
    const f = route((url, init) => {
      if (url.includes('photon')) return fail(429);
      if (url.includes('kumi')) return hang(init);
      if (url.includes('overpass')) return json(overpassColumbia);
      if (url.includes('nominatim')) return fail(403);
      return undefined;
    });
    const out = await searchPlaces({ q: 'Columbia university', limit: 10, coords: here });
    expect(out.map(r => r.name)).toContain('Columbia University, New York');
    expect(out.map(r => r.name)).not.toContain('Corner Cafe');
    expect(f.mock.calls.some(c => String(c[0]).includes('lz4.overpass-api.de'))).toBe(true);
  }, 20_000);

  it('Photon, Overpass and the edge proxy all failing: Nominatim is asked directly', async () => {
    const f = route((url) => {
      if (url.includes('photon') || url.includes('overpass')) return Promise.reject(new TypeError('Load failed'));
      if (url.includes('nominatim.openstreetmap.org/search')) return json(nominatimColumbia);
      return undefined;
    });
    const out = await searchPlaces({ q: 'Columbia university', limit: 10, coords: here });
    expect(out[0].name).toBe('Columbia University, New York');
    expect(out[0].distance_m).toBeLessThan(2_000);
    expect(out[1].name).toBe('Columbia University Bookstore, New York');
    const url = String(f.mock.calls.find(c => String(c[0]).includes('nominatim'))?.[0]);
    expect(url).toContain('format=jsonv2');
    expect(url).toContain('viewbox=');
  }, 20_000);

  it('without a location fix too', async () => {
    route((url) => {
      if (url.includes('photon')) return fail(503);
      if (url.includes('nominatim')) return json(nominatimColumbia);
      return undefined;
    });
    const out = await searchPlaces({ q: 'Columbia University', limit: 10, coords: null });
    expect(out[0].name).toBe('Columbia University, New York');
  }, 20_000);

  it('an address ("3333 Broadway") resolves through Nominatim', async () => {
    route((url) => {
      if (url.includes('photon') || url.includes('overpass')) return fail(503);
      if (url.includes('nominatim')) return json(nominatimBroadway);
      return undefined;
    });
    const out = await searchPlaces({ q: '3333 Broadway', limit: 10, coords: here });
    expect(out[0].name).toBe('3333 Broadway, New York');
  }, 20_000);
});

describe('mapNominatimHits', () => {
  it('names a place, keeps its street as alias, maps the category', () => {
    const p = mapNominatimHits(nominatimColumbia, here).find(x => x.name.startsWith('Columbia University,'))!;
    expect(p).toMatchObject({ name: 'Columbia University, New York', city: 'New York', category: 'other' });
    expect(p.alias).toContain('West 116th Street');
    expect(mapNominatimHits([{ lat: 'x', lon: '1', name: 'Bad' }], null)).toEqual([]);
  });
});
