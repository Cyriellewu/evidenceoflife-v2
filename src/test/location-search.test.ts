import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import {
  readCachedGeoCoords,
  writeCachedGeoCoords,
  sortPlacesByDistance,
} from '@/lib/geoCoords';
import {
  formatDistanceLabel,
  haversineMeters,
  isCoordLikeName,
  sanitizePlaceName,
  splitPlaceLabel,
} from '@/lib/geoPlaceName';
import {
  buildNearbyOverpassQuery,
  mapOverpassElements,
  nearbyRecommendations,
  overpassCategory,
} from '@/lib/geoClient';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: vi.fn(async () => ({ data: null, error: new Error('no backend') })) } },
}));

describe('geoCoords cache', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    sessionStorage.clear();
  });

  it('returns null when empty', () => {
    expect(readCachedGeoCoords()).toBeNull();
  });

  it('round-trips coords used to bias search + speed up Use current', () => {
    writeCachedGeoCoords({ lat: 40.7128, lng: -74.006 });
    expect(readCachedGeoCoords()).toEqual({ lat: 40.7128, lng: -74.006 });
  });

  it('ignores corrupt payloads', () => {
    sessionStorage.setItem('eol-geo-coords', '{not-json');
    expect(readCachedGeoCoords()).toBeNull();
  });
});

describe('sortPlacesByDistance', () => {
  it('sorts closer places first for joint input+current search', () => {
    const origin = { lat: 40.71, lng: -74.0 };
    const results = [
      { name: 'Far', lat: 34.05, lng: -118.24 },
      { name: 'Near', lat: 40.72, lng: -74.01 },
      { name: 'Mid', lat: 41.5, lng: -73.5 },
    ];
    expect(sortPlacesByDistance(results, origin).map((r) => r.name)).toEqual([
      'Near',
      'Mid',
      'Far',
    ]);
  });
});

describe('geoPlaceName', () => {
  it('rejects raw lat,lng labels users do not want', () => {
    expect(isCoordLikeName('40.7128, -74.0060')).toBe(true);
    expect(isCoordLikeName('39.9042,116.4074')).toBe(true);
    expect(isCoordLikeName('Starbucks, Beijing')).toBe(false);
  });

  it('sanitizes coords / Nearby / placeholders into the given fallback (empty by default)', () => {
    expect(sanitizePlaceName('40.7128, -74.0060')).toBe('');
    expect(sanitizePlaceName('Nearby')).toBe('');
    expect(sanitizePlaceName('  ')).toBe('');
    expect(sanitizePlaceName('Nearby', 'Somewhere')).toBe('Somewhere');
    expect(sanitizePlaceName('Blue Bottle Coffee, Oakland')).toBe('Blue Bottle Coffee, Oakland');
  });

  it('ranks nearer places first via haversine for maps-style recommendations', () => {
    const origin = { lat: 39.9042, lng: 116.4074 };
    const near = { lat: 39.91, lng: 116.41 };
    const far = { lat: 31.23, lng: 121.47 };
    expect(haversineMeters(origin, near)).toBeLessThan(haversineMeters(origin, far));
    expect(haversineMeters(origin, near)).toBeLessThan(2_000);
  });

  it('formats short distance labels', () => {
    expect(formatDistanceLabel(320, 'en')).toBe('320 m');
    expect(formatDistanceLabel(320, 'zh')).toBe('320米');
    expect(formatDistanceLabel(2400, 'en')).toBe('2.4 km');
    expect(formatDistanceLabel(2400, 'zh')).toBe('2.4公里');
  });

  it('splits place, city for two-line list rows', () => {
    expect(splitPlaceLabel('Park Plaza Hotel, Beijing')).toEqual({
      title: 'Park Plaza Hotel',
      subtitle: 'Beijing',
    });
    expect(splitPlaceLabel('Starbucks')).toEqual({ title: 'Starbucks', subtitle: '' });
  });
});

describe('geolocation error classification', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'isSecureContext', {
      configurable: true,
      value: true,
    });
  });

  it('does not treat timeout as permission denial', async () => {
    const { classifyGeoError, geoErrorMessage, GeoPositionError } = await import('@/lib/geolocation');
    expect(classifyGeoError({ code: 1 })).toBe('permission');
    expect(classifyGeoError({ code: 2 })).toBe('unavailable');
    expect(classifyGeoError({ code: 3 })).toBe('timeout');
    expect(classifyGeoError(new GeoPositionError('timeout'))).toBe('timeout');
    expect(geoErrorMessage('timeout', 'zh')).toMatch(/超时/);
    expect(geoErrorMessage('permission', 'zh')).toMatch(/权限/);
    expect(geoErrorMessage('timeout', 'en')).not.toMatch(/permission/i);
  });

  it('retries one stale iOS permission error after an explicit user request', async () => {
    const getCurrentPosition = vi
      .fn()
      .mockImplementationOnce((_: PositionCallback, reject: PositionErrorCallback) => {
        reject({ code: 1 } as GeolocationPositionError);
      })
      .mockImplementationOnce((resolve: PositionCallback) => {
        resolve({ coords: { latitude: 40.7128, longitude: -74.006 } } as GeolocationPosition);
      });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });

    const { getGeoPosition } = await import('@/lib/geolocation');
    await expect(getGeoPosition({ force: true, allowCache: false })).resolves.toEqual({
      lat: 40.7128,
      lng: -74.006,
    });
    expect(getCurrentPosition).toHaveBeenCalledTimes(2);
    expect(getCurrentPosition.mock.calls[0][2]).toMatchObject({ maximumAge: 0 });
  });

  it('does not repeat a denied request that was started silently', async () => {
    const getCurrentPosition = vi.fn((_: PositionCallback, reject: PositionErrorCallback) => {
      reject({ code: 1 } as GeolocationPositionError);
    });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });

    const { getGeoPosition, GeoPositionError } = await import('@/lib/geolocation');
    await expect(getGeoPosition({ force: false, allowCache: false })).rejects.toBeInstanceOf(GeoPositionError);
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
  });
});

