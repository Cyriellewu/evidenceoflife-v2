import { fireEvent, render, screen } from '@testing-library/react';
import L from 'leaflet';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MapView } from '@/components/views/MapView';
import { CITY_FIT_MAX_ZOOM } from '@/lib/mapFit';
import type { CityWithPlaces } from '@/hooks/usePlaces';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: vi.fn().mockResolvedValue({ data: { boundaries: [] }, error: null }) } },
}));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (key: string) => key }) }));
vi.mock('@/hooks/useDateLocale', () => ({ useDateLocale: () => ({ formatDate: () => 'Oct 5' }) }));
vi.mock('@/components/views/LifeGlobe', () => ({ LifeGlobe: () => null }));
vi.mock('@/lib/mapBasemap', async (orig) => ({ ...(await orig<typeof import('@/lib/mapBasemap')>()), addBasemap: () => {} }));
vi.mock('@/lib/neighborhoods', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/neighborhoods')>()),
  loadNewYorkNeighborhoods: vi.fn().mockResolvedValue({ type: 'FeatureCollection', features: [] }),
}));

const spot = (id: string, name: string, category: string, lat: number, lng: number) => ({
  id, city_id: 'nyc', cityName: 'New York', name, category, lat, lng,
  visits: [{ id: `${id}-0`, place_id: id, moment_id: null, date: '2026-04-01', note: null, photos: [] as string[] }],
});

// Two food spots far apart (one in another borough) and one coffee spot.
const nyc: CityWithPlaces = {
  id: 'nyc', name: 'New York', country: 'US', lat: 40.73, lng: -73.99, totalVisits: 3,
  places: [
    spot('a', 'Noodle Bar', 'restaurant', 40.7306, -73.9966),
    spot('b', 'Pizza Corner', 'restaurant', 40.6782, -73.9442),
    spot('c', 'Corner Coffee', 'coffee', 40.7484, -73.9857),
  ],
};

describe('city map framing', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('fits every place with a max zoom, and re-fits when the category chip changes', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
    // jsdom has no layout: Leaflet reads clientWidth/clientHeight, and MapView
    // only creates the map once getBoundingClientRect() reports a size. Without
    // the rect, MapView's init waited out its whole retry ladder (50 ms + 6 × 120 ms)
    // first, which left vi.waitFor's 1 s budget ~150 ms of slack and failed
    // under full-suite load.
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(390);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(320);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
      { x: 0, y: 0, top: 0, left: 0, right: 390, bottom: 320, width: 390, height: 320, toJSON: () => ({}) } as DOMRect,
    );
    const fit = vi.spyOn(L.Map.prototype, 'fitBounds');

    render(<MapView moments={[]} placesData={{ cities: [nyc], loading: false }} />);
    fireEvent.click(await screen.findByRole('button', { name: /New York — 3 places/ }));
    await screen.findByTestId('places-heading-row');

    await vi.waitFor(() => expect(fit).toHaveBeenCalled());
    const [bounds, opts] = fit.mock.calls[0] as [L.LatLngBoundsExpression, L.FitBoundsOptions];
    const b = L.latLngBounds(bounds as L.LatLngTuple[]);
    for (const p of nyc.places) expect(b.contains([p.lat, p.lng])).toBe(true);
    expect(opts?.maxZoom).toBe(CITY_FIT_MAX_ZOOM);

    // Switch to Coffee: refits on just the coffee place (single place is centred, not fitted).
    const setView = vi.spyOn(L.Map.prototype, 'setView');
    fireEvent.click(screen.getByRole('button', { name: /map\.coffee/ }));
    await vi.waitFor(() => expect(setView).toHaveBeenCalled());
    const [center, zoom] = setView.mock.calls[0] as [L.LatLngExpression, number];
    expect(L.latLng(center).lat).toBeCloseTo(40.7484, 3);
    expect(zoom).toBeLessThanOrEqual(CITY_FIT_MAX_ZOOM);

    // Back to Food: refits to bounds that cover both food places.
    fit.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /map\.food/ }));
    await vi.waitFor(() => expect(fit).toHaveBeenCalled());
    const fb = L.latLngBounds(fit.mock.calls[0][0] as L.LatLngTuple[]);
    expect(fb.contains([40.7306, -73.9966])).toBe(true);
    expect(fb.contains([40.6782, -73.9442])).toBe(true);
    expect(fb.contains([40.7484, -73.9857])).toBe(false);
  });
});
