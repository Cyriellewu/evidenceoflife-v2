import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TravelStampsSection } from '@/components/views/TravelStampsSection';
import { LanguageProvider } from '@/hooks/useLanguage';
import { getAlbumBack, getAlbumLayout } from '@/lib/albumLayout';
import { PostmarkAlbumView } from '@/components/views/PostmarkAlbumView';
import { citiesByCountry, citiesByYear, collectTravelStamps, visitCountText, type TravelSource } from '@/lib/travelStamps';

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

describe('album layout switch', () => {
  it('reads ?album=loose|a|b|c and keeps the default page otherwise', () => {
    expect(getAlbumLayout('?album=loose')).toBe('loose');
    expect(getAlbumLayout('?album=a')).toBe('a');
    expect(getAlbumLayout('?album=B')).toBe('b');
    expect(getAlbumLayout('?fixture=stress&album=c')).toBe('c');
    expect(getAlbumLayout('?album=z')).toBe('default');
    expect(getAlbumLayout('')).toBe('default');
  });
});

describe('album grouping', () => {
  it('groups cities under their country, cities without one last', () => {
    expect(citiesByCountry(stamps).map((g) => [g.country?.code ?? null, g.cities.map((c) => c.city)])).toEqual([
      ['FR', ['Paris']], ['JP', ['Tokyo', 'Kyoto']], ['CN', ['北京']], [null, ['Springfield']],
    ]);
  });
  it('groups cities by first-visit year, newest year first', () => {
    expect(citiesByYear(stamps).map((g) => [g.year, g.cities.length])).toEqual([['2026', 1], ['2025', 3], ['2024', 1]]);
  });
  it('words the visit count', () => {
    expect(visitCountText(1, 'en')).toBe('1 visit');
    expect(visitCountText(3, 'en')).toBe('3 visits');
    expect(visitCountText(3, 'zh')).toBe('3 次到访');
    expect(visitCountText(0, 'en')).toBe('');
  });
});

describe('album pages', () => {
  const renderPage = (search: string, onOpenCity = vi.fn()) => {
    withSearch(search);
    render(<LanguageProvider><TravelStampsSection stamps={stamps} onOpenCity={onOpenCity} /></LanguageProvider>);
    return onOpenCity;
  };

  it('A: one strip per country with each city written under its stamp', () => {
    const open = renderPage('?album=a');
    const strips = screen.getAllByTestId('album-strip');
    expect(strips).toHaveLength(4);
    expect(within(strips[1]).getByRole('heading', { name: 'Japan' })).toBeInTheDocument();
    expect(within(strips[1]).getAllByTestId('travel-city-item').map((b) => b.getAttribute('aria-label'))).toEqual(['Tokyo, Mar 2025', 'Kyoto, Mar 2025']);
    expect(screen.queryByTestId('travel-empty-slot')).toBeNull();
    fireEvent.click(within(strips[0]).getByTestId('travel-city-item'));
    expect(open).toHaveBeenCalledWith('p', undefined);
  });

  it('B: one passport page per year with bare passport marks', () => {
    renderPage('?album=b');
    expect(screen.getAllByTestId('album-passport-page')).toHaveLength(3);
    const marks = screen.getAllByTestId('collectible-stamp');
    expect(marks).toHaveLength(5);
    marks.forEach((m) => expect(m).toHaveAttribute('data-stamp-style', 'b'));
  });

  it('C: taped stamps with city, month and visits', () => {
    renderPage('?album=c');
    expect(screen.getByTestId('album-scrapbook')).toBeInTheDocument();
    expect(screen.getAllByTestId('washi-tape')).toHaveLength(5);
    expect(screen.getByText('Mar 2025 · 2 visits')).toBeInTheDocument();
    expect(screen.getAllByTestId('travel-country-item')).toHaveLength(3);
  });

  it('loose: every city stamp on one page, no headings or captions', () => {
    const open = renderPage('?album=loose');
    expect(within(screen.getByTestId('album-loose')).getAllByTestId('travel-city-item')).toHaveLength(5);
    expect(screen.queryByRole('heading')).toBeNull();
    fireEvent.click(screen.getAllByTestId('travel-city-item')[0]);
    expect(open).toHaveBeenCalledWith('p', undefined);
  });

  it('no parameter: cities under a country line, no empty slots', () => {
    renderPage('');
    expect(screen.queryByTestId('album-strip')).toBeNull();
    expect(screen.getAllByTestId('album-country')).toHaveLength(4);
    expect(screen.queryByTestId('travel-empty-slot')).toBeNull();
  });
});

describe('album way back (?albumBack)', () => {
  it('defaults to the round close; word and gesture are opt-in', () => {
    expect(getAlbumBack('')).toBe('close');
    expect(getAlbumBack('?albumBack=word')).toBe('word');
    expect(getAlbumBack('?albumback=GESTURE')).toBe('gesture');
    expect(getAlbumBack('?albumBack=chevron')).toBe('close');
  });

  const renderAlbum = (search: string) => {
    withSearch(search);
    const onClose = vi.fn();
    render(<LanguageProvider><PostmarkAlbumView moments={[]} onOpenDate={vi.fn()} cities={[]} initialTab="travel" lockTab onClose={onClose} /></LanguageProvider>);
    return onClose;
  };

  it('has no title and no pointed arrow; the close button goes back to the Map', () => {
    const onClose = renderAlbum('');
    expect(screen.queryByText('Travel stamps')).toBeNull();
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    const back = screen.getByRole('button', { name: 'Back to Map' });
    expect(back).toHaveAttribute('data-variant', 'close');
    expect(back.querySelector('[data-testid="doodle-x"]')).not.toBeNull();
    expect(back.querySelector('.lucide-chevron-left')).toBeNull();
    fireEvent.click(back);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('word: the page name alone, no arrow', () => {
    renderAlbum('?albumBack=word');
    const back = screen.getByRole('button', { name: 'Back to Map' });
    expect(back).toHaveTextContent(/^Map$/);
    expect(back.querySelector('svg')).toBeNull();
  });

  it('gesture: nothing drawn, but a keyboard button is still there', () => {
    renderAlbum('?albumBack=gesture');
    const back = screen.getByTestId('album-back');
    expect(back).toHaveClass('sr-only');
    expect(back).toHaveTextContent('Back to Map');
  });
});
