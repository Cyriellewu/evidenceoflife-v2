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
const nearbyRecommendations = vi.fn();
const reversePlace = vi.fn();
vi.mock('@/lib/geoClient', () => ({
  searchPlaces: (...a: unknown[]) => searchPlaces(...a),
  edgeSearch: (...a: unknown[]) => edgeSearch(...a),
  nearbyRecommendations: (...a: unknown[]) => nearbyRecommendations(...a),
  reversePlace: (...a: unknown[]) => reversePlace(...a),
}));

import { LocationPopover } from '@/components/LocationPopover';
import { writeCachedGeoCoords } from '@/lib/geoCoords';

const home = { lat: 40.74, lng: -74.0 };
const cafe = { name: 'Blue Cafe', lat: 40.741, lng: -74.001, category: 'coffee' };

function setup(withCoords = true) {
  sessionStorage.clear();
  if (withCoords) writeCachedGeoCoords(home);
  const onSelect = vi.fn();
  const onClose = vi.fn();
  render(<LocationPopover presentation="popover" onSelect={onSelect} onClose={onClose} />);
  return { onSelect, onClose, input: screen.getByRole('searchbox') as HTMLInputElement };
}

async function type(input: HTMLInputElement, q: string) {
  fireEvent.change(input, { target: { value: q } });
  await waitFor(() => expect(searchPlaces.mock.calls.length + edgeSearch.mock.calls.length).toBeGreaterThan(0), { timeout: 2000 });
}

beforeEach(() => {
  searchPlaces.mockReset().mockResolvedValue([cafe]);
  edgeSearch.mockReset().mockResolvedValue([]);
  nearbyRecommendations.mockReset().mockResolvedValue([]);
  reversePlace.mockReset().mockResolvedValue({ name: '12 Main St', lat: home.lat, lng: home.lng, category: 'other' });
});
afterEach(() => sessionStorage.clear());

describe('LocationPopover choose on map', () => {
  it('offers a Choose on map row', () => {
    setup();
    expect(screen.getByTestId('place-choose-on-map').textContent).toContain('Choose on map');
  });
});

