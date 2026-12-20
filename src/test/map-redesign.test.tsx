import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { MapView } from '@/components/views/MapView';
import { loadGazetteer } from '@/lib/placeGeo';
import { CollectibleStamp } from '@/components/map/CollectibleStamp';
import { getMapLayout } from '@/lib/mapLayout';
import type { CityWithPlaces } from '@/hooks/usePlaces';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: vi.fn().mockResolvedValue({ data: { boundaries: [] }, error: null }) } },
}));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (key: string) => key }) }));
vi.mock('@/hooks/useDateLocale', () => ({ useDateLocale: () => ({ formatDate: (_d: Date, f: string) => (f === 'yyyy' ? '2026' : 'Apr') }) }));
vi.mock('@/components/views/LifeGlobe', () => ({ LifeGlobe: () => <div data-testid="globe" /> }));

// MapView names cities only after the offline gazetteer chunk (a ~110 KB module)
// has loaded. Loading it inside a test put that cold import inside findBy's 1 s
// wall-clock window, which a loaded machine misses; load it once up front so the
// tests wait only on rendering. (beforeAll: a hook, so it has its own timeout.)
beforeAll(() => loadGazetteer());

const visit = (id: string, date: string) => ({ id, place_id: 'p', moment_id: null, date, note: null, photos: [] });
const city = (id: string, name: string, country: string, lat: number, lng: number, dates: string[]): CityWithPlaces => ({
  id, name, country, lat, lng, totalVisits: dates.length,
  places: [{ id: `${id}-p`, city_id: id, cityName: name, name: `${name} Cafe`, category: 'other', lat, lng,
    visits: dates.map((d, i) => visit(`${id}-${i}`, d)) }],
});
const cities = [
  city('nyc', 'New York', 'United States', 40.7, -74.0, ['2025-03-01', '2025-03-02']),
  city('rey', 'Reykjavik', 'Iceland', 64.15, -21.94, ['2026-04-08']),
];

