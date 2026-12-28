import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { MapView } from '@/components/views/MapView';
import { loadGazetteer } from '@/lib/placeGeo';
import type { CityWithPlaces } from '@/hooks/usePlaces';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: vi.fn().mockResolvedValue({ data: { boundaries: [] }, error: null }) } },
}));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (key: string) => key }) }));
vi.mock('@/hooks/useDateLocale', () => ({ useDateLocale: () => ({ formatDate: () => 'Oct 5' }) }));
vi.mock('@/components/views/LifeGlobe', () => ({ LifeGlobe: () => <div data-testid="globe" /> }));

// MapView names cities only after the offline gazetteer chunk (a ~110 KB module)
// has loaded. Loading it inside a test put that cold import inside findBy's 1 s
// wall-clock window, which a loaded machine misses; load it once up front so the
// tests wait only on rendering. (beforeAll: a hook, so it has its own timeout.)
beforeAll(() => loadGazetteer());

// Render inside async act so MapView's effect chain (gazetteer ready, cities
// clustered, focus applied) has flushed before the test looks: no polling
// against findBy's 1 s wall-clock budget.
const renderSettled = (ui: React.ReactElement) => act(async () => { render(ui); });

// CPU-heavy once the waits above are gone: the first test runs eight role
// queries over the whole MapView (jsdom getComputedStyle per element), ~0.8 s
// idle and over 5 s on a contended CI box. Headroom instead of the 5 s default.
vi.setConfig({ testTimeout: 20_000 });

const city = (id: string, name: string, country: string, lat: number, lng: number, visits: number): CityWithPlaces => ({
  id, name, country, lat, lng, totalVisits: visits,
  places: [{ id: `${id}-p`, city_id: id, cityName: name, name: `${name} Cafe`, category: 'other', lat, lng,
    visits: [{ id: `${id}-v`, place_id: `${id}-p`, moment_id: null, date: '2026-04-01', note: null, photos: [] }] }],
});

const cities = [
  city('sea', 'Seattle', 'United States', 47.6, -122.33, 9),
  city('nyc', 'New York', 'United States', 40.7, -74.0, 7),
  city('pdx', 'Portland', 'United States', 45.5, -122.67, 5),
  city('bj', 'Beijing', 'China', 39.9, 116.4, 4),
  city('bud', 'Budapest', 'Hungary', 47.5, 19.04, 3),
  city('rey', 'Reykjavik', 'Iceland', 64.15, -21.94, 1),
];

