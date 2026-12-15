import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
const layers: Array<Record<string, unknown>> = [];
const sources = new Map<string, unknown[]>();
const labels: string[] = [];
const jumps: Array<{ lng: number; lat: number }> = [];
let removed = 0;

class FakeMap {
  private styleLoad: Array<() => void> = [];
  private interactions: Array<(e: unknown) => void> = [];
  constructor() { setTimeout(() => this.styleLoad.forEach((f) => f()), 0); }
  touchZoomRotate = { disableRotation() {} };
  addControl() {}
  getCanvas() { return { style: {} }; }
  getZoom() { return 1; }
  getCenter() { return { lng: 0, lat: 0 }; }
  isStyleLoaded() { return true; }
  isMoving() { return false; }
  getStyle() { return { layers: [] }; }
  setProjection() {}
  setSky() {}
  setLayoutProperty() {}
  setPaintProperty() {}
  getSource(id: string) { return sources.has(id) ? { setData: (d: { features: unknown[] }) => sources.set(id, d.features) } : undefined; }
  addSource(id: string) { sources.set(id, []); }
  removeSource(id: string) { sources.delete(id); }
  getLayer(id: string) { return layers.find((l) => l.id === id); }
  addLayer(l: Record<string, unknown>) { layers.push(l); }
  removeLayer(id: string) { const i = layers.findIndex((l) => l.id === id); if (i >= 0) layers.splice(i, 1); }
  hasImage() { return false; }
  removeImage() {}
  addImage() {}
  on(type: string, a: unknown) { if (type === 'style.load') this.styleLoad.push(a as () => void); }
  once() {}
  queryRenderedFeatures() { return []; }
  flyTo() {}
  easeTo() {}
  jumpTo(o: { center: [number, number] }) { jumps.push({ lng: o.center[0], lat: o.center[1] }); }
  fitBounds() {}
  resize() {}
  remove() { removed++; }
}
class FakeMarker {
  el = document.createElement('div');
  getElement() { return this.el; }
  setLngLat() { return this; }
  addTo() { labels.push(this.el.textContent ?? ''); return this; }
  remove() {}
}
vi.mock('maplibre-gl', () => ({
  default: {
    Map: FakeMap,
    Marker: FakeMarker,
    AttributionControl: class {},
    Popup: class { setLngLat() { return this; } setDOMContent() { return this; } addTo() { return this; } remove() {} isOpen() { return false; } },
    LngLatBounds: class { extend() {} },
  },
}));
vi.mock('maplibre-gl/dist/maplibre-gl.css', () => ({}));
vi.mock('@/lib/mapBasemap', async (orig) => ({ ...(await orig<typeof import('@/lib/mapBasemap')>()), webglAvailable: () => true }));
vi.mock('@/lib/doodlePin', async (orig) => ({ ...(await orig<typeof import('@/lib/doodlePin')>()), doodlePinImage: vi.fn(async () => ({}) as HTMLImageElement) }));
vi.mock('@/lib/doodlePlane', () => ({ doodlePlaneImage: vi.fn(async () => ({}) as HTMLImageElement) }));

import { LifeGlobe } from '@/components/views/LifeGlobe';

const journey = [
  { cityName: 'Seattle', lat: 47.6, lng: -122.3, firstAt: '2026-03-02' },
  { cityName: 'Tokyo', lat: 35.7, lng: 139.7, firstAt: '2026-05-10' },
  { cityName: 'Paris', lat: 48.9, lng: 2.35, firstAt: '2026-08-01' },
];
const cities = [{ cityName: 'Seattle', centerLat: 47.6, centerLng: -122.3, totalVisits: 3, places: [{ name: 'a', lat: 47.6, lng: -122.3 }] } as never];

let rafQueue: Array<[number, FrameRequestCallback]> = [];
let rafId = 0;
let clock = 1000;
const cancelled = new Set<number>();
/** Run frames of 50 ms until `until()` holds (or 600 frames). */
function runFrames(until: () => boolean = () => false) {
  for (let i = 0; i < 600 && !until(); i++) {
    const batch = rafQueue; rafQueue = [];
    clock += 50;
    act(() => { for (const [id, cb] of batch) if (!cancelled.has(id)) cb(clock); });
    if (batch.length === 0) break;
  }
}
function renderGlobe(extra: Partial<React.ComponentProps<typeof LifeGlobe>> = {}) {
  return render(<LifeGlobe cities={cities} boundaries={new Map()} maxVisits={3} focus={null as never} lang="en" onEnterCity={() => {}} onFail={() => {}} journey={journey} {...extra} />);
}

