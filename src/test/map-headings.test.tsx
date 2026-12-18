import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MapView } from '@/components/views/MapView';
import type { CityWithPlaces } from '@/hooks/usePlaces';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: vi.fn().mockResolvedValue({ data: { boundaries: [] }, error: null }), from: vi.fn() } },
}));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (key: string) => key }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null, isDemo: true, authReady: true }) }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));
vi.mock('@/hooks/useDues', () => ({ useDues: () => ({ dues: [] }) }));
vi.mock('@/components/today/LifeHeatmap', () => ({ LifeHeatmap: () => null }));
vi.mock('@/components/views/LifeCalendar', () => ({ LifeCalendar: () => null }));
vi.mock('@/components/StorageImage', () => ({ StorageImage: () => null }));
vi.mock('@/hooks/useDateLocale', () => ({ useDateLocale: () => ({ formatDate: () => 'Oct 5' }) }));
vi.mock('@/components/views/LifeGlobe', () => ({ LifeGlobe: () => <div data-testid="globe" /> }));

afterEach(cleanup);

const city = (id: string, name: string, lat: number, lng: number): CityWithPlaces => ({
  id, name, country: 'Nowhere', lat, lng, totalVisits: 2,
  places: [{ id: `${id}-p`, city_id: id, cityName: name, name: `${name} Cafe`, category: 'other', lat, lng,
    visits: [{ id: `${id}-v`, place_id: `${id}-p`, moment_id: null, date: '2026-04-01', note: null, photos: [] }] }],
});
const cities = [city('a', 'Alpha', 10, 20), city('b', 'Beta', 30, 40)];

const wrapped = (ui: React.ReactNode) => render(<>{ui}</>);

describe('Map section headings share one style (handwriting, normal section size)', () => {
  // Map redesign (2026-12): the separate "Travel stamps" shelf merged into Visited cities,
  // so there is one section heading under the globe.
  it('Visited cities uses the section heading style (handwriting text-headline, regular weight)', async () => {
    wrapped(<MapView moments={[]} placesData={{ cities, loading: false }} onOpenPostmarks={vi.fn()} />);
    const visited = await screen.findByText('Visited cities');
    expect(visited.className).toContain('font-handwriting');
    // Owner (2026-12): text-title3 was too big for these subtitles.
    expect(visited.className).toContain('text-headline');
    expect(visited.className).toContain('text-foreground');
    expect(visited.className).not.toContain('text-muted-foreground');
    expect(screen.queryByText('Travel stamps')).toBeNull();
  });

  it('the city view\'s places heading uses the same style', async () => {
    wrapped(<MapView moments={[]} placesData={{ cities, loading: false }} onOpenPostmarks={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Alpha / }));
    const row = await screen.findByTestId('places-heading-row');
    const h = row.querySelector('h2')!;
    expect(h.className).toContain('font-handwriting');
    expect(h.className).toContain('text-headline');
    expect(h.className).not.toContain('text-title3');
    expect(h.className).not.toContain('text-muted-foreground');
  });
});
