import { fireEvent, render, screen } from '@testing-library/react';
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

  it('cities under a country line, no empty slots', () => {
    renderPage('');
    expect(screen.queryByTestId('album-strip')).toBeNull();
    expect(screen.getAllByTestId('album-country')).toHaveLength(4);
    expect(screen.queryByTestId('travel-empty-slot')).toBeNull();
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