describe('overpass nearby POI mapping (free, no API key)', () => {
  it('maps amenity/leisure tags to app categories', () => {
    expect(overpassCategory({ amenity: 'cafe' })).toBe('coffee');
    expect(overpassCategory({ amenity: 'restaurant' })).toBe('restaurant');
    expect(overpassCategory({ leisure: 'park' })).toBe('park');
    expect(overpassCategory({ shop: 'supermarket' })).toBe('grocery');
    expect(overpassCategory({ tourism: 'museum' })).toBe('museum');
  });

  it('keeps named nodes/ways, drops unnamed, sorts by distance', () => {
    const origin = { lat: 40.71, lng: -74.0 };
    const results = mapOverpassElements(
      [
        {
          type: 'node',
          lat: 41.0,
          lon: -74.0,
          tags: { name: 'Far Cafe', amenity: 'cafe' },
        },
        {
          type: 'node',
          lat: 40.711,
          lon: -74.001,
          tags: { name: 'Near Cafe', amenity: 'cafe', 'addr:city': 'NYC' },
        },
        {
          type: 'way',
          center: { lat: 40.712, lon: -74.002 },
          tags: { name: 'City Park', leisure: 'park' },
        },
        {
          type: 'node',
          lat: 40.7115,
          lon: -74.0015,
          tags: { amenity: 'cafe' }, // no name — skip
        },
      ],
      origin,
      8,
    );
    expect(results.map((r) => r.name)).toEqual([
      'Near Cafe, NYC',
      'City Park',
      'Far Cafe',
    ]);
    expect(results[0].category).toBe('coffee');
    expect(results[1].category).toBe('park');
    expect(results[0].distance_m).toBeLessThan(results[2].distance_m!);
  });
});

describe('nearby overpass query + fallback', () => {
  const here = { lat: 40.71, lng: -74.0 };
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('builds one named-feature clause at 150 m, capped at 600 m', () => {
    const q = buildNearbyOverpassQuery(here);
    expect(q).toContain('nwr["name"][~"^(amenity|shop|tourism|leisure)$"~"."](around:150,40.71,-74)');
    expect(q).toContain('out center 80;');
    expect((q.match(/around:/g) ?? []).length).toBe(1);
    expect(buildNearbyOverpassQuery(here, 5_000)).toContain('around:600,');
  });

  it('maps bar/pub/bakery/ice_cream sensibly', () => {
    expect(overpassCategory({ amenity: 'pub' })).toBe('coffee');
    expect(overpassCategory({ amenity: 'bar' })).toBe('coffee');
    expect(overpassCategory({ shop: 'bakery' })).toBe('restaurant');
    expect(overpassCategory({ amenity: 'ice_cream' })).toBe('restaurant');
  });

  it('falls back to the next mirror on abort and widens to 600 m when thin', async () => {
    const calls: { url: string; data: string }[] = [];
    const el = (n: string, dlat: number) => ({
      type: 'node', lat: here.lat + dlat, lon: here.lng, tags: { name: n, amenity: 'cafe' },
    });
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      const data = String((init?.body as URLSearchParams | undefined)?.get('data') ?? '');
      calls.push({ url, data });
      if (url.includes('overpass') && !data) return Promise.reject(new Error('x'));
      if (url.includes('photon') || url.includes('komoot')) {
        return Promise.resolve({ ok: true, json: async () => ({ features: [] }) });
      }
      // first mirror hangs until aborted
      if (url.includes('kumi')) {
        return new Promise((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        });
      }
      const wide = data.includes('around:600');
      return Promise.resolve({
        ok: true,
        json: async () => ({
          elements: wide
            ? [el('A', 0.0001), el('B', 0.0002), el('C', 0.0003), el('D', 0.0004), el('E', 0.0005)]
            : [el('A', 0.0001)],
        }),
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.useFakeTimers();
    const p = nearbyRecommendations(here, 'en');
    await vi.advanceTimersByTimeAsync(2_600);
    await vi.advanceTimersByTimeAsync(2_600);
    const out = await p;
    const overpassData = calls.filter(c => c.data).map(c => c.data);
    expect(overpassData.some(d => d.includes('around:150'))).toBe(true);
    expect(overpassData.some(d => d.includes('around:600'))).toBe(true);
    expect(out.map(r => r.name)).toEqual(expect.arrayContaining(['A', 'B', 'C', 'D', 'E']));
    // sorted by distance
    const d = out.map(r => r.distance_m ?? 0);
    expect(d).toEqual([...d].sort((a, b) => a - b));
  });

  it('still returns nearby places when reverse geocoding fails', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
      if (init?.body) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            elements: [1, 2, 3, 4, 5].map(i => ({
              type: 'node', lat: 40.71 + i * 0.0001, lon: -74.0, tags: { name: `P${i}`, shop: 'bakery' },
            })),
          }),
        });
      }
      // photon reverse + search both fail
      return Promise.resolve({ ok: false, status: 500, json: async () => ({}) });
    }));
    const out = await nearbyRecommendations(here, 'en');
    expect(out.length).toBe(5);
    expect(out[0].name).toBe('P1');
  });

  it('fails only when everything fails', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: false, status: 500, json: async () => ({}) })));
    await expect(nearbyRecommendations(here, 'en')).rejects.toBeTruthy();
  });
});

