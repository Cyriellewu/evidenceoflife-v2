import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';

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
    marker: () => layer(),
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
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' }, isDemo: true }) }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));

import { DayRouteSheet } from '@/components/views/DayRouteSheet';
import { DayRouteSheet } from '@/components/views/DayRouteSheet';

describe('public demo anchors "today" to its data day', () => {
  it('Day route sheet opens on the demo day, not the real date', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 15, 12));
    try {
      render(<DayRouteSheet moments={[]} onClose={() => {}} />);
      const dlg = screen.getByRole('dialog', { name: 'Day route' });
      expect(dlg.textContent).toMatch(/Apr(il)? 8/);
      expect(dlg.textContent).not.toMatch(/Dec(ember)? 15/);
    } finally {
      vi.useRealTimers();
    }
  });
});