describe('LocationPopover typed-name safety', () => {
  it('lists real results first and the typed-name row last, labelled as secondary', async () => {
    const { input } = setup();
    await type(input, 'blue');
    const typed = await screen.findByTestId('place-use-typed');
    const cafeRow = screen.getByText('Blue Cafe');
    expect(cafeRow.compareDocumentPosition(typed) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(typed.textContent).toContain('Use “blue” as the place name');
    expect(typed.textContent).toContain('Pinned at your current location');
    expect(screen.getAllByTestId('place-use-typed')).toHaveLength(1);
  });

  it('saves the typed name at the real current position', async () => {
    const { input, onSelect, onClose } = setup();
    await type(input, 'Secret Ramen');
    fireEvent.click(await screen.findByTestId('place-use-typed'));
    expect(onSelect).toHaveBeenCalledWith({ name: 'Secret Ramen', lat: home.lat, lng: home.lng, category: 'other' });
    expect(onClose).toHaveBeenCalled();
  });

  it('never saves 0,0: without coordinates the row is disabled', async () => {
    searchPlaces.mockResolvedValue([]);
    const { input, onSelect } = setup(false);
    await type(input, 'Secret Ramen');
    const typed = await screen.findByTestId('place-use-typed');
    expect((typed as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(typed);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('Enter does not commit the first result', async () => {
    const { input, onSelect, onClose } = setup();
    await type(input, 'blue');
    await screen.findByText('Blue Cafe');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSelect).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('Blue Cafe')).toBeTruthy();
  });

  it('falls back to the edge geocoder when a search has zero results', async () => {
    searchPlaces.mockResolvedValue([]);
    edgeSearch.mockResolvedValue([{ name: '458 W 17th St', lat: 40.742, lng: -74.005, category: 'other' }]);
    const { input } = setup();
    await type(input, '458 W 17th St');
    expect(await screen.findByText('458 W 17th St')).toBeTruthy();
    expect(edgeSearch).toHaveBeenCalledTimes(1);
  });

  it('does not call the edge geocoder when the search has results', async () => {
    const { input } = setup();
    await type(input, 'blue');
    await screen.findByText('Blue Cafe');
    expect(edgeSearch).not.toHaveBeenCalled();
  });

  it('empty nearby shows a message, not a fake result row', async () => {
    sessionStorage.clear();
    writeCachedGeoCoords(home);
    render(<LocationPopover presentation="sheet" onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(await screen.findByText('No places found nearby. Search by name or address.')).toBeTruthy();
    const addr = await screen.findByTestId('place-current-address');
    expect(addr.textContent).toBe('Current address: 12 Main St');
  });

  it('never saves a placeholder name: a nameless result is saved under its coordinates', async () => {
    nearbyRecommendations.mockResolvedValue([{ name: 'Current location', lat: home.lat, lng: home.lng, category: 'other' }]);
    sessionStorage.clear();
    writeCachedGeoCoords(home);
    const onSelect = vi.fn();
    render(<LocationPopover presentation="sheet" onSelect={onSelect} onClose={vi.fn()} />);
    fireEvent.click(await screen.findByText('Current location'));
    expect(onSelect).toHaveBeenCalledTimes(1);
    const saved = onSelect.mock.calls[0][0];
    expect(saved.name).not.toMatch(/current location/i);
    expect(saved.name).toBeTruthy();
  });

  it('uses the city when the result has no real name', async () => {
    nearbyRecommendations.mockResolvedValue([{ name: '', city: 'Hoboken', lat: home.lat, lng: home.lng, category: 'other' }]);
    sessionStorage.clear();
    writeCachedGeoCoords(home);
    const onSelect = vi.fn();
    render(<LocationPopover presentation="sheet" onSelect={onSelect} onClose={vi.fn()} />);
    fireEvent.click(await screen.findByText('Hoboken'));
    expect(onSelect).toHaveBeenCalledWith({ name: 'Hoboken', lat: home.lat, lng: home.lng, category: 'other' });
  });
});

describe('LocationPopover search vs. nearby', () => {
  it('nearby places that load late never replace what the person typed', async () => {
    let finishNearby: (v: unknown) => void = () => {};
    nearbyRecommendations.mockReturnValue(new Promise(r => { finishNearby = r; }));
    searchPlaces.mockResolvedValue([{ name: 'Columbia University, New York', lat: 40.8075, lng: -73.9619, category: 'other' }]);
    sessionStorage.clear();
    writeCachedGeoCoords(home);
    render(<LocationPopover presentation="sheet" onSelect={vi.fn()} onClose={vi.fn()} />);
    const input = screen.getByRole('searchbox') as HTMLInputElement;
    await type(input, 'Columbia university');
    expect(await screen.findByText('Columbia University')).toBeTruthy();
    await act(async () => { finishNearby([{ name: 'Corner Deli', lat: home.lat, lng: home.lng, category: 'grocery' }]); });
    expect(screen.queryByText('Corner Deli')).toBeNull();
    expect(screen.getByText('Columbia University')).toBeTruthy();
  });

  it('the typed-name row wraps instead of cutting the name off', async () => {
    searchPlaces.mockResolvedValue([]);
    const { input } = setup();
    await type(input, 'Columbia university');
    const typed = await screen.findByTestId('place-use-typed');
    for (const el of Array.from(typed.querySelectorAll('*'))) {
      expect(el.getAttribute('class') ?? '').not.toMatch(/\btruncate\b|line-clamp/);
    }
    expect(typed.textContent).toContain('Use “Columbia university” as the place name');
  });
});

describe('LocationPopover editing a moment that already has a place (owner: "fish eddy")', () => {
  /** Where the moment's photos were taken (synthetic, near Union Square). */
  const photoSpot = { lat: 40.737, lng: -73.990 };

  function setupMoment(withFix = true) {
    sessionStorage.clear();
    if (withFix) writeCachedGeoCoords(home);
    const onSelect = vi.fn();
    render(
      <LocationPopover presentation="popover" mapCenter={photoSpot} centerSource="photo" onSelect={onSelect} onClose={vi.fn()} />,
    );
    return { onSelect, input: screen.getByRole('searchbox') as HTMLInputElement };
  }

  it('searches around the moment\'s photo place, not where the phone is now', async () => {
    const { input } = setupMoment();
    await type(input, 'fish eddy');
    expect(searchPlaces.mock.calls[0][0]).toMatchObject({ q: 'fish eddy', coords: photoSpot });
  });

  it('the typed-name row pins the name at the photo place and says so', async () => {
    searchPlaces.mockResolvedValue([]);
    const { input, onSelect } = setupMoment();
    await type(input, 'fish eddy');
    const typed = await screen.findByTestId('place-use-typed');
    expect(typed.textContent).toContain('Use “fish eddy” as the place name');
    expect(typed.textContent).toContain('Pinned where the photo was taken');
    fireEvent.click(typed);
    expect(onSelect).toHaveBeenCalledWith({ name: 'fish eddy', lat: photoSpot.lat, lng: photoSpot.lng, category: 'other' });
  });

  it('works without any GPS fix: the photo place is enough', async () => {
    searchPlaces.mockResolvedValue([]);
    const { input } = setupMoment(false);
    await type(input, 'fish eddy');
    expect(((await screen.findByTestId('place-use-typed')) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('LocationPopover rows say what they are', () => {
  it('a map hit with no address still gets a second line', async () => {
    searchPlaces.mockResolvedValue([{ name: 'Fishs Eddy', lat: 40.739, lng: -73.9898, category: 'grocery' }]);
    const { input } = setup();
    await type(input, 'fish eddy');
    const title = await screen.findByText('Fishs Eddy');
    expect(title.closest('button')?.textContent).toContain('Place on the map');
  });

  it('a map hit shows its street and distance', async () => {
    searchPlaces.mockResolvedValue([{ name: 'Fishs Eddy, New York', alias: '889 Broadway', lat: 40.739, lng: -73.9898, category: 'grocery', distance_m: 320 }]);
    const { input } = setup();
    await type(input, 'fish eddy');
    const title = await screen.findByText('Fishs Eddy');
    expect(title.closest('button')?.textContent).toContain('889 Broadway · New York · 320 m');
  });

  it('the no-place message says how to pin a typed name without a location', async () => {
    searchPlaces.mockResolvedValue([]);
    const { input } = setup(false);
    await type(input, 'Secret Ramen');
    expect((await screen.findByTestId('place-use-typed')).textContent).toContain('Choose on map');
  });
});
