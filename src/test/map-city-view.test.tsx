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
    // A bare muted glyph, not a glass disc (PM audit #39).
    expect(pill.className).not.toMatch(/glass|border|bg-/);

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

  // PM audit #39 / owner: "the same place saved several times over", "just a plain running log".
  it('lists each place once: one coloured icon, the name, and "date · N visits", with no photo tile or grey fill', async () => {
    await openCity();
    const rows = within(screen.getByTestId('place-list')).getAllByTestId('place-row');
    const names = rows.map((r) => r.querySelector('p')?.textContent);
    expect(new Set(names).size).toBe(names.length);
    for (const row of rows) {
      expect(row.querySelectorAll('svg')).toHaveLength(1);
      expect(row.querySelector('img')).toBeNull();
      expect(row.className).not.toMatch(/\bbg-|hover:bg-/);
    }
    const butler = rows.find((r) => r.textContent?.includes('Butler Library'))!;
    expect(within(butler).getByTestId('place-card-meta').textContent).toBe('Apr 3, 2026 · 3 map.visits');
    // The merged building: both saved spellings, three visits, one line.
    const broadway = rows.filter((r) => /Broadway/.test(r.textContent ?? ''));
    expect(broadway).toHaveLength(1);
    expect(within(broadway[0]).getByTestId('place-card-meta').textContent).toMatch(/· 3 map\.visits$/);
    // The selected place (focusPlace) is marked in ink, not a grey box.
    const joe = rows.find((r) => r.textContent?.includes('Joe Coffee'))!;
    expect(joe.querySelector('p')!.className).toContain('text-primary');
    // The kind filter is slashed words: no pills, no counts.
    const kinds = within(screen.getByTestId('place-kind')).getAllByRole('tab');
    expect(kinds[0].textContent).toBe('map.all');
    for (const k of kinds) expect(k.textContent).not.toMatch(/\d/);
  });

  it('no longer has the NYC neighborhoods toggle next to the search', async () => {
    await openCity();
    screen.getByTestId('places-heading-row');
    expect(screen.queryByRole('button', { name: /neighborhoods/i })).toBeNull();
    expect(screen.queryByTitle(/NYC neighborhoods/i)).toBeNull();
  });

  // Owner (2026-12-28): one flat list of quiet lines; no street / campus groups, no boxed cards.
  it('merges the duplicate building into one line and lists places flat, without groups', async () => {
    await openCity();
    expect(screen.queryByRole('button', { name: /Columbia University/ })).toBeNull();
    expect(screen.queryByRole('button', { expanded: true })).toBeNull();
    // 3333 Broadway + 333 Broadway collapse into one line, labelled by the more visited
    // record with the page's own city trimmed off.
    expect(screen.queryByText('3333 Broadway')).toBeNull();
    expect(screen.queryByText('333 Broadway, New York')).toBeNull();
    expect(screen.getAllByText('333 Broadway')).toHaveLength(1);
    expect(screen.getByRole('heading', { name: /map\.allPlaces/ }).textContent).toContain('(5)'); // 6 saved, 1 duplicate
    const list = screen.getByTestId('place-list');
    expect(within(list).getAllByTestId('place-row')).toHaveLength(5);
    expect(screen.getByRole('button', { name: '333 Broadway — 3 map.visits' })).toBeTruthy();
  });

  it('folds a city-only name into the place it sits on, and the rest into one "Elsewhere" line', async () => {
    const withCityOnly: CityWithPlaces = {
      ...nyc,
      places: [
        ...nyc.places,
        spot('g', 'New York', 40.80571, -73.96551, ['2026-05-01']), // on Joe Coffee
        spot('h', 'New York, NY', 40.8150, -73.9500, ['2026-05-02']),
      ],
    };
    await act(async () => render(<MapView moments={[]} placesData={{ cities: [withCityOnly], loading: false }} focusPlace={{ name: 'Joe Coffee', lat: 40.8057, lng: -73.9655, token: 1 }} />));
    expect(screen.queryByRole('button', { name: /^New York —/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Joe Coffee — 2 map.visits' })).toBeTruthy();
    expect(screen.getByTestId('place-row-elsewhere').getAttribute('aria-label')).toBe('Elsewhere in New York — 1 map.visit');
    expect(screen.getByRole('heading', { name: /map\.allPlaces/ }).textContent).toContain('(5)');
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
