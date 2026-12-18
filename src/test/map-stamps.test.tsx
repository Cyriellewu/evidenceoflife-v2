import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TravelStampStrip } from '@/components/TravelStampStrip';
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

const strip = (props: Partial<React.ComponentProps<typeof TravelStampStrip>> = {}) =>
  render(<TravelStampStrip cities={cities} onSeeAll={vi.fn()} limit={8} {...props} />);

describe('Map section headings are the normal section size, not oversized', () => {
  it('Travel stamps and Visited cities use handwriting at text-headline, regular weight', async () => {
    render(<MapView moments={[]} placesData={{ cities, loading: false }} onOpenPostmarks={vi.fn()} />);
    const stamps = (await screen.findByTestId('travel-strip')).querySelector('h3')!;
    const visited = screen.getByText('Visited cities');
    for (const h of [stamps, visited]) {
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
    const name = within(row).getByText('San Francisco de Quito');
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

  it('style a: a perforated stamp with a postmark ring carrying the city and month', () => {
    strip();
    const stamps = screen.getAllByTestId('collectible-stamp');
    expect(stamps).toHaveLength(2);
    expect(stamps[0].getAttribute('data-stamp-style')).toBe('a');
    expect(stamps[0].querySelector('[data-part="perforation"]')).not.toBeNull();
    const ring = stamps[0].querySelector('[data-part="postmark"]')!;
    expect(ring).not.toBeNull();
    // Newest first: Quito; the ring carries its name and the month.
    expect(ring.textContent).toContain('San Francisco de Quito');
    expect(ring.textContent).toContain('Apr');
  });

  it.each(['b', 'c'] as const)('style %s renders its own look with an ink mark', (s) => {
    window.history.replaceState(null, '', `/?stampStyle=${s}`);
    strip();
    const stamp = screen.getAllByTestId('collectible-stamp')[0];
    expect(stamp.getAttribute('data-stamp-style')).toBe(s);
    expect(stamp.querySelector('[data-part="postmark"]')).not.toBeNull();
  });

  it('leaves faint empty slots after the collected stamps, hidden from screen readers', () => {
    strip();
    const slots = screen.getAllByTestId('travel-strip-slot');
    expect(slots.length).toBeGreaterThanOrEqual(1);
    for (const s of slots) expect(s.getAttribute('aria-hidden')).toBe('true');
    // A real count next to the heading, no invented total.
    expect(screen.getByTestId('travel-strip-count').textContent).toBe('travel.cityMany');
  });

  it('the newest stamp is stamped in when the strip opens', () => {
    strip();
    const [first, second] = screen.getAllByTestId('collectible-stamp');
    expect(first.getAttribute('data-landing')).toBe('true');
    expect(second.getAttribute('data-landing')).toBeNull();
  });

  it('prefers-reduced-motion: no stamping animation and no flip transition', () => {
    setReduced(true);
    strip();
    const first = screen.getAllByTestId('collectible-stamp')[0];
    expect(first.getAttribute('data-landing')).toBeNull();
    expect(screen.getAllByTestId('travel-strip-item')[0].getAttribute('data-motion')).toBe('off');
  });

  it('tapping a stamp turns it over to show the city, its dates and visit count; tapping the back opens the city', () => {
    const onOpenCity = vi.fn();
    strip({ onOpenCity });
    const btn = screen.getAllByTestId('travel-strip-item')[0];
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    act(() => { fireEvent.click(btn); });
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    const back = within(btn.parentElement!).getByTestId('stamp-back');
    expect(back.textContent).toContain('San Francisco de Quito');
    expect(back.textContent).toContain('3 map.visits');
    expect(back.textContent).toMatch(/Apr 2026/);
    // Turning it over stays on the shelf; the back is the way into the city.
    expect(onOpenCity).not.toHaveBeenCalled();
    act(() => { fireEvent.click(btn); });
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    expect(onOpenCity).toHaveBeenCalledWith('b', { name: 'San Francisco de Quito', lat: -0.2, lng: -78.5 });
  });
});
