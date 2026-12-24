import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PostmarkAlbumView } from '@/components/views/PostmarkAlbumView';
import { LanguageProvider } from '@/hooks/useLanguage';
import type { CityWithPlaces } from '@/hooks/usePlaces';
import type { Moment } from '@/types';
import { collectTravelStamps, travelSourcesFromCitiesAndMoments } from '@/lib/travelStamps';

// Owner (2026-12-24): "I've been to many cities, but the album shows each country
// with only one city." The Map's Visited cities list is built from the saved
// city rows AND every moment location; the album read only the saved rows, so a
// city that only lives in moments (an older moment, or a visit sync that never
// wrote a row) was on the Map but had no stamp. Synthetic data only.
const city = (id: string, name: string, country: string, date: string, lat: number, lng: number): CityWithPlaces =>
  ({ id, name, country, lat, lng, totalVisits: 1, places: [{ id: `${id}-p`, city_id: id, name: `${id} place`, category: 'other', lat, lng, cityName: name, visits: [{ id: `${id}-v`, place_id: `${id}-p`, moment_id: `${id}-m`, date, note: null, photos: [] }] }] }) as CityWithPlaces;
const moment = (id: string, date: string, name: string, lat: number, lng: number) =>
  ({ id, date, text: '', photos: [], createdAt: '', location: { name, lat, lng } }) as unknown as Moment;

const saved = [
  city('ny', 'New York', 'US', '2026-03-02', 40.7128, -74.006),
  city('bp', 'Budapest', 'HU', '2026-03-20', 47.4979, 19.0402),
  city('bj', '北京', 'CN', '2026-06-05', 39.9042, 116.4074),
];
const moments = [
  // Already a saved visit (same place as the New York row): must not become a second stamp.
  moment('ny-m', '2026-03-02', 'Butler Library, New York', 40.8069, -73.9638),
  // Only in moments: each is its own city.
  moment('m-bos', '2026-04-11', 'Fenway Park, Boston', 42.3467, -71.0972),
  moment('m-sf', '2026-05-01', 'Ferry Building, San Francisco', 37.7955, -122.3937),
  moment('m-sh', '2026-06-09', '外滩, 上海', 31.2400, 121.4900),
];

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('app-language', 'en');
});

describe('stamp album: every city you have been to', () => {
  it('stamps cities that only appear in moments, beside the saved ones, one per city', async () => {
    render(<LanguageProvider><PostmarkAlbumView moments={moments} onOpenDate={vi.fn()} cities={saved} initialTab="travel" lockTab /></LanguageProvider>);
    const labels = async () => (await screen.findAllByTestId('travel-city-item')).map((b) => b.getAttribute('aria-label'));
    await vi.waitFor(async () => expect(await labels()).toHaveLength(6), { timeout: 8000 });
    expect(await labels()).toEqual([
      'New York, Mar 2026', 'Budapest, Mar 2026', 'Boston, Apr 2026', 'San Francisco, May 2026', '北京, Jun 2026', '上海, Jun 2026',
    ]);
  }, 10000);

  it('a moment already saved as a visit adds no stamp and no extra visit', () => {
    const out = collectTravelStamps(travelSourcesFromCitiesAndMoments(saved, moments));
    const ny = out.cities.find((c) => c.city === 'New York');
    expect(ny?.visitCount).toBe(1);
    expect(out.cities.map((c) => c.city).sort()).toEqual(['Boston', 'Budapest', 'New York', 'San Francisco', '上海', '北京'].sort());
    expect(out.countries.find((c) => c.code === 'US')?.cityCount).toBe(3);
  });

  // The owner's real shape (counts and names only, synthetic points and dates): nine
  // saved rows, every country NULL — "New York" x3, "Budapest", "Beijing", "海淀区",
  // "Unknown" x3 — while the other cities they went to live only in moments.
  it('the owner-shaped rows: New York once, 海淀区 rolled into Beijing, no "Unknown", moment cities added', () => {
    const row = (id: string, name: string, date: string, lat: number, lng: number) => ({ ...city(id, name, 'x', date, lat, lng), country: null });
    const rows = [
      row('ny1', 'New York', '2026-03-02', 40.7128, -74.006),
      row('ny2', 'New York', '2026-03-03', 40.7306, -73.9866),
      row('ny3', 'New York', '2026-04-08', 40.8069, -73.9638),
      row('bp', 'Budapest', '2026-03-20', 47.4979, 19.0402),
      row('bj', 'Beijing', '2026-06-05', 39.9042, 116.4074),
      row('hd', '海淀区', '2026-06-06', 39.9593, 116.2981),
      row('u1', 'Unknown', '2026-03-04', 40.7484, -73.9857), // near New York: joins it
      row('u2', 'Unknown', '2026-06-07', 39.99, 116.31), // near Beijing: joins it
      { ...row('u3', 'Unknown', '2026-05-01', 0, 0), places: [] }, // no point at all: no stamp
    ];
    const out = collectTravelStamps(travelSourcesFromCitiesAndMoments(rows, moments.slice(1)));
    expect(out.cities.map((c) => c.city).sort()).toEqual(['Beijing', 'Boston', 'Budapest', 'New York', 'San Francisco', '上海'].sort());
    expect(out.cities.find((c) => c.city === 'New York')?.visitCount).toBe(4);
    expect(out.cities.find((c) => c.city === 'Beijing')?.visitCount).toBe(3);
    expect(out.cities.every((c) => c.countryCode)).toBe(true);
    expect(out.countries.map((c) => [c.code, c.cityCount])).toEqual([['US', 3], ['HU', 1], ['CN', 2]]);
  });
});
