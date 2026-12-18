/**
 * "How can a place be called Current location?" Reverse geocoding must never
 * invent a name, auto-fill must not attach a placeholder, and old saved
 * placeholder names display as unnamed.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const invoke = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } },
}));

import { reversePlace } from '@/lib/geoClient';
import { displayPlaceName, isPlaceholderPlaceName, sanitizePlaceName } from '@/lib/geoPlaceName';
import { autoFillCapturePlace } from '@/lib/capturePlace';
import { formatCoordinates } from '@/lib/placeGeo';
import { buildPlaceOptions } from '@/components/PlaceChipPicker';

const here = { lat: 40.74, lng: -74.0 };

function photon(props: Record<string, string>) {
  return { ok: true, json: async () => ({ features: [{ geometry: { coordinates: [here.lng, here.lat] }, properties: props }] }) };
}

beforeEach(() => {
  invoke.mockReset();
  vi.stubGlobal('fetch', vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

describe('reversePlace never invents a placeholder', () => {
  it('uses the POI / street label when there is one', async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(photon({ name: 'Blue Cafe', city: 'Hoboken' }));
    const r = await reversePlace({ ...here, lang: 'en' });
    expect(r.name).toBe('Blue Cafe, Hoboken');
    expect(r.city).toBe('Hoboken');
  });

  it('falls back to the neighbourhood, then the city, with no POI or street', async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(photon({ suburb: 'Chelsea', city: 'New York' }));
    expect((await reversePlace(here)).name).toBe('Chelsea');
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(photon({ city: 'Hoboken' }));
    const r = await reversePlace(here);
    expect(r.name).toBe('Hoboken');
    expect(r.city).toBe('Hoboken');
  });

  it('returns an empty name when the response has nothing usable (en and zh)', async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(photon({}));
    invoke.mockResolvedValue({ data: { name: '' }, error: null });
    expect((await reversePlace({ ...here, lang: 'en' })).name).toBe('');
    expect((await reversePlace({ ...here, lang: 'zh' })).name).toBe('');
  });

  it('edge fallback: city when no name, empty when neither', async () => {
    (fetch as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('down'));
    invoke.mockResolvedValueOnce({ data: { name: '', city: 'Hoboken' }, error: null });
    expect((await reversePlace(here)).name).toBe('Hoboken');
    invoke.mockResolvedValueOnce({ data: { name: 'Current location' }, error: null });
    expect((await reversePlace({ ...here, lang: 'zh' })).name).toBe('');
  });
});

describe('isPlaceholderPlaceName / displayPlaceName', () => {
  it('matches the exact placeholder strings only', () => {
    for (const n of ['Current location', 'current location ', '当前位置', 'Unknown place', '未知地点']) {
      expect(isPlaceholderPlaceName(n)).toBe(true);
    }
    for (const n of ['', null, undefined, 'Blue Cafe', 'Current location Cafe', '当前位置咖啡']) {
      expect(isPlaceholderPlaceName(n)).toBe(false);
    }
  });

  it('sanitizePlaceName defaults to empty and drops placeholders', () => {
    expect(sanitizePlaceName('')).toBe('');
    expect(sanitizePlaceName('Current location')).toBe('');
    expect(sanitizePlaceName('40.1, -74.2')).toBe('');
    expect(sanitizePlaceName('Blue Cafe')).toBe('Blue Cafe');
  });

  it('shows real names as-is, the city for placeholders, else a muted unnamed label', () => {
    expect(displayPlaceName('Blue Cafe', 'en')).toEqual({ text: 'Blue Cafe', unnamed: false });
    expect(displayPlaceName('Current location', 'en', 'Hoboken')).toEqual({ text: 'Hoboken', unnamed: false });
    expect(displayPlaceName('当前位置', 'zh')).toEqual({ text: '未命名地点', unnamed: true });
    expect(displayPlaceName('Current location', 'en')).toEqual({ text: 'Unnamed place', unnamed: true });
    expect(displayPlaceName('', 'en', 'Current location')).toEqual({ text: 'Unnamed place', unnamed: true });
  });

  it('place picker options skip legacy placeholder places', () => {
    const loc = (name: string) => ({ name, lat: 1, lng: 2, category: 'other' as const });
    const out = buildPlaceOptions([], [
      { location: loc('Current location'), createdAt: '2026-01-02' },
      { location: loc('Blue Cafe'), createdAt: '2026-01-01' },
    ]);
    expect(out.map(p => p.name)).toEqual(['Blue Cafe']);
  });
});

describe('auto-fill always attaches a meaningful name', () => {
  const coordsName = formatCoordinates(here.lat, here.lng);

  it('falls back to the city, then coordinates, never a placeholder or nothing', () => {
    expect(autoFillCapturePlace(here, [], { name: '', city: 'Hoboken', ...here })?.name).toBe('Hoboken');
    expect(autoFillCapturePlace(here, [], { name: '', ...here })?.name).toBe(coordsName);
    expect(autoFillCapturePlace(here, [], { name: 'Current location', ...here })?.name).toBe(coordsName);
    expect(autoFillCapturePlace(here, [], { name: '当前位置', ...here })?.name).toBe(coordsName);
    expect(autoFillCapturePlace(here, [], null)?.name).toBe(coordsName);
  });

  it('ignores known places named with a placeholder', () => {
    const known = [{ name: 'Current location', ...here, visits: 9 }];
    expect(autoFillCapturePlace(here, known, { name: '', ...here })?.name).toBe(coordsName);
  });

  it('still snaps to a real saved place within range', () => {
    const known = [{ name: 'Blue Cafe', lat: 40.7401, lng: -74.0, category: 'coffee' }];
    expect(autoFillCapturePlace(here, known, { name: 'Current location', ...here })?.name).toBe('Blue Cafe');
  });

  it('uses a real reverse name', () => {
    expect(autoFillCapturePlace(here, [], { name: 'Hoboken', ...here })?.name).toBe('Hoboken');
  });

  it('is null only for an unusable position', () => {
    expect(autoFillCapturePlace({ lat: NaN, lng: 0 }, [], null)).toBeNull();
  });
});