describe('Visited cities list', () => {
  it('shows every city directly under its continent, with the country as a label', async () => {
    await renderSettled(<MapView moments={[]} placesData={{ cities, loading: false }} />);
    for (const n of ['Seattle', 'New York', 'Portland', 'Beijing', 'Budapest', 'Reykjavik']) {
      expect(await screen.findByRole('button', { name: new RegExp(`^${n} `) })).toBeTruthy();
    }
    // Only continents collapse: no country-level toggles.
    const toggles = screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-expanded'));
    const labels = toggles.map((b) => b.textContent ?? '');
    expect(labels.some((l) => /North America/.test(l))).toBe(true);
    expect(labels.some((l) => /^(United States|China|Hungary)/.test(l))).toBe(false);
    const beijing = screen.getByRole('button', { name: /^Beijing / });
    const meta = within(beijing).getByTestId('city-card-meta');
    expect(meta.textContent).toBe('China · 1 place');
    // The meta line never wraps: the count sits in a non-shrinking span and the
    // country is the part that truncates on a narrow phone.
    expect(meta.className).toContain('whitespace-nowrap');
    expect(within(meta).getByText('China').className).toContain('truncate');
    expect(within(meta).getByText(/· 1 place/).className).toContain('shrink-0');
  });

  // Map redesign (2026-12): the count sits beside "Visited cities" and says only the
  // countries; the rows themselves are the cities, so "6 cities" would repeat them.
  it('says "M countries" beside Visited cities and separates city groups', async () => {
    await renderSettled(<MapView moments={[]} placesData={{ cities, loading: false }} />);
    await screen.findByRole('button', { name: /^Seattle / });
    expect(screen.getByTestId('visited-count').textContent).toBe('4 countries');
    expect(screen.queryByText(/\d+ places? \u00b7/)).toBeNull();
    const seps = screen.getAllByTestId('city-group-separator');
    expect(seps.length).toBeGreaterThanOrEqual(2);
    expect(seps[0].className).toContain('border-t');
    // The rule itself is a hand-drawn DoodleDivider; the border stays transparent to keep the geometry.
    expect(seps[0].className).toContain('border-transparent');
    expect(seps[0].querySelector('[data-testid="doodle-divider"]')).toHaveAttribute('aria-hidden', 'true');
  });

  // Map redesign (2026-12): the small landmark tile / monogram became the city's travel stamp.
  it('leads each city with its stamp: the landmark scene where drawn, otherwise a drawn town', async () => {
    await renderSettled(<MapView moments={[]} placesData={{ cities, loading: false }} />);
    const budapest = await screen.findByRole('button', { name: /^Budapest / });
    expect(budapest.querySelector('[data-art="budapest"]')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Seattle / }).querySelector('[data-art="seattle"]')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Reykjavik / }).querySelector('[data-art="generic"]')).toBeTruthy();
    expect(screen.queryByTestId('city-monogram')).toBeNull();
  });

  it('keeps the continent collapsible and tapping a city still opens it', async () => {
    await renderSettled(<MapView moments={[]} placesData={{ cities, loading: false }} />);
    const asia = await screen.findByRole('button', { name: /Asia/ });
    fireEvent.click(asia);
    expect(screen.queryByRole('button', { name: /^Beijing / })).toBeNull();
    fireEvent.click(asia);
    fireEvent.click(await screen.findByRole('button', { name: /^Beijing / }));
    expect(await screen.findByText('Beijing Cafe')).toBeTruthy();
  });
});

