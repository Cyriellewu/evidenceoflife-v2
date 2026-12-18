import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PostmarkAlbumView } from '@/components/views/PostmarkAlbumView';
import { TravelStampStrip } from '@/components/TravelStampStrip';
import { LanguageProvider } from '@/hooks/useLanguage';
import { emptySlotsFor } from '@/lib/travelStamps';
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

  it('shows the count line and one stamp per city and per country', () => {
    wrap(<PostmarkAlbumView moments={[]} onOpenDate={vi.fn()} cities={cities} />);
    openTravel();
    expect(screen.getByTestId('travel-count')).toHaveTextContent('2 countries · 4 cities');
    expect(screen.getAllByTestId('travel-city-item')).toHaveLength(4);
    expect(screen.getAllByTestId('travel-country-item')).toHaveLength(2);
    // oldest first; first-visit month and year are on the stamp
    expect(screen.getAllByTestId('travel-city-item')[0]).toHaveAttribute('aria-label', 'Paris, Jun 2024');
    expect(screen.getAllByTestId('travel-country-item')[1]).toHaveAttribute('aria-label', 'Japan, Mar 2025');
  });

  it('uses the singular in the count line', () => {
    wrap(<PostmarkAlbumView moments={[]} onOpenDate={vi.fn()} cities={[cities[0]]} />);
    openTravel();
    expect(screen.getByTestId('travel-count')).toHaveTextContent('1 country · 1 city');
  });

  it('follows the UI language: Chinese country names and dates, never mixed with English', () => {
    localStorage.setItem('app-language', 'zh');
    wrap(<PostmarkAlbumView moments={[]} onOpenDate={vi.fn()} cities={cities} />);
    openTravel();
    expect(screen.getByTestId('travel-count')).toHaveTextContent('2 个国家 · 4 座城市');
    const countries = screen.getAllByTestId('travel-country-item');
    expect(countries.map((c) => c.getAttribute('aria-label'))).toEqual(['法国, 2024年6月', '日本, 2025年3月']);
    expect(countries[1]).toHaveTextContent('日本');
    expect(countries[1]).not.toHaveTextContent('Japan');
  });

  it('every city stamp is its own button and opens that city', () => {
    const onOpenCity = vi.fn();
    wrap(<PostmarkAlbumView moments={[]} onOpenDate={vi.fn()} cities={cities} onOpenCity={onOpenCity} />);
    openTravel();
    fireEvent.click(screen.getByRole('button', { name: 'Tokyo, Mar 2025' }));
    expect(onOpenCity).toHaveBeenCalledWith('c2', { name: 'Tokyo', lat: 35.68, lng: 139.7 });
  });

  it('a city doodle stands in the stamp where one exists, else the initial', () => {
    wrap(<PostmarkAlbumView moments={[]} onOpenDate={vi.fn()} cities={[city('p', 'Paris', 'France', ['2024-06-03']), cities[3]]} />);
    openTravel();
    const [paris, spring] = screen.getAllByTestId('travel-city-item');
    expect(paris.querySelector('[data-doodle-landmark]')).not.toBeNull();
    expect(spring.querySelector('[data-doodle-landmark]')).toBeNull();
    expect(spring).toHaveTextContent('S');
  });

  it('leaves at least a third of each page empty', () => {
    for (let n = 1; n < 30; n++) for (const cols of [2, 3]) expect(emptySlotsFor(n, cols) / (n + emptySlotsFor(n, cols))).toBeGreaterThanOrEqual(1 / 3 - 1e-9);
    wrap(<PostmarkAlbumView moments={[]} onOpenDate={vi.fn()} cities={cities} />);
    openTravel();
    expect(screen.getAllByTestId('travel-empty-slot').length).toBeGreaterThan(0);
  });

  it('with nothing saved it invites the first trip', () => {
    wrap(<PostmarkAlbumView moments={[]} onOpenDate={vi.fn()} cities={[]} />);
    openTravel();
    expect(screen.queryAllByTestId('travel-city-item')).toHaveLength(0);
    expect(screen.getByTestId('travel-invite')).toHaveTextContent('Save the places you go on the Map');
  });

  it('without saved cities the demo builds its stamps from moment locations', async () => {
    const m = { id: 'm1', date: '2026-04-08', text: '', photos: [], createdAt: '', location: { name: 'Butler Library', lat: 40.8069, lng: -73.9638 } } as unknown as Moment;
    wrap(<PostmarkAlbumView moments={[m]} onOpenDate={vi.fn()} cities={[]} momentFallback />);
    openTravel();
    expect(await screen.findAllByTestId('travel-city-item', {}, { timeout: 8000 })).toHaveLength(1);
    expect(screen.getByTestId('travel-country-item')).toHaveAttribute('aria-label', 'United States, Apr 2026');
  });
});

describe('TravelStampStrip', () => {
  it('shows the latest stamps, newest first, and a See all link', () => {
    const onSeeAll = vi.fn();
    wrap(<TravelStampStrip cities={cities} limit={2} onSeeAll={onSeeAll} />);
    expect(screen.getAllByTestId('travel-strip-item').map((b) => b.getAttribute('aria-label'))).toEqual(['Springfield, Aug 2025', 'Kyoto, Mar 2025']);
    fireEvent.click(within(screen.getByTestId('travel-strip')).getByText('See all'));
    expect(onSeeAll).toHaveBeenCalled();
  });

  it('is one scrollable shelf row: four stamp slots fill the width, more scroll sideways', () => {
    wrap(<TravelStampStrip cities={cities} limit={20} onSeeAll={vi.fn()} />);
    const row = screen.getByTestId('travel-strip-row');
    expect(row.className).toContain('overflow-x-auto');
    expect(row.className).toContain('flex-nowrap');
    const first = screen.getAllByTestId('travel-strip-item')[0].parentElement!;
    // Owner (2026-12): the 44px thumbnails were too small to want to collect.
    expect(first.className).toContain('w-[calc((100%-1.875rem)/4)]');
    expect(first.className).toContain('shrink-0');
  });

  it('renders nothing when there is no stamp', () => {
    wrap(<TravelStampStrip cities={[]} onSeeAll={vi.fn()} />);
    expect(screen.queryByTestId('travel-strip')).toBeNull();
  });
});
