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
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' }, isDemo: false }) }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));

import { DayRouteSheet } from '@/components/views/DayRouteSheet';

const watchPosition = vi.fn(() => 1);
const getCurrentPosition = vi.fn();

beforeEach(() => {
  leaflet.created = 0;
  leaflet.removed = 0;
  watchPosition.mockClear();
  getCurrentPosition.mockClear();
  document.body.style.pointerEvents = '';
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { watchPosition, getCurrentPosition, clearWatch: vi.fn() },
  });
});

describe('Day route sheet open/close', () => {
  it('stays interactive and leaks nothing across repeated open and close', () => {
    const onClose = vi.fn();
    for (let i = 0; i < 6; i++) {
      const { unmount } = render(<DayRouteSheet moments={[]} onClose={onClose} />);
      expect(screen.getByRole('dialog', { name: 'Day route' })).toBeInTheDocument();
      expect(leaflet.created).toBe(i + 1);
      // The sheet's own controls respond.
      // (The second week strip is gone — pm-23 — so use the period tabs.)
      fireEvent.click(screen.getByRole('tab', { name: 'Week' }));
      expect(screen.getByRole('tab', { name: 'Week' })).toHaveAttribute('aria-selected', 'true');
      fireEvent.click(screen.getByRole('button', { name: 'Close day route' }));
      expect(onClose).toHaveBeenCalledTimes(i + 1);
      unmount();
      // Every map that was made is gone, nothing is left in the page, and no
      // overlay has taken the taps from the rest of the app.
      expect(leaflet.removed).toBe(leaflet.created);
      expect(document.querySelector('[role="dialog"]')).toBeNull();
      expect(document.body.style.pointerEvents).not.toBe('none');
    }
  });

  it('closes on Escape and removes its key listener', () => {
    const onClose = vi.fn();
    const { unmount } = render(<DayRouteSheet moments={[]} onClose={onClose} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('never starts a location watch or asks for permission (that lives in Settings)', async () => {
    const { unmount } = render(<DayRouteSheet moments={[]} onClose={() => {}} />);
    await act(async () => {});
    expect(screen.queryByText('Record location while the app is open')).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(watchPosition).not.toHaveBeenCalled();
    expect(getCurrentPosition).not.toHaveBeenCalled();
    unmount();
  });

  it('titles the sheet in text-headline like the other sheets, not the page title3', () => {
    const { unmount } = render(<DayRouteSheet moments={[]} onClose={() => {}} />);
    const h = within(screen.getByRole('dialog', { name: 'Day route' })).getByRole('heading', { level: 2 });
    expect(h).toHaveClass('text-headline');
    expect(h.className).not.toMatch(/text-title[123]|font-display/);
    unmount();
  });
});
