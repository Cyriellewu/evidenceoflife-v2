import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const invoke = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } },
}));

import { photonLang, reversePlace, searchPlaces } from '@/lib/geoClient';

const here = { lat: 40.8, lng: -73.96 };
const feat = (props: Record<string, string>, c: [number, number] = [here.lng, here.lat]) => ({
  geometry: { coordinates: c },
  properties: props,
});
const ok = (features: unknown[]) => ({ ok: true, json: async () => ({ features }) });

beforeEach(() => {
  invoke.mockReset().mockResolvedValue({ data: null, error: new Error('no backend') });
  vi.stubGlobal('fetch', vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

describe('Photon language parameter', () => {
  it('only ever sends a language Photon accepts (zh would be HTTP 400)', () => {
    expect(photonLang('zh')).toBe('default');
    expect(photonLang('zh-CN')).toBe('default');
    expect(photonLang('en')).toBe('en');
    expect(photonLang(undefined)).toBe('en');
    expect(photonLang('de')).toBe('de');
  });

  it('reverse geocoding in Chinese asks Photon for lang=default', async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(ok([feat({ name: 'Blue Cafe', city: 'Hoboken' })]));
    await reversePlace({ ...here, lang: 'zh' });
    const url = String((fetch as ReturnType<typeof vi.fn>).mock.calls[0][0]);
    expect(url).toContain('lang=default');
    expect(url).not.toContain('lang=zh');
  });

  it('a Photon reply with no usable name falls through to the edge geocoder', async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(ok([feat({})]));
    invoke.mockResolvedValueOnce({ data: { name: '12 Main St', city: 'Hoboken' }, error: null });
    expect((await reversePlace(here)).name).toBe('12 Main St');
  });
});

describe('address search', () => {
  it('finds a house number + street even when the hit is a named building', async () => {
    (fetch as ReturnType<typeof vi.fn>).mockImplementation(async (url: string) => {
      if (String(url).includes('overpass')) throw new Error('offline');
      return ok([feat({ name: 'Harbor Tower', housenumber: '3333', street: 'Broadway', city: 'Springfield' })]);
    });
    const r = await searchPlaces({ q: '3333 Broadway', limit: 5, coords: here });
    expect(r.map(x => x.name)).toEqual(['Harbor Tower, Springfield']);
  });

  it('keeps plain address hits and does not send an unsupported lang for CJK queries', async () => {
    const f = fetch as ReturnType<typeof vi.fn>;
    f.mockImplementation(async (url: string) => {
      if (String(url).includes('overpass')) throw new Error('offline');
      return ok([feat({ housenumber: '12', street: 'Elm Street', city: 'Springfield' })]);
    });
    const r = await searchPlaces({ q: '12 Elm Street', limit: 5, coords: here });
    expect(r[0].name).toBe('12 Elm Street, Springfield');
    f.mockClear();
    await searchPlaces({ q: '百老汇 33号', limit: 5, coords: here });
    const photonUrls = f.mock.calls.map(c => String(c[0])).filter(u => u.includes('photon'));
    expect(photonUrls.length).toBeGreaterThan(0);
    for (const u of photonUrls) expect(u).toContain('lang=default');
  });
});