describe('Life globe journey', () => {
  beforeEach(() => {
    layers.length = 0; sources.clear(); labels.length = 0; jumps.length = 0; removed = 0; rafQueue = []; cancelled.clear(); clock = 1000;
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { rafQueue.push([++rafId, cb]); return rafId; });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => { cancelled.add(id); });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} }); });

  it('has no replay button without a journey of 2+ cities', () => {
    renderGlobe({ journey: [journey[0]] });
    expect(screen.queryByRole('button', { name: 'Replay journey' })).toBeNull();
  });

  it('puts the replay button in its own row under the globe (never over it) and has no shuffle button', () => {
    renderGlobe();
    const globe = screen.getByRole('img', { name: 'Life Map globe' });
    const replay = screen.getByRole('button', { name: 'Replay journey' });
    expect(globe.contains(replay)).toBe(false);
    expect(replay.className).not.toContain('absolute');
    expect(replay.closest('[data-testid="globe-journey-row"]')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Random memory' })).toBeNull();
  });

  it('flies the plane city to city, labels each arrival, and cleans up when done', async () => {
    renderGlobe();
    await waitFor(() => expect(layers.some((l) => l.id === 'life-clusters-dot')).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Replay journey' }));
    await waitFor(() => expect(layers.some((l) => l.id === 'life-journey-plane-icon')).toBe(true));
    expect(layers.find((l) => l.id === 'life-journey-arc-line')!.type).toBe('line');
    expect(screen.getByRole('button', { name: 'Stop journey' })).toBeTruthy();
    runFrames(() => screen.queryByRole('button', { name: 'Replay journey' }) !== null);
    expect(labels).toContain('Mar 2026 · Seattle');
    expect(labels).toContain('May 2026 · Tokyo');
    expect(labels).toContain('Aug 2026 · Paris');
    expect(labels.indexOf('May 2026 · Tokyo')).toBeLessThan(labels.indexOf('Aug 2026 · Paris'));
    expect(jumps.length).toBeGreaterThan(20); // the camera follows the plane
    // Back to the normal globe: journey layers and sources are gone, idle pins stay.
    expect(layers.map((l) => l.id).sort()).toEqual(['life-boundaries-fill', 'life-clusters-dot', 'life-clusters-hit']);
    expect(sources.has('life-journey-arc')).toBe(false);
    expect(sources.has('life-journey-plane')).toBe(false);
    expect(screen.getByRole('button', { name: 'Replay journey' })).toBeTruthy();
  });

  it('stops on a touch of the globe or on the button, and removes its layers', async () => {
    renderGlobe();
    await waitFor(() => expect(layers.some((l) => l.id === 'life-clusters-dot')).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Replay journey' }));
    await waitFor(() => expect(layers.some((l) => l.id === 'life-journey-plane-icon')).toBe(true));
    runFrames(() => jumps.length > 3);
    fireEvent.touchStart(screen.getByRole('img', { name: 'Life Map globe' }));
    expect(screen.getByRole('button', { name: 'Replay journey' })).toBeTruthy();
    expect(layers.some((l) => String(l.id).startsWith('life-journey'))).toBe(false);
    const n = jumps.length;
    runFrames();
    expect(jumps.length).toBe(n); // no more camera moves

    fireEvent.click(screen.getByRole('button', { name: 'Replay journey' }));
    await waitFor(() => expect(layers.some((l) => l.id === 'life-journey-arc-line')).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Stop journey' }));
    expect(sources.has('life-journey-arc')).toBe(false);
  });

  it('cancels its animation frame on unmount (no leaks)', async () => {
    const { unmount } = renderGlobe();
    await waitFor(() => expect(layers.some((l) => l.id === 'life-clusters-dot')).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Replay journey' }));
    await waitFor(() => expect(layers.some((l) => l.id === 'life-journey-plane-icon')).toBe(true));
    runFrames(() => jumps.length > 1);
    const pending = rafQueue.map(([id]) => id);
    expect(pending.length).toBeGreaterThan(0);
    unmount();
    expect(pending.every((id) => cancelled.has(id))).toBe(true);
    expect(removed).toBe(1);
  });

  it('under reduced motion the button draws the route statically, with no flight', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), addEventListener() {}, removeEventListener() {}, media: q }));
    renderGlobe();
    await waitFor(() => expect(layers.some((l) => l.id === 'life-clusters-dot')).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Replay journey' }));
    await waitFor(() => expect((sources.get('life-journey-arc') ?? []).length).toBe(2));
    expect(rafQueue.length).toBe(0);
    expect(jumps.length).toBe(0);
  });

  it('localizes the replay button', () => {
    renderGlobe({ lang: 'zh' });
    expect(screen.getByRole('button', { name: '回放旅程' })).toBeTruthy();
  });
});
