import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { PlaceChipPicker, buildPlaceOptions } from '@/components/PlaceChipPicker';
import type { CityWithPlaces } from '@/hooks/usePlaces';

const cities: CityWithPlaces[] = [{
  id: 'c1', name: 'Testville', country: null, lat: 1, lng: 1, totalVisits: 2,
  places: [
    { id: 'p1', city_id: 'c1', name: 'Blue Cafe', category: 'coffee', lat: 1.1, lng: 1.1, cityName: 'Testville', visits: [] },
    { id: 'p2', city_id: 'c1', name: 'Green Park', category: 'park', lat: 1.2, lng: 1.2, cityName: 'Testville',
      visits: [{ id: 'v1', place_id: 'p2', moment_id: null, date: '2026-01-01', note: null, photos: [] }] },
  ],
}];
const moments = [{ createdAt: '2026-01-02', location: { name: 'Corner Shop', lat: 2, lng: 2, category: 'grocery' as const } }];

function setup() {
  const onSelect = vi.fn(); const onClear = vi.fn(); const onSearchNew = vi.fn(); const onViewOnMap = vi.fn();
  render(
    <PlaceChipPicker current={{ name: 'Blue Cafe', lat: 1.1, lng: 1.1 }} options={buildPlaceOptions(cities, moments)}
      lang="en" onSelect={onSelect} onClear={onClear} onSearchNew={onSearchNew} onViewOnMap={onViewOnMap}>
      <button type="button">Blue Cafe chip</button>
    </PlaceChipPicker>,
  );
  return { onSelect, onClear, onSearchNew, onViewOnMap };
}

describe('PlaceChipPicker', () => {
  it('lists saved places before recent moment places, deduped', () => {
    expect(buildPlaceOptions(cities, moments).map(p => p.name)).toEqual(['Green Park', 'Blue Cafe', 'Corner Shop']);
  });

  it('opens inline, filters, selects, and never navigates', async () => {
    const { onSelect, onViewOnMap } = setup();
    expect(screen.queryByRole('searchbox')).toBeNull();
    fireEvent.click(screen.getByText('Blue Cafe chip'));
    const box = await screen.findByRole('searchbox');
    expect(screen.getAllByRole('option')).toHaveLength(3);
    fireEvent.change(box, { target: { value: 'corner' } });
    const opts = screen.getAllByRole('option');
    expect(opts).toHaveLength(1);
    fireEvent.click(within(opts[0]).getByText('Corner Shop'));
    expect(onSelect).toHaveBeenCalledWith({ name: 'Corner Shop', lat: 2, lng: 2, category: 'grocery' });
    expect(onViewOnMap).not.toHaveBeenCalled();
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('clears the place and offers search/map as secondary rows', async () => {
    const { onClear, onSearchNew, onViewOnMap } = setup();
    fireEvent.click(screen.getByText('Blue Cafe chip'));
    fireEvent.click(await screen.findByText('Clear place'));
    expect(onClear).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Blue Cafe chip'));
    fireEvent.click(await screen.findByText('Search for another place'));
    expect(onSearchNew).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Blue Cafe chip'));
    fireEvent.click(await screen.findByText('View on map'));
    expect(onViewOnMap).toHaveBeenCalledTimes(1);
  });
});
