import { describe, it, expect, vi, beforeEach } from 'vitest';

const maplibre = vi.hoisted(() => ({ added: 0 }));
vi.mock('@maplibre/maplibre-gl-leaflet', () => ({
  maplibreGL: () => ({
    addTo: () => { maplibre.added += 1; return undefined; },
    getMaplibreMap: () => ({ on: () => {}, getStyle: () => ({ layers: [] }), isStyleLoaded: () => true }),
  }),
}));
vi.mock('maplibre-gl/dist/maplibre-gl.css', () => ({}));
vi.mock('maplibre-gl', () => ({ default: {} }));
const raster = vi.hoisted(() => ({ added: 0 }));
vi.mock('leaflet', () => ({ default: { tileLayer: () => ({ on: () => {}, addTo: () => { raster.added += 1; } }) } }));

import { addBasemap } from '@/lib/mapBasemap';

const probe = vi.hoisted(() => ({ contexts: 0, lost: 0 }));

function fakeMap() {
  const handlers: Record<string, () => void> = {};
  return {
    once: (ev: string, fn: () => void) => { handlers[ev] = fn; },
    fire: (ev: string) => handlers[ev]?.(),
    getContainer: () => ({ isConnected: true }),
    removeLayer: () => {},
  };
}

beforeEach(() => {
  maplibre.added = 0;
  raster.added = 0;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((type: string) => {
    if (type !== 'webgl2' && type !== 'webgl') return null;
    probe.contexts += 1;
    return { getExtension: () => ({ loseContext: () => { probe.lost += 1; } }) };
  }) as never);
});

describe('addBasemap WebGL probe', () => {
  it('probes WebGL once and releases the probe context, however many maps mount', async () => {
    for (let i = 0; i < 6; i++) {
      addBasemap(fakeMap() as never);
      await vi.waitFor(() => expect(maplibre.added).toBe(i + 1));
    }
    // One probe for the whole page, and it is released: a leaked context per
    // map is what exhausted the browser's GL contexts after a few Day routes.
    expect(probe.contexts).toBe(1);
    expect(probe.lost).toBe(1);
  });

  it('does not add a vector layer to a map that was removed while loading', async () => {
    const map = fakeMap();
    addBasemap(map as never);
    map.fire('unload');
    await new Promise(r => setTimeout(r, 50));
    expect(maplibre.added).toBe(0);
  });

  it('raster maps (Day route) never create a WebGL vector layer', async () => {
    for (let i = 0; i < 6; i++) addBasemap(fakeMap() as never, { raster: true });
    await new Promise(r => setTimeout(r, 50));
    expect(maplibre.added).toBe(0);
    expect(raster.added).toBe(6);
  });
});
