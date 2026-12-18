import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
const layers: Array<Record<string, unknown>> = [];
const sources = new Map<string, unknown[]>();
const labels: string[] = [];
const jumps: Array<{ lng: number; lat: number }> = [];
const jumpZooms: number[] = [];
let removed = 0;
const projections: string[] = [];
const eases: Array<{ zoom?: number }> = [];
let ctorZoom: number | undefined;

class FakeMap {
  private styleLoad: Array<() => void> = [];
  private interactions: Array<(e: unknown) => void> = [];
  constructor(o: { zoom?: number }) { ctorZoom = o.zoom; setTimeout(() => this.styleLoad.forEach((f) => f()), 0); }
  touchZoomRotate = { disableRotation() {} };
  addControl() {}
  getCanvas() { return { style: {} }; }
  getZoom() { return 1; }
  getCenter() { return { lng: 0, lat: 0 }; }
  isStyleLoaded() { return true; }
  isMoving() { return false; }
  getStyle() { return { layers: [] }; }
  setProjection(p: { type: string }) { projections.push(p.type); }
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
  easeTo(o: { zoom?: number }) { eases.push({ zoom: o.zoom }); }
  jumpTo(o: { center?: [number, number]; zoom?: number }) { if (o.center) jumps.push({ lng: o.center[0], lat: o.center[1] }); if (o.zoom !== undefined) jumpZooms.push(o.zoom); }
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

import { JOURNEY_MAX_CAMERA_LAT, LifeGlobe } from '@/components/views/LifeGlobe';
import { GLOBE_SPHERE_FILL } from '@/lib/lifeGlobe';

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
/** A 360x320 frame (phone world view): the sphere fits the 320 side. */
const FRAME = { width: 360, height: 320 };
const fitZoom = (side: number) => Math.log2((Math.PI * side * GLOBE_SPHERE_FILL) / 512);
function renderGlobe(extra: Partial<React.ComponentProps<typeof LifeGlobe>> = {}) {
  return render(<LifeGlobe cities={cities} boundaries={new Map()} maxVisits={3} focus={null as never} lang="en" onEnterCity={() => {}} onFail={() => {}} journey={journey} {...extra} />);
}

describe('Life globe journey', () => {
  beforeEach(() => {
    layers.length = 0; sources.clear(); labels.length = 0; jumps.length = 0; jumpZooms.length = 0; projections.length = 0; eases.length = 0; ctorZoom = undefined; removed = 0; rafQueue = []; cancelled.clear(); clock = 1000;
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { rafQueue.push([++rafId, cb]); return rafId; });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => { cancelled.add(id); });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} }); });

  it('has no replay button without a journey of 2+ cities', () => {
    renderGlobe({ journey: [journey[0]] });
    expect(screen.queryByRole('button', { name: 'Replay journey' })).toBeNull();
  });

  it('overlays a small corner replay button so the globe keeps the full frame height (no row, no shuffle)', () => {
    renderGlobe();
    const globe = screen.getByRole('img', { name: 'Life Map globe' });
    const replay = screen.getByRole('button', { name: 'Replay journey' });
    expect(globe.contains(replay)).toBe(false);
    // The globe container fills its frame: it does not share a flex column with a control row.
    expect(globe.className).toContain('h-full');
    expect(globe.className).toContain('w-full');
    expect(globe.className).not.toContain('flex-1');
    expect(globe.parentElement!.className).not.toContain('flex-col');
    expect(screen.queryByTestId('globe-journey-row')).toBeNull();
    // The control is pinned to a corner and is a compact icon, not a full-width row.
    expect(replay.className).toContain('absolute');
    expect(replay.className).toMatch(/bottom-0/);
    expect(replay.className).toMatch(/w-11/);
    expect(screen.queryByRole('button', { name: 'Random memory' })).toBeNull();
  });

  it('sizes the sphere to min(width, height) of the frame', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ ...FRAME, x: 0, y: 0, top: 0, left: 0, right: FRAME.width, bottom: FRAME.height, toJSON() {} });
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), addEventListener() {}, removeEventListener() {}, media: q }));
    renderGlobe();
    await waitFor(() => expect(ctorZoom).toBeDefined());
    expect(ctorZoom).toBeCloseTo(fitZoom(FRAME.height), 5);
    vi.restoreAllMocks();
  });

  it('keeps the globe projection and the whole-sphere zoom during replay (never flat)', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ ...FRAME, x: 0, y: 0, top: 0, left: 0, right: FRAME.width, bottom: FRAME.height, toJSON() {} });
    renderGlobe();
    await waitFor(() => expect(layers.some((l) => l.id === 'life-clusters-dot')).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Replay journey' }));
    await waitFor(() => expect(layers.some((l) => l.id === 'life-journey-plane-icon')).toBe(true));
    runFrames(() => screen.queryByRole('button', { name: 'Replay journey' }) !== null);
    expect(projections.length).toBeGreaterThan(0);
    expect(projections.every((t) => t === 'globe')).toBe(true);
    expect(projections).not.toContain('mercator');
    // No camera move zooms past the zoom at which the full sphere fits.
    const fit = fitZoom(FRAME.height);
    const zooms = [...eases.map((e) => e.zoom), ...jumpZooms].filter((z): z is number => z !== undefined);
    expect(zooms.length).toBeGreaterThan(0);
    for (const z of zooms) expect(z).toBeLessThanOrEqual(fit + 1e-6);
    // The camera never looks near a pole (the sphere would balloon past the frame).
    expect(jumps.length).toBeGreaterThan(0);
    for (const j of jumps) expect(Math.abs(j.lat)).toBeLessThanOrEqual(JOURNEY_MAX_CAMERA_LAT);
    // Replay is drawn on the same map: no second map instance, no flat component.
    expect(document.querySelectorAll('[data-testid="globe-canvas"]').length).toBe(1);
    expect(removed).toBe(0);
    vi.restoreAllMocks();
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

  it('under reduced motion the button draws the route on the globe and jumps between stops, with no flight', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), addEventListener() {}, removeEventListener() {}, media: q }));
    renderGlobe();
    await waitFor(() => expect(layers.some((l) => l.id === 'life-clusters-dot')).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Replay journey' }));
    await waitFor(() => expect((sources.get('life-journey-arc') ?? []).length).toBe(2));
    expect(rafQueue.length).toBe(0);
    expect(jumps.length).toBe(1); // first stop; the rest follow on timers
    expect(jumps[0]).toEqual({ lng: -122.3, lat: 47.6 });
    expect(projections.every((t) => t === 'globe')).toBe(true);
  });

  it('localizes the replay button', () => {
    renderGlobe({ lang: 'zh' });
    expect(screen.getByRole('button', { name: '回放旅程' })).toBeTruthy();
  });
});
