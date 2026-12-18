import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

// Counts Leaflet maps so a sheet that doesn't tear its map down is caught.
const leaflet = vi.hoisted(() => ({
  created: 0,
  removed: 0,
  // Every polyline drawn since the last clearLayers, as [lat, lng] lists, plus its options.
  live: [] as { pts: number[][]; opts: Record<string, unknown> }[],
  drawn: 0,
}));
vi.mock('leaflet/dist/leaflet.css', () => ({}));
vi.mock('leaflet', () => {
  const layer = (onClear?: () => void) => {
    const self = { addTo: () => self, clearLayers: () => { onClear?.(); } };
    return self;
  };
  let groups = 0;
  const L = {
    map: () => {
      leaflet.created += 1;
      groups = 0;
      const map = {
        setView: () => map,
        stop: () => {},
        remove: () => { leaflet.removed += 1; },
        invalidateSize: () => {},
        fitBounds: () => {},
      };
      return map;
    },
    // The first group created per map is the route layer; the second holds markers.
    layerGroup: () => layer(groups++ % 2 === 0 ? () => { leaflet.live = []; } : undefined),
    latLng: (lat: number, lng: number) => ({ lat, lng }),
    latLngBounds: () => ({}),
    polyline: (pts: { lat: number; lng: number }[], opts: Record<string, unknown>) => {
      leaflet.live.push({ pts: pts.map(p => [p.lat, p.lng]), opts });
      leaflet.drawn += 1;
      return layer();
    },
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
  beforeEach(() => { leaflet.live = []; vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(today); });
  afterEach(() => { vi.useRealTimers(); });

  it('draws one doodle node per stop on a wavy line, earliest first', () => {
    render(<DayRouteSheet moments={moments} onClose={() => {}} />);
    const stops = screen.getAllByTestId('day-route-stop');
    expect(stops.map(s => within(s).getByText(/Dine|Park|Cozy/).textContent)).toEqual(['Dine', 'Park', 'Cozy']);
    for (const s of stops) expect(within(s).getAllByTestId('doodle-node')).toHaveLength(1);
    expect(within(screen.getByTestId('day-route-stops')).getAllByTestId('doodle-wavy-line')).toHaveLength(1);
    expect(stops[0]).toHaveTextContent('9:30');
  });

  it('draws exactly one calm line for the selected day, never other days, and none twice', () => {
    leaflet.live = [];
    const { rerender } = render(<DayRouteSheet moments={moments} onClose={() => {}} />);
    expect(leaflet.live).toHaveLength(1);
    // Today's stops sit at lat 19 (9:30), 22 (12:00), 28 (18:00): lat 10+hh. Yesterday's is lat 18.
    const lats = leaflet.live[0].pts.map(p => p[0]);
    expect(lats[0]).toBeCloseTo(19, 5);
    expect(lats[lats.length - 1]).toBeCloseTo(28, 5);
    expect(lats.some(l => Math.abs(l - 18) < 0.01)).toBe(false);
    // Thin accent ink through a CSS class, not a hardcoded bright colour.
    expect(leaflet.live[0].opts.className).toBe('day-route-line');
    expect(leaflet.live[0].opts.color).toBeUndefined();
    // Re-rendering with the same data must not stack another line.
    rerender(<DayRouteSheet moments={[...moments]} onClose={() => {}} />);
    expect(leaflet.live).toHaveLength(1);
  });

  const pickDay = (d: Date) => {
    fireEvent.click(screen.getByRole('button', { name: /Choose a day/ }));
    const grid = screen.getByRole('grid');
    fireEvent.click(within(grid).getByText(format(d, 'd'), { selector: 'button' }));
  };

  it('draws nothing for a day with a single stop and swaps lines when the day changes', () => {
    render(<DayRouteSheet moments={moments} onClose={() => {}} />);
    pickDay(subDays(today, 1));
    expect(leaflet.live).toHaveLength(0);
  });

  it('changes day from the title date picker (no second week strip) and shows that day', () => {
    render(<DayRouteSheet moments={moments} onClose={() => {}} />);
    expect(screen.queryByTestId('week-date-strip')).toBeNull();
    pickDay(subDays(today, 1));
    expect(screen.getAllByTestId('day-route-stop')).toHaveLength(1);
    expect(within(screen.getByTestId('day-route-stops')).getByText('Yesterday Cafe')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Choose a day, showing/ })).toHaveTextContent(format(subDays(today, 1), 'MMM d'));
  });

  it('does not offer a future day', () => {
    render(<DayRouteSheet moments={moments} onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Choose a day/ }));
    const grid = screen.getByRole('grid');
    const tomorrow = within(grid).getByText(format(addDays(today, 1), 'd'), { selector: 'button' });
    expect(tomorrow).toBeDisabled();
    expect(screen.getAllByTestId('day-route-stop')).toHaveLength(3);
  });
});
