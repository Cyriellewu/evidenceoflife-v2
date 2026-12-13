import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, act } from '@testing-library/react';

// Records every marker the sheet puts on the map so tests can tap them.
const leaflet = vi.hoisted(() => ({
  markers: [] as { latlng: [number, number]; icon: { className: string; html: string }; click?: () => void }[],
  panTo: [] as [number, number][],
}));
vi.mock('leaflet/dist/leaflet.css', () => ({}));
vi.mock('leaflet', () => {
  const layer = () => ({
    addTo: () => layer(),
    clearLayers: () => { leaflet.markers.length = 0; },
  });
  const L = {
    map: () => {
      const map = {
        setView: () => map, stop: () => {}, remove: () => {}, invalidateSize: () => {}, fitBounds: () => {},
        getZoom: () => 14, getSize: () => ({ x: 390, y: 400 }),
        project: (ll: { lat: number; lng: number }) => ({ ...ll, add: () => ll }),
        unproject: (p: { lat: number; lng: number }) => [p.lat, p.lng],
        panTo: (ll: [number, number]) => { leaflet.panTo.push(ll); },
      };
      return map;
    },
    layerGroup: () => layer(),
    latLng: (lat: number, lng: number) => ({ lat, lng }),
    latLngBounds: () => ({}),
    polyline: () => layer(),
    circleMarker: () => layer(),
    divIcon: (o: { className: string; html: string }) => o,
    marker: (latlng: [number, number], o: { icon: { className: string; html: string } }) => {
      const m = { latlng, icon: o.icon, click: undefined as undefined | (() => void) };
      leaflet.markers.push(m);
      return { on: (_e: string, fn: () => void) => { m.click = fn; }, addTo: () => layer() };
    },
  };
  return { default: L };
});
vi.mock('@/lib/mapBasemap', () => ({ addBasemap: () => {}, LIFE_MAP_COLOR: '#e8825a' }));
vi.mock('@/lib/routeSync', () => ({
  fetchServerRoutePoints: vi.fn().mockResolvedValue([]),
  deleteServerRouteDay: vi.fn().mockResolvedValue(true),
  mergeRoutePoints: (a: unknown[]) => a,
}));
vi.mock('@/lib/momentPhotos', () => ({ resolveMomentPhotoUrl: async (p: string) => p }));
vi.mock('@/components/StorageImage', () => ({ StorageImage: ({ src }: { src: string }) => <img data-testid="stop-photo" src={src} alt="" /> }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' }, isDemo: false }) }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));

import { DayRouteSheet } from '@/components/views/DayRouteSheet';
import { format } from 'date-fns';
import type { Moment } from '@/types';

const today = new Date(2026, 3, 8, 15, 0);
const dayKey = format(today, 'yyyy-MM-dd');
function moment(id: string, hh: number, place: string, text: string, lat: number, photos?: string[]): Moment {
  const at = new Date(2026, 3, 8, hh, 0).toISOString();
  return { id, date: dayKey, text, createdAt: at, photos, location: { lat, lng: 20, name: place } } as unknown as Moment;
}
const moments = [
  moment('a', 9, 'Dine', 'breakfast with a long note\n---DETAIL---\nthe eggs were great', 10, ['https://example.com/a.jpg']),
  moment('b', 12, 'Park', 'walk by the lake', 11),
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(today);
  leaflet.markers.length = 0;
  leaflet.panTo.length = 0;
});

describe('Day route stop markers and detail card', () => {
  it('uses a photo marker for a stop with a photo and a doodle pin for one without', async () => {
    render(<DayRouteSheet moments={moments} onClose={() => {}} />);
    await act(async () => { await Promise.resolve(); });
    const photo = leaflet.markers.filter(m => m.icon.className === 'map-photo-icon');
    const doodle = leaflet.markers.filter(m => m.icon.className === 'map-doodle-icon');
    expect(photo).toHaveLength(1);
    expect(photo[0].icon.html).toContain('https://example.com/a.jpg');
    expect(photo[0].icon.html).toContain('>1<'); // number badge
    expect(doodle).toHaveLength(1);
    expect(doodle[0].icon.html).toContain('>2<');
  });

  it('tapping a marker opens the detail card with the full text and highlights its row', async () => {
    render(<DayRouteSheet moments={moments} onClose={() => {}} />);
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByTestId('day-route-stop-card')).toBeNull();
    act(() => { leaflet.markers.find(m => m.icon.className === 'map-photo-icon')!.click!(); });
    const card = screen.getByTestId('day-route-stop-card');
    expect(within(card).getByText('Dine')).toBeInTheDocument();
    expect(within(card).getByText('breakfast with a long note')).toBeInTheDocument();
    expect(within(card).getByText('the eggs were great')).toBeInTheDocument();
    expect(within(card).getByTestId('stop-photo')).toHaveAttribute('src', 'https://example.com/a.jpg');
    const rows = screen.getAllByTestId('day-route-stop');
    expect(rows[0]).toHaveAttribute('data-selected', 'true');
    expect(rows[1]).not.toHaveAttribute('data-selected');
  });

  it('tapping a row opens the same card and pans to that stop', async () => {
    render(<DayRouteSheet moments={moments} onClose={() => {}} />);
    await act(async () => { await Promise.resolve(); });
    fireEvent.click(within(screen.getAllByTestId('day-route-stop')[1]).getByRole('button'));
    const card = screen.getByTestId('day-route-stop-card');
    expect(within(card).getByText('Park')).toBeInTheDocument();
    expect(within(card).getByText('walk by the lake')).toBeInTheDocument();
    expect(leaflet.panTo.at(-1)).toEqual([11, 20]);
    fireEvent.click(within(card).getByRole('button', { name: 'Close' }));
    expect(screen.queryByTestId('day-route-stop-card')).toBeNull();
  });
});
