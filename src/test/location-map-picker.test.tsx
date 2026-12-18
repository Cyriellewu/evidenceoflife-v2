import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

let moveend: (() => void) | null = null;
let mapCenter = { lat: 51.5, lng: -0.12 };
vi.mock('leaflet', () => {
  const map = {
    setView: () => map,
    on: (ev: string, fn: () => void) => { if (ev === 'moveend') moveend = fn; },
    off: () => {},
    getCenter: () => mapCenter,
    invalidateSize: () => {},
    stop: () => {},
    remove: () => {},
  };
  return { default: { map: () => map } };
});
vi.mock('leaflet/dist/leaflet.css', () => ({}));
vi.mock('@/lib/mapBasemap', () => ({ addBasemap: vi.fn() }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));
let demo = false;
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ isDemo: demo }) }));
const reversePlace = vi.fn();
vi.mock('@/lib/geoClient', () => ({ reversePlace: (...a: unknown[]) => reversePlace(...a) }));

import { LocationMapPicker } from '@/components/LocationMapPicker';

const start = { lat: 51.5, lng: -0.12 };

function drag(to: { lat: number; lng: number }) {
  mapCenter = to;
  act(() => { moveend?.(); });
}

beforeEach(() => {
  vi.useFakeTimers();
  demo = false;
  moveend = null;
  mapCenter = start;
  reversePlace.mockReset().mockResolvedValue({ name: '10 Test Road', lat: 0, lng: 0, category: 'other' });
});
afterEach(() => vi.useRealTimers());

describe('LocationMapPicker', () => {
  it('debounces reverse geocoding to one call for a burst of centre changes', async () => {
    render(<LocationMapPicker initialCenter={start} onConfirm={vi.fn()} onCancel={vi.fn()} />);
    drag({ lat: 51.51, lng: -0.11 });
    drag({ lat: 51.52, lng: -0.1 });
    drag({ lat: 51.53, lng: -0.09 });
    expect(reversePlace).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    expect(reversePlace).toHaveBeenCalledTimes(1);
    expect(reversePlace.mock.calls[0][0]).toMatchObject({ lat: 51.53, lng: -0.09 });
    expect((screen.getByLabelText('Place name') as HTMLInputElement).value).toBe('10 Test Road');
  });

  it('saves the centre with the edited name', async () => {
    const onConfirm = vi.fn();
    render(<LocationMapPicker initialCenter={start} onConfirm={onConfirm} onCancel={vi.fn()} />);
    drag({ lat: 51.6, lng: -0.2 });
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    fireEvent.change(screen.getByLabelText('Place name'), { target: { value: 'Home' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use this place' }));
    expect(onConfirm).toHaveBeenCalledWith({ name: 'Home', lat: 51.6, lng: -0.2 });
  });

  it('cancel closes without saving', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<LocationMapPicker initialCenter={start} onConfirm={onConfirm} onCancel={onCancel} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('demo mode shows coordinates and never fetches', async () => {
    demo = true;
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(<LocationMapPicker initialCenter={start} onConfirm={vi.fn()} onCancel={vi.fn()} />);
    drag({ lat: 40.7, lng: -74 });
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(reversePlace).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId('location-map-label').textContent).toBe('40.7°N 74.0°W');
    fetchSpy.mockRestore();
  });
});
