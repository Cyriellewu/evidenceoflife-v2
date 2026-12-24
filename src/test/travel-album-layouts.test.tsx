import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TravelStampsSection } from '@/components/views/TravelStampsSection';
import { LanguageProvider } from '@/hooks/useLanguage';
import { PostmarkAlbumView } from '@/components/views/PostmarkAlbumView';
import { collectTravelStamps, type TravelSource } from '@/lib/travelStamps';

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

describe('album pages', () => {
  const renderPage = (search: string, onOpenCity = vi.fn()) => {
    withSearch(search);
    render(<LanguageProvider><TravelStampsSection stamps={stamps} onOpenCity={onOpenCity} /></LanguageProvider>);
    return onOpenCity;
  };

  // Owner, 2026-12-24: a big country heading over each single stamp. Of three
  // layouts behind ?stamps=a|b|c the owner picked a, the album grid; the switch is gone.
  it('one grid, oldest first, no country headings, no empty slots', () => {
    renderPage('');
    expect(screen.queryAllByTestId('album-country')).toHaveLength(0);
    expect(screen.getAllByTestId('travel-city-item').map((b) => b.getAttribute('aria-label')?.split(',')[0])).toEqual(['Paris', 'Tokyo', 'Kyoto', 'Springfield', '北京']);
    const captions = screen.getAllByTestId('album-caption');
    expect(captions[0]).toHaveTextContent('France · Jun 2024');
    // Every stamp carries its country in its own caption (no group headings).
    expect(captions[1]).toHaveTextContent('Japan · Mar 2025');
    expect(captions[2]).toHaveTextContent('Japan · Mar 2025');
    expect(screen.queryByTestId('travel-empty-slot')).toBeNull();
    expect(screen.getByTestId('travel-section').querySelector('ul')?.className).toMatch(/grid-cols-2/);
  });

  it('the old ?stamps=b / ?stamps=c values change nothing: still the one grid', () => {
    for (const search of ['?stamps=b', '?stamps=c']) {
      renderPage(search);
      expect(screen.queryAllByTestId('album-country')).toHaveLength(0);
      expect(screen.getAllByTestId('travel-city-item')).toHaveLength(5);
      expect(screen.getAllByTestId('album-caption')[1]).toHaveTextContent('Japan · Mar 2025');
      expect(screen.getByTestId('travel-section')).not.toHaveAttribute('data-album-layout');
      cleanup();
    }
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
