import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PostmarkAlbumView } from '@/components/views/PostmarkAlbumView';
import { LanguageProvider } from '@/hooks/useLanguage';
import type { CityWithPlaces } from '@/hooks/usePlaces';
import type { Moment } from '@/types';

const city = (id: string, name: string, country: string | null, dates: string[], lat = 1, lng = 2): CityWithPlaces =>
  ({ id, name, country, lat, lng, totalVisits: dates.length, places: [{ id: `${id}-p`, city_id: id, name: 'x', category: 'other', lat, lng, cityName: name, visits: dates.map((date, i) => ({ id: `${id}-v${i}`, place_id: `${id}-p`, moment_id: null, date, note: null, photos: [] })) }] }) as CityWithPlaces;

const cities = [
  city('c1', 'Paris', 'France', ['2024-06-03'], 48.85, 2.35),
  city('c2', 'Tokyo', 'Japan', ['2025-03-10', '2025-03-12'], 35.68, 139.7),
  city('c3', 'Kyoto', 'Japan', ['2025-03-15'], 35.0, 135.76),
  city('c4', 'Springfield', null, ['2025-08-01']),
];

const wrap = (ui: React.ReactNode) => render(<LanguageProvider>{ui}</LanguageProvider>);
const openTravel = () => fireEvent.click(screen.getByRole('tab', { name: /Travel|旅行/ }));

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('app-language', 'en');
});

describe('Travel tab of the postmark album', () => {
  it('keeps keepsakes as the default and switches to Travel', () => {
    wrap(<PostmarkAlbumView moments={[]} onOpenDate={vi.fn()} cities={cities} />);
    expect(screen.queryByTestId('travel-section')).toBeNull();
    openTravel();
    expect(screen.getByTestId('travel-section')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Travel' })).toHaveAttribute('aria-selected', 'true');
  });

  // Owner, 2026-12-24: one big country heading per single stamp left the page empty.
  // The default page is one grid of stamps, the country and month under each.
  it('shows one stamp per city in one grid, country and month under each, and nothing else', () => {
    wrap(<PostmarkAlbumView moments={[]} onOpenDate={vi.fn()} cities={cities} />);
    openTravel();
    expect(screen.getAllByTestId('travel-city-item')).toHaveLength(4);
    expect(screen.queryAllByTestId('album-country')).toHaveLength(0);
    expect(screen.getAllByTestId('album-caption').map((p) => p.textContent)).toEqual(['France · Jun 2024', 'Japan · Mar 2025', 'Japan · Mar 2025', 'Aug 2025']);
    // oldest first; first-visit month and year are on the stamp
    expect(screen.getAllByTestId('travel-city-item')[0]).toHaveAttribute('aria-label', 'Paris, Jun 2024');
    expect(screen.queryByTestId('travel-count')).toBeNull();
    expect(screen.queryByTestId('travel-country-item')).toBeNull();
    expect(screen.queryByTestId('travel-empty-slot')).toBeNull();
    expect(screen.queryByTestId('travel-invite')).toBeNull();
    expect(screen.getByTestId('travel-section').innerHTML).not.toContain('border-dashed');
  });

  it('follows the UI language: Chinese country names and dates, never mixed with English', () => {
    localStorage.setItem('app-language', 'zh');
    wrap(<PostmarkAlbumView moments={[]} onOpenDate={vi.fn()} cities={cities} />);
    openTravel();
    expect(screen.getAllByTestId('album-caption')[1]).toHaveTextContent('日本 · 2025年3月');
    expect(screen.getAllByTestId('travel-city-item')[0]).toHaveAttribute('aria-label', 'Paris, 2024年6月');
    expect(screen.getByTestId('travel-section')).not.toHaveTextContent('Japan');
  });

  it('every city stamp is its own button and opens that city', () => {
    const onOpenCity = vi.fn();
    wrap(<PostmarkAlbumView moments={[]} onOpenDate={vi.fn()} cities={cities} onOpenCity={onOpenCity} />);
    openTravel();
    fireEvent.click(screen.getByRole('button', { name: 'Tokyo, Mar 2025' }));
    expect(onOpenCity).toHaveBeenCalledWith('c2', { name: 'Tokyo', lat: 35.68, lng: 139.7 });
  });

  it('uses the same engraved stamps as the Map list', () => {
    wrap(<PostmarkAlbumView moments={[]} onOpenDate={vi.fn()} cities={[city('p', 'Paris', 'France', ['2024-06-03']), cities[3]]} />);
    openTravel();
    for (const item of screen.getAllByTestId('travel-city-item')) {
      expect(item.querySelector('[data-testid="collectible-stamp"]')).not.toBeNull();
    }
  });

  it('never shows an "Unknown" stamp for a saved row whose city failed to geocode', () => {
    wrap(<PostmarkAlbumView moments={[]} onOpenDate={vi.fn()} cities={[cities[0], city('u', 'Unknown', null, ['2024-06-05'], 48.86, 2.34)]} />);
    openTravel();
    expect(screen.getAllByTestId('travel-city-item')).toHaveLength(1);
    expect(screen.getByTestId('travel-section')).not.toHaveTextContent(/unknown/i);
  });

  it('with nothing saved it invites the first trip', () => {
    wrap(<PostmarkAlbumView moments={[]} onOpenDate={vi.fn()} cities={[]} />);
    openTravel();
    expect(screen.queryAllByTestId('travel-city-item')).toHaveLength(0);
    expect(screen.getByTestId('travel-invite')).toHaveTextContent('Save the places you go on the Map');
  });

  it('without saved cities the demo builds its stamps from moment locations', async () => {
    const m = { id: 'm1', date: '2026-04-08', text: '', photos: [], createdAt: '', location: { name: 'Butler Library', lat: 40.8069, lng: -73.9638 } } as unknown as Moment;
    wrap(<PostmarkAlbumView moments={[m]} onOpenDate={vi.fn()} cities={[]} />);
    openTravel();
    expect(await screen.findAllByTestId('travel-city-item', {}, { timeout: 8000 })).toHaveLength(1);
    expect(screen.getByTestId('album-caption')).toHaveTextContent('United States');
  });
});
