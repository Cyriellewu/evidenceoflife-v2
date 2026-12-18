import { render, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
const layers: Array<Record<string, unknown>> = [];
const images: string[] = [];
const handlers: Array<{ type: string; layer?: string; fn: (e: unknown) => void }> = [];
const flyTo = vi.fn();

class FakeMap {
  private styleLoad: Array<() => void> = [];
  constructor() { setTimeout(() => this.styleLoad.forEach((f) => f()), 0); }
  touchZoomRotate = { disableRotation() {} };
  addControl() {}
  getCanvas() { return { style: {} }; }
  getZoom() { return 1; }
  getCenter() { return { lng: 0, lat: 0 }; }
  isStyleLoaded() { return true; }
  getStyle() { return { layers: [] }; }
  setProjection() {}
  setSky() {}
  setLayoutProperty() {}
  setPaintProperty() {}
  getSource(id: string) { return this.sources.has(id) ? { setData() {} } : undefined; }
  sources = new Set<string>();
  addSource(id: string) { this.sources.add(id); }
  getLayer(id: string) { return layers.find((l) => l.id === id); }
  addLayer(l: Record<string, unknown>) { layers.push(l); }
  hasImage(id: string) { return images.includes(id); }
  removeImage() {}
  addImage(id: string) { images.push(id); }
  on(type: string, a: unknown, b?: unknown) {
    if (type === 'style.load') this.styleLoad.push(a as () => void);
    else handlers.push({ type, layer: typeof a === 'string' ? a : undefined, fn: (typeof a === 'function' ? a : b) as (e: unknown) => void });
  }
  once() {}
  queryRenderedFeatures() { return []; }
  flyTo = flyTo;
  easeTo() {}
  jumpTo() {}
  fitBounds() {}
  resize() {}
  remove() {}
}
vi.mock('maplibre-gl', () => ({
  default: {
    Map: FakeMap,
    AttributionControl: class {},
    Popup: class { setLngLat() { return this; } setDOMContent() { return this; } addTo() { return this; } remove() {} isOpen() { return false; } },
    LngLatBounds: class { extend() {} },
  },
}));
vi.mock('maplibre-gl/dist/maplibre-gl.css', () => ({}));
vi.mock('@/lib/mapBasemap', async (orig) => ({ ...(await orig<typeof import('@/lib/mapBasemap')>()), webglAvailable: () => true }));
vi.mock('@/lib/doodlePin', async (orig) => ({ ...(await orig<typeof import('@/lib/doodlePin')>()), doodlePinImage: vi.fn(async () => ({}) as HTMLImageElement) }));

import { LifeGlobe } from '@/components/views/LifeGlobe';

describe('Life globe marks', () => {
  it('draws cities as doodle pins (symbol layer), not circle dots, and a tap enters the city', async () => {
    const onEnterCity = vi.fn();
    render(
      <LifeGlobe
        cities={[{ cityName: 'Seattle', centerLat: 47.6, centerLng: -122.3, totalVisits: 3, places: [{ name: 'a', lat: 47.6, lng: -122.3 }] } as never]}
        boundaries={new Map()} maxVisits={3} focus={null as never} lang="en" onEnterCity={onEnterCity} onFail={() => {}}
      />,
    );
    await waitFor(() => expect(layers.some((l) => l.id === 'life-clusters-dot')).toBe(true));
    const pin = layers.find((l) => l.id === 'life-clusters-dot')!;
    expect(pin.type).toBe('symbol');
    expect((pin.layout as Record<string, unknown>)['icon-image']).toBe('life-doodle-pin');
    // Only the invisible tap-target circle exists; no visible dots.
    expect(layers.filter((l) => l.type === 'circle').every((l) => (l.paint as Record<string, unknown>)['circle-opacity'] === 0)).toBe(true);
    expect(layers.find((l) => l.id === 'life-clusters-hit')).toBeTruthy();
    expect(images).toContain('life-doodle-pin');
    const click = handlers.find((h) => h.type === 'click' && h.layer === 'life-clusters-dot')!;
    click.fn({ features: [{ properties: { index: 0 } }] });
    expect(onEnterCity).toHaveBeenCalledWith(0);
  });
});

describe('globe pin size', () => {
  it('keeps globe pins small (owner: stamps on the globe too big)', async () => {
    const { globePinScale } = await import('@/components/views/LifeGlobe');
    expect(globePinScale(false, 0)).toBeCloseTo(0.42);
    expect(globePinScale(true, 1)).toBeCloseTo(0.6);
    expect(globePinScale(true, 5)).toBeLessThanOrEqual(0.6);
    expect(globePinScale(false, 1)).toBeLessThan(0.55);
  });
});

describe('globe pin colour', () => {
  it('is gold (--globe-pin), never the chosen accent (--primary), with a thin outline', async () => {
    document.documentElement.style.setProperty('--globe-pin', '40 90% 58%');
    document.documentElement.style.setProperty('--primary', '210 60% 50%');
    document.documentElement.style.setProperty('--background', '0 0% 0%');
    const { globePinColors } = await import('@/components/views/LifeGlobe');
    expect(globePinColors()).toEqual({ fill: 'hsl(40, 90%, 58%)', outline: 'hsl(0, 0%, 0%)' });
    document.documentElement.style.removeProperty('--primary');
    document.documentElement.style.removeProperty('--globe-pin');
    const { doodlePinSvg } = await import('@/lib/doodlePin');
    const svg = doodlePinSvg({ color: 'hsl(40, 90%, 58%)', outline: 'hsl(0, 0%, 0%)' });
    expect(svg).toContain('data-pin-outline');
    expect(svg).not.toContain('fill-opacity');
  });
  it('defines the token in light and dark themes', async () => {
    const css = (await import('node:fs')).readFileSync('src/index.css', 'utf8');
    expect(css.match(/--globe-pin:/g)?.length).toBe(3);
  });
});

describe('globe map options', () => {
  it('uses compact attribution and no MapLibre logo', async () => {
    const { GLOBE_ATTRIBUTION } = await import('@/lib/mapBasemap');
    expect(GLOBE_ATTRIBUTION.compact).toBe(true);
    const src = (await import('node:fs')).readFileSync('src/components/views/LifeGlobe.tsx', 'utf8');
    expect(src).toContain('attributionControl: { ...GLOBE_ATTRIBUTION }');
    expect(src).toContain('maplibreLogo: false');
  });
});

describe('globe credits icon', () => {
  it('is a bare muted glyph: no grey disc, not the accent, not the default black', () => {
    const { getByTestId } = render(
      <LifeGlobe cities={[]} boundaries={new Map()} maxVisits={1} focus={null as never} lang="en" onEnterCity={() => {}} onFail={() => {}} />,
    );
    const wrap = getByTestId('globe-canvas').parentElement!;
    expect(wrap.className).toContain('life-globe-wrap');
    const css = wrap.querySelector('style')!.textContent ?? '';
    expect(css).toContain('.life-globe-wrap .maplibregl-ctrl-attrib-button');
    expect(css).toContain('color:hsl(var(--muted-foreground))');
    expect(css).not.toContain('color:hsl(var(--primary))');
    expect(css).toContain('background-color:transparent !important');
  });

  it('opens as a small box in the caption size, not a full-width strip (owner, 2026-12-17)', () => {
    const { getByTestId } = render(
      <LifeGlobe cities={[]} boundaries={new Map()} maxVisits={1} focus={null as never} lang="en" onEnterCity={() => {}} onFail={() => {}} />,
    );
    const wrap = getByTestId('globe-canvas').parentElement!;
    expect(wrap.className).toContain('[&_.maplibregl-ctrl-attrib-inner]:text-caption2');
    const css = wrap.querySelector('style')!.textContent ?? '';
    expect(css).toMatch(/\.maplibregl-compact-show\{max-width:min\(11rem,55vw\)/);
    // A 44px tap target around the small (i).
    expect(css).toContain('.maplibregl-ctrl-attrib-button::before{content:"";position:absolute;inset:-10px}');
  });
});