describe('Place sort control', () => {
  // Owner (2026-12-28): no underline toggle here; the quiet slashed words (SlashedTabs).
  it('is the slashed word switch with tab semantics', async () => {
    await renderSettled(<MapView moments={[]} placesData={{ cities, loading: false }} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Beijing / }));
    const group = await screen.findByRole('tablist', { name: 'Sort places' });
    expect(group).toHaveAttribute('data-testid', 'place-sort');
    expect(group).not.toHaveAttribute('data-variant');
    expect(group.textContent).toContain('/');
    expect(within(group).getByRole('tab', { name: 'Most visited' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(within(group).getByRole('tab', { name: 'Recent' }));
    expect(within(group).getByRole('tab', { name: 'Recent' }).getAttribute('aria-selected')).toBe('true');
    expect(within(group).getByRole('tab', { name: 'Most visited' }).getAttribute('aria-selected')).toBe('false');
  });
});

describe('Nearby towns on the map', () => {
  it('names two clusters ~60 km apart from their saved place names, not both after the bigger city', async () => {
    const unknown = (id: string, placeName: string, lat: number, lng: number): CityWithPlaces => ({
      id, name: 'Unknown', country: null as unknown as string, lat, lng, totalVisits: 1,
      places: [{ id: `${id}-p`, city_id: id, cityName: 'Unknown', name: placeName, category: 'other', lat, lng,
        visits: [{ id: `${id}-v`, place_id: `${id}-p`, moment_id: null, date: '2026-11-01', note: null, photos: [] }] }],
    });
    await renderSettled(<MapView moments={[]} placesData={{ cities: [
      unknown('reno', '999 Pho, Reno', 39.5016, -119.7903),
      unknown('tahoe', 'Lake Tahoe Vacation Resort, South Lake Tahoe', 38.9499, -119.9577),
    ], loading: false }} />);
    expect(await screen.findByRole('button', { name: /^Reno / })).toBeTruthy();
    expect(await screen.findByRole('button', { name: /^South Lake Tahoe / })).toBeTruthy();
    expect(screen.queryAllByRole('button', { name: /^Reno / })).toHaveLength(1);
  });
});

describe('Visited cities grid', () => {
  it('lays cities out as a responsive grid of content-sized lines, not a full-width list', async () => {
    await renderSettled(<MapView moments={[]} placesData={{ cities, loading: false }} />);
    await screen.findByRole('button', { name: /^Seattle / });
    const grids = screen.getAllByTestId('city-grid');
    expect(grids.length).toBeGreaterThan(1);
    for (const g of grids) {
      expect(g.className).toContain('grid-cols-1');
      expect(g.className).toContain('md:grid-cols-2');
      expect(g.className).toContain('xl:grid-cols-3');
      expect(g.className).toContain('items-start');
    }
    expect(screen.getByRole('button', { name: /^Seattle / }).closest('[data-testid="city-grid"]')).toBe(grids[0]);
  });

  it('writes the visit count as plain muted text, not a filled accent badge', async () => {
    await renderSettled(<MapView moments={[]} placesData={{ cities, loading: false }} />);
    const card = await screen.findByRole('button', { name: /^Seattle / });
    const count = within(card).getByTestId('city-visit-count');
    expect(count.textContent).toMatch(/^\d+ map\.visits?$/);
    expect(count.className).toContain('text-muted-foreground');
    expect(count.className).not.toMatch(/text-primary|bg-primary/);
  });
});

describe('World map frame', () => {
  it('makes the globe fill most of the width on a phone and at least 560px on desktop', async () => {
    await renderSettled(<MapView moments={[]} placesData={{ cities, loading: false }} />);
    const frame = await screen.findByTestId('map-frame');
    expect(frame.className).toContain('h-[min(100vw,64vh)]');
    expect(frame.className).toContain('lg:h-[var(--globe-h)]');
    expect(frame.className).toMatch(/lg:\[--globe-h:clamp\(560px,calc\(100vh_-_12rem\),880px\)\]/);
    // Desktop (owner: "电脑版上这个地球也太小了"): not a 1300px-wide strip around a small ball;
    // the frame is centred and only a little wider than tall.
    expect(frame.className).toContain('lg:max-w-[calc(var(--globe-h)*1.3)]');
    expect(frame.className).toContain('lg:mx-auto');
  });

  it('lets the globe float on the page with no card border or shadow', async () => {
    await renderSettled(<MapView moments={[]} placesData={{ cities, loading: false }} />);
    const frame = await screen.findByTestId('map-frame');
    expect(frame.getAttribute('style') ?? '').not.toMatch(/border/);
    expect(frame.className).not.toMatch(/shadow|rounded/);
  });
});

describe('City card category mix', () => {
  it('names the two biggest kinds of place in words instead of unlabelled dots', async () => {
    const mk = (id: string, category: string) => ({ id, city_id: 'nyc', cityName: 'New York', name: id, category, lat: 40.7 + id.charCodeAt(0) / 5000, lng: -74.0 + id.charCodeAt(0) / 5000, visits: [] });
    const nyc: CityWithPlaces = {
      id: 'nyc', name: 'New York', country: 'United States', lat: 40.7, lng: -74.0, totalVisits: 10,
      places: [mk('a', 'coffee'), mk('b', 'coffee'), mk('c', 'coffee'), mk('d', 'park'), mk('e', 'park'), mk('f', 'museum'), mk('g', 'other')],
    } as CityWithPlaces;
    await renderSettled(<MapView moments={[]} placesData={{ cities: [nyc], loading: false }} />);
    const card = await screen.findByRole('button', { name: /^New York / });
    expect(within(card).getByTestId('city-card-mix').textContent).toBe('3 map.coffee · 2 map.outdoors');
  });
});
