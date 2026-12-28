/**
 * Owner, Manhattan, phone in Chinese: typing "fish eddy" for a moment whose
 * photos were taken by Fishs Eddy (889 Broadway) found nothing, and every
 * moment of the photo batch was named just "New York". All replies here are
 * synthetic, shaped like Photon / Overpass / Nominatim replies; no network.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const invoke = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } },
}));

import { buildPhotoPoiQuery, namePhotoPlace, photonReversePrecision, searchPlaces } from '@/lib/geoClient';
import { autoFillCapturePlace } from '@/lib/capturePlace';

/** Where the photos were taken (synthetic point near E 19th St & Broadway). */
const photoSpot = { lat: 40.7388, lng: -73.9899 };

const json = (body: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => body });
const fail = (status = 503) => Promise.resolve({ ok: false, status, json: async () => ({}) });
function route(handler: (url: URL, body: string) => Promise<unknown> | undefined) {
  const f = vi.fn((url: string, init?: RequestInit) => handler(new URL(url), String(init?.body ?? '')) ?? fail(404));
  vi.stubGlobal('fetch', f);
  return f;
}
const isOverpass = (u: URL) => u.hostname.includes('overpass');

/** Photon reverse at the spot: only the city — what produced "New York". */
const photonCityOnly = {
  features: [{ geometry: { coordinates: [-73.99, 40.74] }, properties: { name: 'New York', osm_key: 'place', osm_value: 'city', city: 'New York', type: 'city' } }],
};
const fishsEddyEl = {
  type: 'node', lat: 40.73905, lon: -73.98985,
  tags: { name: 'Fishs Eddy', shop: 'houseware', 'addr:housenumber': '889', 'addr:street': 'Broadway' },
};

beforeEach(() => {
  invoke.mockReset().mockResolvedValue({ data: null, error: new Error('no backend') });
});
afterEach(() => vi.unstubAllGlobals());

describe('naming a place from photo GPS', () => {
  it('the nearest named venue within ~40 m wins over the city', async () => {
    route((u) => {
      if (isOverpass(u)) return json({ elements: [fishsEddyEl] });
      if (u.hostname.includes('photon')) return json(photonCityOnly);
      return undefined;
    });
    const place = await namePhotoPlace({ ...photoSpot, lang: 'zh' });
    expect(place?.name).toBe('Fishs Eddy, New York');
    expect(place?.precision).toBe('poi');
  });

  it('a venue further than ~40 m is not used; the street address is', async () => {
    const far = { ...fishsEddyEl, lat: 40.7395, lon: -73.9899 }; // ~80 m north
    route((u) => {
      if (isOverpass(u)) return json({ elements: [far] });
      if (u.hostname.includes('photon')) return json(photonCityOnly);
      if (u.hostname.includes('nominatim')) {
        return json({ lat: '40.7388', lon: '-73.9899', category: 'building', type: 'yes', address: { house_number: '889', road: 'Broadway', city: 'New York' } });
      }
      return undefined;
    });
    const place = await namePhotoPlace({ ...photoSpot, lang: 'zh' });
    expect(place?.name).toBe('889 Broadway, New York');
    expect(place?.precision).toBe('street');
  });

  it('a Photon street address is used directly, without asking Nominatim', async () => {
    const f = route((u) => {
      if (isOverpass(u)) return json({ elements: [] });
      if (u.hostname.includes('photon')) {
        return json({ features: [{ geometry: { coordinates: [-73.9899, 40.7388] }, properties: { housenumber: '889', street: 'Broadway', city: 'New York', osm_key: 'building' } }] });
      }
      return undefined;
    });
    const place = await namePhotoPlace({ ...photoSpot, lang: 'en' });
    expect(place?.name).toBe('889 Broadway, New York');
    expect(f.mock.calls.some(c => String(c[0]).includes('nominatim'))).toBe(false);
  });

  it('only falls back to the city when nothing more precise is known', async () => {
    route((u) => {
      if (isOverpass(u)) return fail();
      if (u.hostname.includes('photon')) return json(photonCityOnly);
      if (u.hostname.includes('nominatim')) return fail();
      return undefined;
    });
    const place = await namePhotoPlace({ ...photoSpot, lang: 'en' });
    expect(place?.name).toBe('New York');
  });

  it('the venue query skips street furniture (bike docks, ATMs)', () => {
    const q = buildPhotoPoiQuery(photoSpot);
    expect(q).toContain('around:40,');
    expect(q).toMatch(/"amenity"!~"[^"]*bicycle_rental/);
  });

  it('Photon precision: a city is an area, a shop is a venue, a house is a street', () => {
    expect(photonReversePrecision({ name: 'New York', osm_key: 'place' })).toBe('area');
    expect(photonReversePrecision({ name: 'Fishs Eddy', osm_key: 'shop' })).toBe('poi');
    expect(photonReversePrecision({ street: 'Broadway', housenumber: '889', osm_key: 'building' })).toBe('street');
  });

  it('a saved place named just the city does not swallow the venue name', () => {
    const known = [{ name: 'New York', lat: photoSpot.lat + 0.0001, lng: photoSpot.lng, category: 'other', visits: 9 }];
    const chosen = autoFillCapturePlace(photoSpot, known, { name: 'Fishs Eddy, New York', city: 'New York', lat: 40.73905, lng: -73.98985, category: 'grocery' });
    expect(chosen?.name).toBe('Fishs Eddy, New York');
  });
});

describe('search around the moment\'s place', () => {
  it('"fish eddy" around the photo place finds Fishs Eddy through OSM by name', async () => {
    route((u) => {
      if (isOverpass(u)) return json({ elements: [fishsEddyEl] });
      if (u.hostname.includes('photon')) return json({ features: [] });
      return undefined;
    });
    const out = await searchPlaces({ q: 'fish eddy', limit: 10, coords: photoSpot });
    expect(out[0]?.name).toBe('Fishs Eddy');
    expect(out[0]?.alias).toBe('889 Broadway');
  });

  it('nothing near the anchor: a relaxed retry asks Nominatim around it', async () => {
    const f = route((u) => {
      if (isOverpass(u)) return json({ elements: [] });
      if (u.hostname.includes('photon')) {
        // Only a far-away namesake.
        return json({ features: [{ geometry: { coordinates: [-0.12, 51.5] }, properties: { name: 'Fish Eddy Lane', city: 'London', osm_key: 'highway' } }] });
      }
      if (u.hostname.includes('nominatim')) {
        return json([{ lat: '40.73905', lon: '-73.98985', name: 'Fishs Eddy', category: 'shop', type: 'houseware', address: { house_number: '889', road: 'Broadway', city: 'New York' } }]);
      }
      return undefined;
    });
    const out = await searchPlaces({ q: 'fish eddy', limit: 10, coords: photoSpot });
    expect(out[0]?.name).toBe('Fishs Eddy, New York');
    const nomi = f.mock.calls.map(c => new URL(String(c[0]))).find(u => u.hostname.includes('nominatim'));
    expect(nomi?.searchParams.get('viewbox')).toBeTruthy();
  });
});
