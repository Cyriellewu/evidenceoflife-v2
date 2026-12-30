import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

const leaflet = vi.hoisted(() => ({
  lines: [] as { pts: number[][]; opts: Record<string, unknown> }[],
  dots: 0,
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
      groups = 0;
      const map = { setView: () => map, stop: () => {}, remove: () => {}, invalidateSize: () => {}, fitBounds: () => {}, getZoom: () => 10, project: () => ({ add: () => ({}) }), getSize: () => ({ y: 100 }), unproject: () => ({}), panTo: () => {} };
      return map;
    },
    layerGroup: () => layer(groups++ % 2 === 0 ? () => { leaflet.lines = []; } : () => { leaflet.dots = 0; }),
    latLng: (lat: number, lng: number) => ({ lat, lng }),
    latLngBounds: () => ({}),
    polyline: (pts: { lat: number; lng: number }[], opts: Record<string, unknown>) => {
      leaflet.lines.push({ pts: pts.map(p => [p.lat, p.lng]), opts });
      return layer();
    },
    marker: () => ({ ...layer(), on: () => {} }),
    circleMarker: () => { leaflet.dots += 1; return layer(); },
    divIcon: () => ({}),
  };
  return { default: L };
});
vi.mock('@/lib/mapBasemap', () => ({ addBasemap: () => {} }));
const routeSync = vi.hoisted(() => ({
  fetchServerRoutePoints: vi.fn().mockResolvedValue([]),
  deleteServerRouteDay: vi.fn().mockResolvedValue(true),
}));
vi.mock('@/lib/routeSync', () => ({ ...routeSync, mergeRoutePoints: (a: unknown[]) => a }));
vi.mock('@/components/StorageImage', () => ({ StorageImage: () => null }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' }, isDemo: false }) }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));

import { DayRouteSheet } from '@/components/views/DayRouteSheet';
import type { Moment } from '@/types';

// Wednesday 8 April 2026.
const today = new Date(2026, 3, 8, 15, 0);
function moment(id: string, date: string, hh: number, place: string, lat: number, lng: number): Moment {
  const [y, mo, d] = date.split('-').map(Number);
  return { id, date, text: place, createdAt: new Date(y, mo - 1, d, hh, 0).toISOString(), location: { lat, lng, name: place } } as unknown as Moment;
}
const moments = [
  moment('a', '2026-04-08', 9, 'Cafe, Reno', 39.5, -119.8),
  moment('b', '2026-04-08', 12, 'Library, Reno', 39.6, -119.8),
  moment('c', '2026-04-02', 9, 'Cafe, Reno', 39.5, -119.8),
  moment('d', '2026-04-02', 11, 'Park, Reno', 39.7, -119.7),
  moment('e', '2026-03-15', 9, 'Beach, Tahoe', 38.9, -119.9),
  moment('f', '2026-03-15', 13, 'Cabin, Tahoe', 39.0, -119.9),
];

describe('Day route sheet range view', () => {
  beforeEach(() => {
    leaflet.lines = [];
    leaflet.dots = 0;
    routeSync.fetchServerRoutePoints.mockClear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(today);
  });
  afterEach(() => { vi.useRealTimers(); });

  it('Month shows the range summary and one line per day, without fetching route points', () => {
    render(<DayRouteSheet moments={moments} onClose={() => {}} />);
    routeSync.fetchServerRoutePoints.mockClear();

    const range = screen.getByRole('tablist', { name: 'Route range' });
    expect(within(range).getByRole('tab', { name: 'Day' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(within(range).getByRole('tab', { name: 'Month' }));

    const summary = screen.getByTestId('day-route-range-summary');
    expect(summary).toHaveTextContent('3 places');
    expect(summary).toHaveTextContent('2 days out');
    expect(summary).toHaveTextContent('Cafe, Reno');
    expect(screen.getByText('April 2026')).toBeInTheDocument();
    // One line per day (Apr 2 and Apr 8), earlier fainter; the March day is not in April.
    expect(leaflet.lines.map(l => l.opts.opacity)).toHaveLength(2);
    expect(leaflet.lines[0].opts.opacity as number).toBeLessThan(leaflet.lines[1].opts.opacity as number);
    expect(leaflet.dots).toBe(3);

    // Moving between periods and ranges never reaches for the server.
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(screen.getByText('March 2026')).toBeInTheDocument();
    expect(screen.getByTestId('day-route-range-summary')).toHaveTextContent('2 places');
    fireEvent.click(within(range).getByRole('tab', { name: 'Year' }));
    expect(screen.getByTestId('day-route-range-summary')).toHaveTextContent('5 places');
    expect(routeSync.fetchServerRoutePoints).not.toHaveBeenCalled();
  });

  it('Week shows the Monday to Sunday week of the day you were on, and steps by week', () => {
    render(<DayRouteSheet moments={moments} onClose={() => {}} />);
    routeSync.fetchServerRoutePoints.mockClear();
    fireEvent.click(screen.getByRole('tab', { name: 'Week' }));
    // Wed 8 April 2026 sits in the week of Mon 6 to Sun 12 April.
    expect(screen.getByText('Apr 6 – 12')).toBeInTheDocument();
    expect(screen.getByTestId('day-route-range-summary')).toHaveTextContent('2 places');
    expect(screen.getByRole('button', { name: 'Next week' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Previous week' }));
    expect(screen.getByText('Mar 30 – Apr 5')).toBeInTheDocument();
    expect(screen.getByTestId('day-route-range-summary')).toHaveTextContent('2 places');
    expect(routeSync.fetchServerRoutePoints).not.toHaveBeenCalled();
  });

  it('cannot move past the current period, and an empty period is one quiet line', () => {
    render(<DayRouteSheet moments={moments} onClose={() => {}} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Month' }));
    expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled();
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(screen.getByText('January 2026')).toBeInTheDocument();
    expect(screen.queryByTestId('day-route-range-summary')).toBeNull();
    expect(screen.getByText('No places this month')).toBeInTheDocument();
  });

  it('goes back to the day list with the same day', () => {
    render(<DayRouteSheet moments={moments} onClose={() => {}} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Month' }));
    expect(screen.queryByTestId('day-route-stops')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Day' }));
    expect(screen.getAllByTestId('day-route-stop')).toHaveLength(2);
  });

  it('offers Day / Week / Month / Year as the slashed words: no Quarter, no glass pill, no underline, no second week strip', () => {
    render(<DayRouteSheet moments={moments} onClose={() => {}} />);
    const range = screen.getByRole('tablist', { name: 'Route range' });
    expect(within(range).getAllByRole('tab').map(t => t.textContent)).toEqual(['Day', 'Week', 'Month', 'Year']);
    expect(screen.queryByRole('tab', { name: 'Quarter' })).toBeNull();
    expect(range).toHaveTextContent('Day/Week/Month/Year');
    expect(within(range).queryByTestId('sliding-ink')).toBeNull();
    expect(range.className).not.toMatch(/glass/);
    expect(screen.queryByTestId('week-date-strip')).toBeNull();
    expect(screen.queryByTestId('day-route-week')).toBeNull();
    // The day is changed from the title's date picker.
    expect(screen.getByRole('button', { name: /Choose a day/ })).toBeInTheDocument();
  });

  it('writes each stop as a plain line, not a boxed card', () => {
    render(<DayRouteSheet moments={moments} onClose={() => {}} />);
    const stops = screen.getAllByTestId('day-route-stop');
    expect(stops).toHaveLength(2);
    for (const li of stops) {
      const btn = within(li).getByRole('button');
      expect(`${li.className} ${btn.className}`).not.toMatch(/\bborder\b|bg-card|shadow|rounded-(2xl|xl|lg|md)/);
    }
    expect(screen.getByTestId('day-route-stops').querySelector('[data-testid="washi-tape"]')).toBeNull();
  });
});
