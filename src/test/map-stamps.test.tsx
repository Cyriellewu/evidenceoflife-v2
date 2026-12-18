import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MapView } from '@/components/views/MapView';
import { getStampStyle } from '@/lib/stampStyle';
import type { CityWithPlaces } from '@/hooks/usePlaces';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: vi.fn().mockResolvedValue({ data: { boundaries: [] }, error: null }) } },
}));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (key: string) => key }) }));
vi.mock('@/hooks/useDateLocale', () => ({ useDateLocale: () => ({ formatDate: (_d: Date, f: string) => (f === 'yyyy' ? '2026' : 'Apr') }) }));
vi.mock('@/components/views/LifeGlobe', () => ({ LifeGlobe: () => <div data-testid="globe" /> }));

const visit = (id: string, date: string) => ({ id, place_id: 'p', moment_id: null, date, note: null, photos: [] });
const city = (id: string, name: string, dates: string[], lat = 10, lng = 20): CityWithPlaces => ({
  id, name, country: 'Nowhere', lat, lng, totalVisits: dates.length,
  places: [{ id: `${id}-p`, city_id: id, cityName: name, name: `${name} Cafe`, category: 'other', lat, lng,
    visits: dates.map((d, i) => visit(`${id}-${i}`, d)) }],
});
const cities = [city('a', 'Alpha', ['2025-03-01']), city('b', 'San Francisco de Quito', ['2026-04-02', '2026-04-08', '2026-05-01'], -0.2, -78.5)];

const setReduced = (reduce: boolean) => {
  window.matchMedia = ((query: string) => ({
    matches: reduce && query.includes('reduce'), media: query, onchange: null,
    addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
};

afterEach(() => { cleanup(); setReduced(false); window.history.replaceState(null, '', '/'); });

describe('Map section headings are the normal section size, not oversized', () => {
  // Map redesign (2026-12): the stamp shelf merged into Visited cities, one heading left.
  it('Visited cities uses handwriting at text-headline, regular weight', async () => {
    render(<MapView moments={[]} placesData={{ cities, loading: false }} onOpenPostmarks={vi.fn()} />);
    const visited = await screen.findByText('Visited cities');
    for (const h of [visited]) {
      expect(h.className).toContain('font-handwriting');
      expect(h.className).toContain('text-headline');
      expect(h.className).toContain('font-normal');
      expect(h.className).not.toContain('text-title3');
      expect(h.className).not.toMatch(/text-\[\d+px\]|uppercase/);
    }
  });

  it('city rows: the name is a serif line that wraps (never truncated), the meta is smaller and muted', async () => {
    render(<MapView moments={[]} placesData={{ cities, loading: false }} onOpenPostmarks={vi.fn()} />);
    const row = await screen.findByRole('button', { name: /^San Francisco de Quito —/ });
    // The stamp beside it also prints the name (aria-hidden art), so look for the written line.
    const name = within(row).getByText('San Francisco de Quito', { selector: 'p' });
    expect(name.className).toContain('font-serif');
    expect(name.className).toContain('text-subhead');
    expect(name.className).not.toContain('truncate');
    expect(within(row).getByTestId('city-card-meta').className).toContain('text-caption');
  });
});

describe('Collectible travel stamps', () => {
  it('?stampStyle picks a, b or c and defaults to a', () => {
    expect(getStampStyle('')).toBe('a');
    expect(getStampStyle('?stampStyle=b')).toBe('b');
    expect(getStampStyle('?x=1&stampStyle=C')).toBe('c');
    expect(getStampStyle('?stampStyle=zzz')).toBe('a');
  });
  // The stamp looks, press-in and reduced motion are covered in map-redesign.test.tsx
  // (the shelf, its empty slots and the flip were removed with the redesign).
});
