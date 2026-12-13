import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

// Counts Leaflet maps so a sheet that doesn't tear its map down is caught.
const leaflet = vi.hoisted(() => ({ created: 0, removed: 0 }));
vi.mock('leaflet/dist/leaflet.css', () => ({}));
vi.mock('leaflet', () => {
  const layer = () => ({ addTo: () => layer(), clearLayers: () => {} });
  const L = {
    map: () => {
      leaflet.created += 1;
      const map = {
        setView: () => map,
        stop: () => {},
        remove: () => { leaflet.removed += 1; },
        invalidateSize: () => {},
        fitBounds: () => {},
      };
      return map;
    },
    layerGroup: () => layer(),
    latLng: (lat: number, lng: number) => ({ lat, lng }),
    latLngBounds: () => ({}),
    polyline: () => layer(),
    marker: () => ({ ...layer(), on: () => {} }),
    circleMarker: () => layer(),
    divIcon: () => ({}),
  };
  return { default: L };
});
vi.mock('@/lib/mapBasemap', () => ({ addBasemap: () => {}, LIFE_MAP_COLOR: '#e8825a' }));
vi.mock('@/lib/routeSync', () => ({
  fetchServerRoutePoints: vi.fn().mockResolvedValue([]),
  deleteServerRouteDay: vi.fn().mockResolvedValue(true),
  mergeRoutePoints: (a: unknown[]) => a,
}));
vi.mock('@/components/StorageImage', () => ({ StorageImage: () => null }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' }, isDemo: false }) }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));

import { DayRouteSheet } from '@/components/views/DayRouteSheet';

import { format, addDays, subDays } from 'date-fns';
import type { Moment } from '@/types';

// Wednesday, so the week strip holds both the day before and the day after.
const today = new Date(2026, 3, 8, 15, 0);
const key = (d: Date) => format(d, 'yyyy-MM-dd');
function moment(id: string, d: Date, hh: number, mm: number, place: string, text: string): Moment {
  const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hh, mm).toISOString();
  return { id, date: key(d), text, createdAt: at, location: { lat: 10 + hh, lng: 20 + hh, name: place } } as unknown as Moment;
}
// Deliberately out of order: the sheet must list stops earliest first.
const moments = [
  moment('c', today, 18, 0, 'Cozy', 'tea'),
  moment('a', today, 9, 30, 'Dine', 'breakfast'),
  moment('b', today, 12, 0, 'Park', 'walk'),
  moment('y', subDays(today, 1), 8, 0, 'Yesterday Cafe', 'coffee'),
];

describe('Day route sheet doodle route and date switcher', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(today); });
  afterEach(() => { vi.useRealTimers(); });

  it('draws one doodle node per stop on a wavy line, earliest first', () => {
    render(<DayRouteSheet moments={moments} onClose={() => {}} />);
    const stops = screen.getAllByTestId('day-route-stop');
    expect(stops.map(s => within(s).getByText(/Dine|Park|Cozy/).textContent)).toEqual(['Dine', 'Park', 'Cozy']);
    for (const s of stops) expect(within(s).getAllByTestId('doodle-node')).toHaveLength(1);
    expect(within(screen.getByTestId('day-route-stops')).getAllByTestId('doodle-wavy-line')).toHaveLength(1);
    expect(stops[0]).toHaveTextContent('9:30');
  });

  it('circles the selected day in the week strip and switches days on tap', () => {
    render(<DayRouteSheet moments={moments} onClose={() => {}} />);
    const strip = screen.getByTestId('week-date-strip');
    expect(within(strip).getAllByTestId('doodle-circle')).toHaveLength(1);
    const yesterday = subDays(today, 1);
    fireEvent.click(within(strip).getByText(format(yesterday, 'd')));
    expect(screen.getAllByTestId('day-route-stop')).toHaveLength(1);
    expect(screen.getByText('Yesterday Cafe')).toBeInTheDocument();
    expect(within(strip).getAllByTestId('doodle-circle')).toHaveLength(1);
    expect(within(strip).getAllByTestId('doodle-circle')[0].parentElement).toHaveTextContent(format(yesterday, 'd'));
  });

  it('does not move to a future day', () => {
    render(<DayRouteSheet moments={moments} onClose={() => {}} />);
    const strip = screen.getByTestId('week-date-strip');
    fireEvent.click(within(strip).getByText(format(addDays(today, 1), 'd')));
    expect(screen.getAllByTestId('day-route-stop')).toHaveLength(3);
  });
});
