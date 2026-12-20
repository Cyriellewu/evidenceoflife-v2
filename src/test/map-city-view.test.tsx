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

// jsdom has no WebGL: a failing globe would switch the Leaflet map off.
vi.mock('@/components/views/LifeGlobe', () => ({ LifeGlobe: () => null }));

vi.mock('@/lib/mapBasemap', async (orig) => ({ ...(await orig<typeof import('@/lib/mapBasemap')>()), addBasemap: () => {} }));

vi.mock('@/lib/neighborhoods', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/neighborhoods')>()),
  loadNewYorkNeighborhoods: vi.fn().mockResolvedValue({ type: 'FeatureCollection', features: [] }),
}));

// MapView names cities only after the offline gazetteer chunk (a ~110 KB module)
// has loaded. Loading it inside a test put that cold import inside findBy's 1 s
// wall-clock window, which a loaded machine misses; load it once up front so the
// tests wait only on rendering. (beforeAll: a hook, so it has its own timeout.)
beforeAll(() => loadGazetteer());

const visit = (id: string, date: string) => ({ id, place_id: 'x', moment_id: null, date, note: null, photos: [] as string[] });
const spot = (id: string, name: string, lat: number, lng: number, dates: string[]) => ({
  id, city_id: 'nyc', cityName: 'New York', name, category: 'other', lat, lng,
  visits: dates.map((d, i) => visit(`${id}-${i}`, d)),
});

const nyc: CityWithPlaces = {
  id: 'nyc', name: 'New York', country: 'US', lat: 40.8075, lng: -73.9626, totalVisits: 12,
  places: [
    spot('a', 'Butler Library', 40.8069, -73.9638, ['2026-04-01', '2026-04-02', '2026-04-03']),
    spot('b', 'Lerner Hall', 40.8070, -73.9641, ['2026-04-04']),
    spot('c', 'Low Library', 40.8082, -73.9627, ['2026-04-05', '2026-04-06']),
    spot('d', 'Joe Coffee', 40.8057, -73.9655, ['2026-04-07']),
    // The same building saved twice with a one-digit typo.
    spot('e', '3333 Broadway', 40.8176, -73.9573, ['2026-03-01']),
    spot('f', '333 Broadway, New York', 40.8178, -73.9572, ['2026-03-02', '2026-03-03']),
  ],
};

// focusPlace opens the city view directly, like tapping a moment's location.
// Render inside async act so MapView's effect chain (gazetteer ready, cities
// clustered, focus applied) has flushed before the test looks: no polling
// against findBy's 1 s wall-clock budget.
async function openCity() {
  return act(async () => render(<MapView moments={[]} placesData={{ cities: [nyc], loading: false }} focusPlace={{ name: 'Joe Coffee', lat: 40.8057, lng: -73.9655, token: 1 }} />));
}

describe('Map city view', () => {
  it('puts the search pill in the "All places" row and expands it on tap', async () => {
    await openCity();
    const row = screen.getByTestId('places-heading-row');
    const pill = within(row).getByRole('button', { name: 'Search places' });
    expect(within(row).getByRole('heading', { name: /map\.allPlaces/ })).toBeTruthy();
    // Not in the category chip toolbar any more.
    expect(screen.getAllByRole('button', { name: 'Search places' })).toHaveLength(1);
    expect(pill.className).toContain('glass-thin');

    fireEvent.click(pill);
    const input = within(row).getByRole('textbox', { name: 'Search places' });
    fireEvent.change(input, { target: { value: 'butler' } });
    expect(await screen.findAllByText('Butler Library')).not.toHaveLength(0);
    expect(screen.queryByText('Joe Coffee')).toBeNull();
  });

  // Owner (2026-12): no "All › United States › New York" row; one back arrow + the city, and Back returns to the globe.
  it('shows the city with one back arrow instead of a breadcrumb, and the arrow goes back one level', async () => {
    window.history.replaceState({ base: true }, '', '/demo-app');
    await openCity();
    screen.getByTestId('places-heading-row');
    expect(screen.queryByRole('navigation', { name: 'Breadcrumb' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'All' })).toBeNull();
    expect(screen.getByText('New York', { selector: '[aria-current="page"]' })).toBeTruthy();
    expect(window.history.state).toMatchObject({ eolMapCity: 'city' });
    fireEvent.click(screen.getByTestId('map-city-back'));
    expect(await screen.findByText('Visited cities')).toBeTruthy();
    expect(screen.queryByTestId('places-heading-row')).toBeNull();
  });

  it('no longer has the NYC neighborhoods toggle next to the search', async () => {
    await openCity();
    screen.getByTestId('places-heading-row');
    expect(screen.queryByRole('button', { name: /neighborhoods/i })).toBeNull();
    expect(screen.queryByTitle(/NYC neighborhoods/i)).toBeNull();
  });

  it('merges the duplicate building and nests the campus places under Columbia University', async () => {
    await openCity();
    const columbia = screen.getByRole('button', { name: /Columbia University/ });
    expect(columbia.getAttribute('aria-expanded')).toBe('true');
    expect(columbia.textContent).toContain('3 places');
    // 3333 Broadway + 333 Broadway collapse into one row (the more visited label).
    expect(screen.queryByText('3333 Broadway')).toBeNull();
    expect(screen.getAllByText('333 Broadway, New York')).toHaveLength(1);
    expect(screen.getByRole('heading', { name: /map\.allPlaces/ }).textContent).toContain('(5)'); // 6 saved, 1 duplicate

    fireEvent.click(columbia);
    expect(columbia.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Lerner Hall')).toBeNull();
  });

  it('marks places with the hand-drawn doodle pin, not a round dot', async () => {
    // jsdom has no layout: give the map box a size so Leaflet initialises.
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 400, height: 400, top: 0, left: 0, right: 400, bottom: 400, x: 0, y: 0, toJSON: () => ({}) });
    await openCity();
    const container = document.body;
    screen.getByTestId('places-heading-row');
    await vi.waitFor(() => expect(container.querySelector('.leaflet-marker-icon.map-doodle-pin svg[data-doodle-pin]')).toBeTruthy());
    expect(container.querySelector('.map-dot-marker')).toBeNull();
    rect.mockRestore();
    vi.unstubAllGlobals();
  });
});
