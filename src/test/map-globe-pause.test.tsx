import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MapView } from '@/components/views/MapView';
import type { CityWithPlaces } from '@/hooks/usePlaces';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: vi.fn().mockResolvedValue({ data: { boundaries: [] }, error: null }) } },
}));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (key: string) => key }) }));
vi.mock('@/hooks/useDateLocale', () => ({ useDateLocale: () => ({ formatDate: () => 'Oct 5' }) }));

const globeProps: Array<{ autoSpin?: boolean }> = [];
vi.mock('@/components/views/LifeGlobe', () => ({
  LifeGlobe: (props: { autoSpin?: boolean }) => { globeProps.push(props); return <div data-testid="globe" />; },
}));
let closeSheet: () => void = () => {};
vi.mock('@/components/views/DayRouteSheet', () => ({
  DayRouteSheet: ({ onClose }: { onClose: () => void }) => { closeSheet = onClose; return <div role="dialog" aria-label="Day route" />; },
}));

const city: CityWithPlaces = {
  id: 'nyc', name: 'New York', country: 'US', lat: 40.8075, lng: -73.9626, totalVisits: 1,
  places: [{ id: 'a', city_id: 'nyc', cityName: 'New York', name: 'Butler Library', category: 'other', lat: 40.8069, lng: -73.9638,
    visits: [{ id: 'v', place_id: 'a', moment_id: null, date: '2026-04-01', note: null, photos: [] }] }],
};

describe('Map world globe', () => {
  it('stops the idle spin while the Day route sheet covers it, and resumes after', async () => {
    render(<MapView moments={[]} placesData={{ cities: [city], loading: false }} />);
    await screen.findByTestId('globe');
    expect(globeProps.at(-1)?.autoSpin).not.toBe(false);

    fireEvent.click(screen.getAllByRole('button', { name: /Day route/ })[0]);
    await screen.findByRole('dialog', { name: 'Day route' });
    expect(globeProps.at(-1)?.autoSpin).toBe(false);

    act(() => closeSheet());
    expect(screen.queryByRole('dialog', { name: 'Day route' })).toBeNull();
    expect(globeProps.at(-1)?.autoSpin).toBe(true);
  });
});