const setReduced = (reduce: boolean) => {
  window.matchMedia = ((query: string) => ({
    matches: reduce && query.includes('reduce'), media: query, onchange: null,
    addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
};

afterEach(() => { cleanup(); setReduced(false); window.history.replaceState(null, '', '/'); });

// Render inside async act so MapView's effect chain (gazetteer ready, cities
// clustered, focus applied) has flushed before the test looks: no polling
// against findBy's 1 s wall-clock budget.
const map = (props: Partial<React.ComponentProps<typeof MapView>> = {}) =>
  act(async () => { render(<MapView moments={[]} placesData={{ cities, loading: false }} onOpenPostmarks={vi.fn()} {...props} />); });

describe('?mapLayout', () => {
  it('picks a, b or c and defaults to a', () => {
    expect(getMapLayout('')).toBe('a');
    expect(getMapLayout('?mapLayout=b')).toBe('b');
    expect(getMapLayout('?x=1&mapLayout=C')).toBe('c');
    expect(getMapLayout('?mapLayout=nope')).toBe('a');
  });
});

describe('Map page: search on top, one stamp per city', () => {
  it('puts the place search (and Day route beside it) above the globe', async () => {
    await map();
    const search = await screen.findByTestId('world-place-search');
    const globe = screen.getByTestId('globe');
    expect(search.compareDocumentPosition(globe) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const row = screen.getByTestId('map-top-row');
    expect(within(row).getByRole('button', { name: 'Day route' })).toBeTruthy();
    expect(row.contains(search)).toBe(true);
  });

  it('search results sit right under the search line, above the globe', async () => {
    await map();
    fireEvent.change(await screen.findByTestId('world-place-search'), { target: { value: 'reyk' } });
    const results = screen.getByTestId('world-place-results');
    expect(results.compareDocumentPosition(screen.getByTestId('globe')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(results).getByText('Reykjavik Cafe')).toBeTruthy();
  });

  it('has no separate travel-stamp shelf or empty slots: each city row carries its own stamp', async () => {
    await map();
    const row = await screen.findByRole('button', { name: /^New York —/ });
    expect(screen.queryByTestId('travel-strip')).toBeNull();
    expect(screen.queryByTestId('travel-strip-slot')).toBeNull();
    expect(within(row).getByTestId('collectible-stamp')).toBeTruthy();
    // When you first went, written out (the stamp's postmark is decorative).
    expect(within(row).getByTestId('city-first-visit').textContent).toMatch(/Mar|Apr/);
    expect(screen.getAllByTestId('collectible-stamp')).toHaveLength(2);
  });

  it('the heading says how many countries, and the album link opens the travel album', async () => {
    const onOpenPostmarks = vi.fn();
    await map({ onOpenPostmarks });
    await screen.findByText('Visited cities');
    expect(screen.getByTestId('visited-count').textContent).toBe('2 countries');
    fireEvent.click(screen.getByRole('button', { name: 'Stamp album' }));
    expect(onOpenPostmarks).toHaveBeenCalledTimes(1);
  });

  it('tapping a city opens it (no flip step)', async () => {
    await map();
    fireEvent.click(await screen.findByRole('button', { name: /^Reykjavik —/ }));
    expect(await screen.findByText('Reykjavik Cafe')).toBeTruthy();
  });

  it('presses in only the most recently visited city\'s stamp, and not under reduced motion', async () => {
    await map();
    const rey = await screen.findByRole('button', { name: /^Reykjavik —/ });
    const nyc = screen.getByRole('button', { name: /^New York —/ });
    expect(within(rey).getByTestId('collectible-stamp').getAttribute('data-landing')).toBe('true');
    expect(within(nyc).getByTestId('collectible-stamp').getAttribute('data-landing')).toBeNull();
    cleanup();
    setReduced(true);
    await map();
    const rey2 = await screen.findByRole('button', { name: /^Reykjavik —/ });
    expect(within(rey2).getByTestId('collectible-stamp').getAttribute('data-landing')).toBeNull();
  });

  it('layout b is a stamp album grid; layout c is one sideways shelf', async () => {
    window.history.replaceState(null, '', '/?mapLayout=b');
    await map();
    expect((await screen.findAllByTestId('city-stamp-tile')).length).toBe(2);
    expect(screen.getByTestId('map-layout').getAttribute('data-layout')).toBe('b');
    cleanup();
    window.history.replaceState(null, '', '/?mapLayout=c');
    await map();
    const shelf = await screen.findByTestId('city-shelf');
    expect(shelf.className).toContain('overflow-x-auto');
    expect(within(shelf).getAllByTestId('city-stamp-tile')).toHaveLength(2);
  });
});

describe('Collectible stamp art', () => {
  it('draws a layered engraved scene for a known landmark and a crafted generic scene otherwise', () => {
    render(<CollectibleStamp look="a" name="Paris" country="France" month="Apr" year="2026" />);
    const paris = screen.getByTestId('collectible-stamp');
    const art = paris.querySelector('[data-art]')!;
    expect(art.getAttribute('data-art')).toBe('paris');
    // Sky, far layer, landmark, foreground: several layers, many strokes, engraving hatch patterns.
    expect(art.querySelectorAll('[data-layer]').length).toBeGreaterThanOrEqual(4);
    expect(art.querySelectorAll('path, line, circle, rect, ellipse, polygon').length).toBeGreaterThanOrEqual(40);
    expect(paris.querySelectorAll('pattern').length).toBeGreaterThanOrEqual(2);
    expect(paris.querySelector('[data-part="perforation"]')).not.toBeNull();
    expect(paris.textContent).toContain('France');
    const ring = paris.querySelector('[data-part="postmark"]')!;
    expect(ring.textContent).toContain('Paris');
    expect(ring.textContent).toContain('Apr');
    cleanup();
    render(<CollectibleStamp look="a" name="Ulaanbaatar" month="Apr" year="2026" />);
    const generic = screen.getByTestId('collectible-stamp').querySelector('[data-art]')!;
    expect(generic.getAttribute('data-art')).toBe('generic');
    expect(generic.querySelectorAll('[data-layer]').length).toBeGreaterThanOrEqual(4);
    expect(generic.querySelectorAll('path, line, circle, rect, ellipse, polygon').length).toBeGreaterThanOrEqual(30);
  });

  it.each(['b', 'c'] as const)('look %s draws the same scene in its own frame with a postmark', (look) => {
    render(<CollectibleStamp look={look} name="Tokyo" country="Japan" month="Apr" year="2026" />);
    const s = screen.getByTestId('collectible-stamp');
    expect(s.getAttribute('data-stamp-style')).toBe(look);
    expect(s.querySelector('[data-art="tokyo"]')).not.toBeNull();
    expect(s.querySelector('[data-part="postmark"]')).not.toBeNull();
  });

  it('two different generic cities do not get the identical scene', () => {
    const { container: a } = render(<CollectibleStamp look="a" name="Ulaanbaatar" />);
    const { container: b } = render(<CollectibleStamp look="a" name="Montevideo" />);
    const sig = (el: HTMLElement) => el.querySelector('[data-layer="town"]')!.innerHTML.replace(/id="[^"]*"|url\(#[^)]*\)/g, '');
    expect(sig(a)).not.toBe(sig(b));
  });
});