describe('getGeoPosition never hangs', () => {
  afterEach(() => vi.useRealTimers());

  it('gives up as a timeout when the browser never answers ("正在定位…" spun forever)', async () => {
    vi.useFakeTimers();
    sessionStorage.clear();
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
    // No success, no error: what iOS can do while a permission prompt is stuck.
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: vi.fn() } });
    const { getGeoPosition, GEO_TOTAL_MS, classifyGeoError } = await import('@/lib/geolocation');
    const p = getGeoPosition({ force: true, allowCache: false });
    const caught = p.catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(GEO_TOTAL_MS + 10);
    expect(classifyGeoError(await caught)).toBe('timeout');
  });
});

describe('getGeoPosition accuracy', () => {
  type Cb = (p: GeolocationPosition) => void;
  const pos = (acc: number, lat = 40.7): GeolocationPosition =>
    ({ coords: { latitude: lat, longitude: -74, accuracy: acc } }) as GeolocationPosition;

  beforeEach(() => {
    sessionStorage.clear();
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
  });
  afterEach(() => vi.useRealTimers());

  it('forced path uses high accuracy, watches until <= 50 m, keeps best, clears watch', async () => {
    let watchCb: Cb = () => {};
    const getCurrentPosition = vi.fn((ok: Cb, _e?: unknown, _o?: PositionOptions) => ok(pos(400, 40.1)));
    const watchPosition = vi.fn((cb: Cb) => { watchCb = cb; return 7; });
    const clearWatch = vi.fn();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true, value: { getCurrentPosition, watchPosition, clearWatch },
    });
    const { getGeoPosition } = await import('@/lib/geolocation');
    const p = getGeoPosition({ force: true, allowCache: false });
    await vi.waitFor(() => expect(watchPosition).toHaveBeenCalled());
    watchCb(pos(120, 40.2));
    watchCb(pos(30, 40.3));
    const fix = await p;
    expect(fix).toEqual({ lat: 40.3, lng: -74, accuracy: 30 });
    expect(getCurrentPosition.mock.calls[0][2]).toMatchObject({ enableHighAccuracy: true });
    expect(clearWatch).toHaveBeenCalledWith(7);
  });

  it('stops watching after 8 s and keeps the best fix, not caching > 150 m', async () => {
    vi.useFakeTimers();
    let watchCb: Cb = () => {};
    const clearWatch = vi.fn();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: vi.fn((ok: Cb) => ok(pos(900))),
        watchPosition: vi.fn((cb: Cb) => { watchCb = cb; return 3; }),
        clearWatch,
      },
    });
    const { getGeoPosition } = await import('@/lib/geolocation');
    const p = getGeoPosition({ force: true, allowCache: false });
    await vi.advanceTimersByTimeAsync(10);
    watchCb(pos(300));
    await vi.advanceTimersByTimeAsync(8_000);
    await expect(p).resolves.toMatchObject({ accuracy: 300 });
    expect(clearWatch).toHaveBeenCalledWith(3);
    expect(readCachedGeoCoords()).toBeNull();
  });

  it('non-forced path stays low accuracy, never watches, and caches good fixes', async () => {
    const getCurrentPosition = vi.fn((ok: Cb, _e?: unknown, _o?: PositionOptions) => ok(pos(60)));
    const watchPosition = vi.fn();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true, value: { getCurrentPosition, watchPosition, clearWatch: vi.fn() },
    });
    const { getGeoPosition } = await import('@/lib/geolocation');
    await expect(getGeoPosition({ allowCache: false })).resolves.toMatchObject({ accuracy: 60 });
    expect(getCurrentPosition.mock.calls[0][2]).toMatchObject({ enableHighAccuracy: false });
    expect(watchPosition).not.toHaveBeenCalled();
    expect(readCachedGeoCoords()).toEqual({ lat: 40.7, lng: -74 });
  });
});
