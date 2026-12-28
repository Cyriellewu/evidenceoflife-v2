/**
 * Owner's phone: after "fao", typing "rockerfeler" (then "洛克菲勒") kept the
 * "fao" results on screen. Only the latest query's results may show, and the
 * person's own saved places come first and bias the search to their area.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';

vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }));
vi.mock('@/components/LocationMapPicker', () => ({ LocationMapPicker: () => null }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('@/lib/geolocation', () => ({
  classifyGeoError: () => 'unknown',
  geoErrorMessage: () => 'no location',
  getGeoPosition: vi.fn().mockRejectedValue(new Error('denied')),
}));
const searchPlaces = vi.fn();
const edgeSearch = vi.fn();
vi.mock('@/lib/geoClient', () => ({
  searchPlaces: (...a: unknown[]) => searchPlaces(...a),
  edgeSearch: (...a: unknown[]) => edgeSearch(...a),
  nearbyRecommendations: vi.fn().mockResolvedValue([]),
  reversePlace: vi.fn().mockResolvedValue(null),
}));

import { LocationPopover } from '@/components/LocationPopover';
import { setKnownPlaces } from '@/lib/knownPlaces';

type Hit = { name: string; lat: number; lng: number; category: string };
function deferred() {
  let resolve: (v: Hit[]) => void = () => {};
  const promise = new Promise<Hit[]>((r) => { resolve = r; });
  return { promise, resolve };
}

const faoItaly = { name: '"FAO", Supersano', lat: 40.02, lng: 18.35, category: 'other' };
const rockCenter = { name: 'Rockefeller Center, New York', lat: 40.7587, lng: -73.9787, category: 'other' };

function setup() {
  sessionStorage.clear();
  render(<LocationPopover presentation="popover" onSelect={vi.fn()} onClose={vi.fn()} />);
  return screen.getByRole('searchbox') as HTMLInputElement;
}

beforeEach(() => {
  searchPlaces.mockReset();
  edgeSearch.mockReset().mockResolvedValue([]);
  setKnownPlaces([]);
});
afterEach(() => { sessionStorage.clear(); setKnownPlaces([]); });

describe('stale search results', () => {
  it('old results disappear as soon as the query changes, and a late reply for it never comes back', async () => {
    const first = deferred();
    const second = deferred();
    searchPlaces.mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise);
    const input = setup();

    fireEvent.change(input, { target: { value: 'fao' } });
    await waitFor(() => expect(searchPlaces).toHaveBeenCalledTimes(1));
    await act(async () => { first.resolve([faoItaly]); });
    expect(await screen.findByText('"FAO"')).toBeTruthy();

    // A slow reply for an older query, then the newer one.
    const third = deferred();
    searchPlaces.mockReset().mockImplementationOnce(() => third.promise).mockImplementationOnce(() => second.promise);
    fireEvent.change(input, { target: { value: 'rockerfeler' } });
    // Immediately: no "fao" results under the new text, a quiet searching state.
    expect(screen.queryByText('"FAO"')).toBeNull();
    expect(screen.getByTestId('place-searching')).toBeTruthy();
    await waitFor(() => expect(searchPlaces).toHaveBeenCalledTimes(1));
    fireEvent.change(input, { target: { value: 'rockefeller' } });
    await waitFor(() => expect(searchPlaces).toHaveBeenCalledTimes(2));

    await act(async () => { second.resolve([rockCenter]); });
    expect(await screen.findByText('Rockefeller Center')).toBeTruthy();
    // The older "rockerfeler" request answers last: ignored.
    await act(async () => { third.resolve([faoItaly]); });
    expect(screen.queryByText('"FAO"')).toBeNull();
    expect(screen.getByText('Rockefeller Center')).toBeTruthy();
  });

  it('clearing the box does not leave the last search results behind', async () => {
    searchPlaces.mockResolvedValue([faoItaly]);
    const input = setup();
    fireEvent.change(input, { target: { value: 'fao' } });
    expect(await screen.findByText('"FAO"')).toBeTruthy();
    fireEvent.change(input, { target: { value: '' } });
    expect(screen.queryByText('"FAO"')).toBeNull();
  });
});

describe('saved places and location bias without a GPS fix', () => {
  const butler = { name: 'Butler Library', lat: 40.8064, lng: -73.9631, category: 'museum' as const };
  const amrita = { name: 'Café Amrita', lat: 40.8030, lng: -73.9640, category: 'coffee' as const };
  const park = { name: 'Riverside Park', lat: 40.8010, lng: -73.9720, category: 'park' as const };

  it('biases the search to the area of the person\'s saved places', async () => {
    setKnownPlaces([butler, amrita, park]);
    searchPlaces.mockResolvedValue([]);
    const input = setup();
    fireEvent.change(input, { target: { value: 'fao' } });
    await waitFor(() => expect(searchPlaces).toHaveBeenCalled());
    const coords = searchPlaces.mock.calls[0][0].coords;
    expect(coords.lat).toBeCloseTo(40.803, 2);
    expect(coords.lng).toBeCloseTo(-73.964, 2);
  });

  it('lists a matching saved place first, right away, above geocoder results', async () => {
    setKnownPlaces([butler, amrita, park]);
    const pending = deferred();
    searchPlaces.mockImplementation(() => pending.promise);
    const input = setup();
    fireEvent.change(input, { target: { value: 'butlr' } });
    // Before the network answers.
    expect(await screen.findByText('Butler Library')).toBeTruthy();
    await waitFor(() => expect(searchPlaces).toHaveBeenCalled());
    await act(async () => {
      pending.resolve([
        { name: 'Butler Hall, New York', lat: 40.8070, lng: -73.9600, category: 'other' },
        { name: 'Butler Library, New York', lat: 40.80641, lng: -73.96311, category: 'museum' },
      ]);
    });
    const rows = screen.getAllByRole('button').map(b => b.textContent ?? '');
    const iButler = rows.findIndex(t => t.startsWith('Butler Library'));
    const iHall = rows.findIndex(t => t.startsWith('Butler Hall'));
    expect(iButler).toBeGreaterThanOrEqual(0);
    expect(iButler).toBeLessThan(iHall);
    // The geocoder's copy of the same place is not listed twice.
    expect(rows.filter(t => t.startsWith('Butler Library'))).toHaveLength(1);
    // A saved place says it is one, so it never looks like a place made up from the text.
    expect(rows[iButler]).toContain('One of your saved places');
    expect(rows[iHall]).not.toContain('One of your saved places');
  });

  it('with nothing typed and no fix, offers the saved places', async () => {
    setKnownPlaces([butler, amrita]);
    setup();
    expect(await screen.findByText('Butler Library')).toBeTruthy();
    expect(screen.getByText('Café Amrita')).toBeTruthy();
  });

  it('never shows a distance measured from saved places as if it were from the person', async () => {
    setKnownPlaces([butler, amrita, park]);
    searchPlaces.mockResolvedValue([{ ...rockCenter, distance_m: 5200 }]);
    const input = setup();
    fireEvent.change(input, { target: { value: 'rockefeller' } });
    expect(await screen.findByText('Rockefeller Center')).toBeTruthy();
    expect(screen.queryByText(/5\.2 km/)).toBeNull();
  });
});
