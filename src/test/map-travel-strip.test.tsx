import { fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { MapView } from '@/components/views/MapView';
import type { CityWithPlaces } from '@/hooks/usePlaces';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: vi.fn().mockResolvedValue({ data: { boundaries: [] }, error: null }) } },
}));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (key: string) => key }) }));
vi.mock('@/hooks/useDateLocale', () => ({ useDateLocale: () => ({ formatDate: () => 'Oct 5' }) }));
vi.mock('@/components/views/LifeGlobe', () => ({ LifeGlobe: () => <div data-testid="globe" /> }));

const city = (id: string, name: string, lat: number, lng: number): CityWithPlaces => ({
  id, name, country: 'Nowhere', lat, lng, totalVisits: 2,
  places: [{ id: `${id}-p`, city_id: id, cityName: name, name: `${name} Cafe`, category: 'other', lat, lng,
    visits: [{ id: `${id}-v`, place_id: `${id}-p`, moment_id: null, date: '2026-04-01', note: null, photos: [] }] }],
});
const cities = [city('a', 'Alpha', 10, 20), city('b', 'Beta', 30, 40)];

describe('Map travel stamp strip', () => {
  it('sits between the globe and "Visited cities" and opens Postmarks / focuses a city', async () => {
    const onOpenPostmarks = vi.fn();
    const onFocusLocation = vi.fn();
    render(<MapView moments={[]} placesData={{ cities, loading: false }} onOpenPostmarks={onOpenPostmarks} onFocusLocation={onFocusLocation} />);
    const strip = await screen.findByTestId('travel-strip');
    const globe = screen.getByTestId('globe');
    const heading = screen.getByText('Visited cities');
    expect(globe.compareDocumentPosition(strip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(strip.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.click(screen.getByTestId('travel-strip-all'));
    expect(onOpenPostmarks).toHaveBeenCalledTimes(1);

    // First tap turns the stamp over; the second (on its back) focuses the city.
    fireEvent.click(screen.getAllByTestId('travel-strip-item')[0]);
    expect(onFocusLocation).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByTestId('travel-strip-item')[0]);
    expect(onFocusLocation).toHaveBeenCalledTimes(1);
    expect(onFocusLocation.mock.calls[0][0]).toMatchObject({ lat: expect.any(Number), lng: expect.any(Number) });
  });

  it('Index opens the sheet on the Travel tab from the Map; the nav no longer opens Postmarks', () => {
    const index = readFileSync('src/pages/Index.tsx', 'utf8');
    expect(index).toMatch(/onOpenPostmarks=\{\(\) => openPostmarks\('travel'\)\}/);
    expect(index).toMatch(/initialTab=\{postmarksTab\}/);
    expect(index).toMatch(/key=\{postmarksTab\}/);
    // keepsakes are opened from Profile's Collection only, never from the nav or the Map
    expect(index.match(/openPostmarks\('keepsakes'\)/g)).toHaveLength(1);
    expect(index).toMatch(/onFocusLocation=\{handleFocusLocationOnMap\}/);
  });
});
