import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';

const leaflet = vi.hoisted(() => ({
  markers: [] as { icon: { className: string; html: string } }[],
}));
vi.mock('leaflet/dist/leaflet.css', () => ({}));
vi.mock('leaflet', () => {
  const layer = () => ({ addTo: () => layer(), clearLayers: () => { leaflet.markers.length = 0; } });
  const L = {
    map: () => {
      const map = {
        setView: () => map, stop: () => {}, remove: () => {}, invalidateSize: () => {}, fitBounds: () => {},
        getZoom: () => 14, getSize: () => ({ x: 390, y: 400 }),
        project: (ll: { lat: number; lng: number }) => ({ ...ll, add: () => ll }),
        unproject: (p: { lat: number; lng: number }) => [p.lat, p.lng],
        panTo: () => {},
      };
      return map;
    },
    layerGroup: () => layer(),
    latLng: (lat: number, lng: number) => ({ lat, lng }),
    latLngBounds: () => ({}),
    polyline: () => layer(),
    circleMarker: () => layer(),
    divIcon: (o: { className: string; html: string }) => o,
    marker: (_ll: [number, number], o: { icon: { className: string; html: string } }) => {
      leaflet.markers.push({ icon: o.icon });
      return { on: () => {}, addTo: () => layer() };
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
vi.mock('@/components/StorageImage', () => ({ StorageImage: ({ src }: { src: string }) => <img src={src} alt="" /> }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' }, isDemo: false }) }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));

import { DayRouteSheet } from '@/components/views/DayRouteSheet';
import { format } from 'date-fns';
import type { Moment } from '@/types';

const today = new Date(2026, 3, 8, 15, 0);
const dayKey = format(today, 'yyyy-MM-dd');
function moment(id: string, hh: number, place: string, lat: number, photos?: string[]): Moment {
  const at = new Date(2026, 3, 8, hh, 0).toISOString();
  return { id, date: dayKey, text: place, createdAt: at, photos, location: { lat, lng: 20, name: place } } as unknown as Moment;
}
const moments = [
  moment('a', 9, 'Dine', 10, ['https://example.com/a.jpg']),
  moment('b', 12, 'Park', 11),
  moment('c', 15, 'Library', 12),
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(today);
  leaflet.markers.length = 0;
});

describe('Day route in the hand-journal style', () => {
  it('numbers every stop with a hand-drawn ring badge (photo or not)', async () => {
    render(<DayRouteSheet moments={moments} onClose={() => {}} />);
    await act(async () => { await Promise.resolve(); });
    expect(leaflet.markers).toHaveLength(3);
    for (const m of leaflet.markers) {
      expect(m.icon.html).toContain('data-stop-badge');
      expect(m.icon.html).toMatch(/<svg[^>]*><path d="M12 2\.6C/);
    }
    expect(leaflet.markers[0].icon.html).toContain('>1<');
    expect(leaflet.markers[2].icon.html).toContain('>3<');
  });

  it('plants one little flag on the last stop only', async () => {
    render(<DayRouteSheet moments={moments} onClose={() => {}} />);
    await act(async () => { await Promise.resolve(); });
    const flagged = leaflet.markers.map(m => m.icon.html.includes('data-stop-flag'));
    expect(flagged).toEqual([false, false, true]);
  });

  it('shows no flag when the day has a single stop', async () => {
    render(<DayRouteSheet moments={[moments[0]]} onClose={() => {}} />);
    await act(async () => { await Promise.resolve(); });
    expect(leaflet.markers.some(m => m.icon.html.includes('data-stop-flag'))).toBe(false);
  });

  it('names the day\'s places on a signboard over the map', async () => {
    render(<DayRouteSheet moments={moments} onClose={() => {}} />);
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByTestId('day-route-signboard')).toHaveTextContent('Dine · Park · +1');
  });

  it('keeps the route chrome on the accent: map pins and line follow --primary, header is the shared sheet header', async () => {
    const { container } = render(<DayRouteSheet moments={moments} onClose={() => {}} />);
    await act(async () => { await Promise.resolve(); });
    const mapEl = container.ownerDocument.querySelector('[role="dialog"] .absolute.inset-0') as HTMLElement;
    expect(mapEl.style.getPropertyValue('--globe-pin')).toBe('var(--primary)');
    expect(screen.getByRole('dialog').querySelector('h2')).toBeTruthy();
    expect(screen.getByTestId('day-route-signboard').className).not.toMatch(/rotate|border-2/);
  });

  it('draws the route as a wide, round, see-through highlighter stroke', () => {
    const css = readFileSync('src/index.css', 'utf8');
    const block = /path\.day-route-line \{([^}]*)\}/.exec(css)![1];
    expect(Number(/stroke-width:\s*([\d.]+)px/.exec(block)![1])).toBeGreaterThanOrEqual(8);
    expect(Number(/stroke-opacity:\s*([\d.]+)/.exec(block)![1])).toBeLessThan(0.6);
    expect(block).toContain('stroke-linecap: round');
  });
});
