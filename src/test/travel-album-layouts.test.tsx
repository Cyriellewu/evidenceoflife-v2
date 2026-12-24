import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TravelStampsSection } from '@/components/views/TravelStampsSection';
import { LanguageProvider } from '@/hooks/useLanguage';
import { PostmarkAlbumView } from '@/components/views/PostmarkAlbumView';
import { citiesByCountry, collectTravelStamps, type TravelSource } from '@/lib/travelStamps';

const src = (id: string, name: string, country: string | null, dates: string[]): TravelSource => ({ id, name, country, visitDates: dates });
const stamps = collectTravelStamps([
  src('p', 'Paris', 'France', ['2024-06-03']),
  src('t', 'Tokyo', 'Japan', ['2025-03-10', '2025-03-12']),
  src('k', 'Kyoto', 'Japan', ['2025-03-15']),
  src('s', 'Springfield', null, ['2025-08-01']),
  src('h', '海淀区', 'CN', ['2026-01-02']),
  src('c', '朝阳区', 'CN', ['2026-02-02']),
]);

const withSearch = (search: string) => window.history.replaceState(null, '', `/demo-app${search}`);

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('app-language', 'en');
});
afterEach(() => withSearch(''));

describe('album grouping', () => {
  it('groups cities under their country, cities without one last', () => {
    expect(citiesByCountry(stamps).map((g) => [g.country?.code ?? null, g.cities.map((c) => c.city)])).toEqual([
      ['FR', ['Paris']], ['JP', ['Tokyo', 'Kyoto']], ['CN', ['北京']], [null, ['Springfield']],
    ]);
  });
});

describe('album pages', () => {
  const renderPage = (search: string, onOpenCity = vi.fn()) => {
    withSearch(search);
    render(<LanguageProvider><TravelStampsSection stamps={stamps} onOpenCity={onOpenCity} /></LanguageProvider>);
    return onOpenCity;
  };

  // Owner, 2026-12-24: a big country heading over each single stamp. Three layouts
  // to choose from behind ?stamps=a|b|c; the default is the album grid.
  it('a (default): one grid, oldest first, no country headings, no empty slots', () => {
    renderPage('');
    expect(screen.getByTestId('travel-section')).toHaveAttribute('data-album-layout', 'a');
    expect(screen.queryAllByTestId('album-country')).toHaveLength(0);
    expect(screen.getAllByTestId('travel-city-item').map((b) => b.getAttribute('aria-label')?.split(',')[0])).toEqual(['Paris', 'Tokyo', 'Kyoto', 'Springfield', '北京']);
    expect(screen.getAllByTestId('album-caption')[0]).toHaveTextContent('France · Jun 2024');
    expect(screen.queryByTestId('travel-empty-slot')).toBeNull();
  });

  it('b: a country line only over a country with several cities; single cities flow together', () => {
    renderPage('?stamps=b');
    expect(screen.getByTestId('travel-section')).toHaveAttribute('data-album-layout', 'b');
    const groups = screen.getAllByTestId('album-country');
    expect(groups.map((g) => g.querySelector('h3')?.textContent)).toEqual(['Japan']);
    expect(groups[0].querySelectorAll('[data-testid="travel-city-item"]')).toHaveLength(2);
    expect(screen.getAllByTestId('travel-city-item')).toHaveLength(5);
  });

  it('c: a loose collage with every stamp; an unknown value falls back to a', () => {
    renderPage('?stamps=c');
    expect(screen.getByTestId('travel-section')).toHaveAttribute('data-album-layout', 'c');
    expect(screen.getAllByTestId('travel-city-item')).toHaveLength(5);
    cleanup();
    renderPage('?stamps=zz');
    expect(screen.getByTestId('travel-section')).toHaveAttribute('data-album-layout', 'a');
  });
});

describe('album way back', () => {
  it('draws nothing: no title, no arrow, no ×; a focus-only button still closes it', () => {
    withSearch('');
    const onClose = vi.fn();
    render(<LanguageProvider><PostmarkAlbumView moments={[]} onOpenDate={vi.fn()} cities={[]} initialTab="travel" lockTab onClose={onClose} /></LanguageProvider>);
    expect(screen.queryByText('Travel stamps')).toBeNull();
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(screen.queryByTestId('doodle-x')).toBeNull();
    expect(document.querySelector('.lucide-chevron-left')).toBeNull();
    const back = screen.getByTestId('album-back');
    expect(back).toHaveClass('sr-only');
    expect(back).toHaveTextContent('Back to Map');
    fireEvent.click(back);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
