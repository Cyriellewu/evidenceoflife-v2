import { useCallback, useEffect, useRef } from 'react';
import { Shuffle } from 'lucide-react';
import { hapticTap } from '@/lib/feedback';
import type { Map as MapLibreMap, GeoJSONSource, Popup, MapMouseEvent, ExpressionSpecification } from 'maplibre-gl';
import { GLOBE_ATTRIBUTION, LIFE_MAP_COLOR, VECTOR_STYLE_URLS, webglAvailable } from '@/lib/mapBasemap';
import { clusterCitiesForZoom, globeFraming, type GlobeCity } from '@/lib/lifeGlobe';
import { readAccentTriplet } from '@/lib/accentPalette';
import { doodlePinImage } from '@/lib/doodlePin';

/** Globe pin scale: 0.42 for a single quiet city up to 0.6 for a busy cluster (kept small so pins don't crowd the globe). */
export function globePinScale(isCluster: boolean, intensity: number): number {
  return (isCluster ? 0.5 : 0.42) + Math.min(Math.max(intensity, 0), 1) * 0.1;
}

export interface GlobeCityInput extends GlobeCity {
  cityName: string;
  places: Array<{ name: string; lat: number; lng: number }>;
}

interface LifeGlobeProps {
  cities: GlobeCityInput[];
  /** Visited-area polygons keyed by city name (already fetched by the parent). */
  boundaries: Map<string, GeoJSON.GeoJsonObject>;
  maxVisits: number;
  /** Most recent place: the fly-in lands centred on it. */
  focus?: { lat: number; lng: number } | null;
  lang: string;
  onEnterCity: (index: number) => void;
  onFail: () => void;
  /**
   * Idle auto-spin: the globe turns slowly while nobody touches it, pauses on
   * any interaction and resumes after `idleMs`. Never runs under
   * prefers-reduced-motion, in a hidden tab, off screen, while a popup is
   * open, or once zoomed in (zoom 3+).
   */
  autoSpin?: boolean;
  /** Degrees of longitude per second. */
  spinDegPerSec?: number;
  /** Idle time before the spin resumes. */
  idleMs?: number;
}

const BOUNDARY_SOURCE = 'life-boundaries';
const CLUSTER_SOURCE = 'life-clusters';
const CLUSTER_LAYER = 'life-clusters-dot';
const HIT_LAYER = 'life-clusters-hit';
const PIN_IMAGE = 'life-doodle-pin';
const BOUNDARY_LAYER = 'life-boundaries-fill';

/** `--token` ("18 45% 55%") as a comma-separated hsl() colour MapLibre can parse. */
function token(name: string, fallback: string): string {
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    const parts = raw.split(/\s+/);
    if (parts.length >= 3) return `hsl(${parts[0]}, ${parts[1]}, ${parts[2]})`;
  } catch { /* fall through */ }
  return fallback;
}

/** Pin fill / outline come from the --globe-pin and --background tokens. */
export function globePinColors(): { fill: string; outline: string } {
  return { fill: token('--globe-pin', 'hsl(40, 90%, 58%)'), outline: token('--background', 'hsl(0, 0%, 0%)') };
}

const isDark = () => document.documentElement.classList.contains('dark');

function toFeatures(geojson: GeoJSON.GeoJsonObject, props: GeoJSON.GeoJsonProperties): GeoJSON.Feature[] {
  if (geojson.type === 'FeatureCollection') {
    return (geojson as GeoJSON.FeatureCollection).features.map((f) => ({ ...f, properties: { ...f.properties, ...props } }));
  }
  if (geojson.type === 'Feature') return [{ ...(geojson as GeoJSON.Feature), properties: { ...(geojson as GeoJSON.Feature).properties, ...props } }];
  return [{ type: 'Feature', geometry: geojson as GeoJSON.Geometry, properties: props }];
}

/**
 * The Life Map as a 3D globe (MapLibre globe projection on the free
 * OpenFreeMap vector style). Zooming in flattens it into the regular map.
 * Marks are GeoJSON circle layers so they sit correctly on the sphere.
 */
export function LifeGlobe({ cities, boundaries, maxVisits, focus, lang, onEnterCity, onFail, autoSpin = true, spinDegPerSec = 3, idleMs = 5000 }: LifeGlobeProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  // Latest props for map callbacks, which are bound once.
  const latest = useRef({ cities, boundaries, maxVisits, focus, lang, onEnterCity, onFail, autoSpin, spinDegPerSec, idleMs });
  latest.current = { cities, boundaries, maxVisits, focus, lang, onEnterCity, onFail, autoSpin, spinDegPerSec, idleMs };
  const refreshRef = useRef<() => void>(() => {});
  const labelLanguageRef = useRef<() => void>(() => {});
  const memoryRef = useRef<() => void>(() => {});

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (!webglAvailable()) { latest.current.onFail(); return; }
    let cancelled = false;
    let map: MapLibreMap | null = null;
    let popup: Popup | null = null;
    let themeObserver: MutationObserver | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let spinTimer: ReturnType<typeof setTimeout> | undefined;
    const cleanups: Array<() => void> = [];

    void Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl.css')]).then(([mod]) => {
      if (cancelled || !container.isConnected) return;
      const maplibregl = mod.default ?? mod;
      const rect = container.getBoundingClientRect();
      const frame = globeFraming(latest.current.cities.map((c) => ({ lat: c.centerLat, lng: c.centerLng })), { width: rect.width, height: rect.height });
      const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
      // One gentle ease in from the whole planet, never for reduced motion.
      const target = latest.current.focus ?? { lat: frame.center[1], lng: frame.center[0] };
      const intro = !reduceMotion;
      try {
        map = new maplibregl.Map({
          container,
          style: isDark() ? VECTOR_STYLE_URLS.dark : VECTOR_STYLE_URLS.light,
          // Reduced motion lands directly; otherwise start far out, turned ~75 degrees away.
          center: intro ? [target.lng - 75, target.lat * 0.5] : [target.lng, target.lat],
          zoom: intro ? 0.6 : frame.zoom,
          minZoom: 0.5,
          maxZoom: 18,
          attributionControl: { ...GLOBE_ATTRIBUTION },
          maplibreLogo: false,
          dragRotate: false,
          pitchWithRotate: false,
          maxPitch: 0,
        });
      } catch (err) {
        console.warn('Globe unavailable', err);
        latest.current.onFail();
        return;
      }
      mapRef.current = map;
      map.touchZoomRotate.disableRotation();
      // MapLibre opens the compact credits by default; keep them collapsed to the (i) button.
      const collapseAttribution = () => {
        const el = container.querySelector('.maplibregl-ctrl-attrib');
        el?.classList.remove('maplibregl-compact-show');
        el?.removeAttribute('open');
      };
      collapseAttribution();
      map.once('load', collapseAttribution);
      map.on('styledata', collapseAttribution);
      popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 10, className: 'life-globe-popup' });
      const m = map;

      const applyAtmosphere = () => {
        // Space matches the page background; the glow borrows the accent.
        m.setSky({
          'sky-color': token('--primary', '#c98b63'),
          'horizon-color': token('--primary', '#c98b63'),
          'fog-color': token('--background', '#000000'),
          'sky-horizon-blend': 0.6,
          'horizon-fog-blend': 0.6,
          'fog-ground-blend': 0.8,
          'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 4, 1, 6.5, 0],
        });
      };

      const buildClusters = (): GeoJSON.FeatureCollection => {
        const { cities: list, maxVisits: max, lang: l } = latest.current;
        const zh = l.startsWith('zh');
        const groups = clusterCitiesForZoom(list, m.getZoom() + 1);
        return {
          type: 'FeatureCollection',
          features: groups.map((g) => {
            const isCluster = g.members.length > 1;
            const intensity = Math.min(g.totalVisits / max, 1);
            const title = isCluster ? `${g.members.length} ${zh ? '个城市' : 'cities'}` : g.members[0].cityName;
            return {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [g.centerLng, g.centerLat] },
              properties: {
                r: isCluster ? 6 + intensity * 3 : 4 + intensity * 3,
                z: globePinScale(isCluster, intensity),
                title,
                places: g.totalPlaces,
                index: isCluster ? -1 : list.indexOf(g.members[0]),
                bounds: JSON.stringify(g.members.map((c) => [c.centerLng, c.centerLat])),
              },
            };
          }),
        };
      };

      const buildBoundaries = (): GeoJSON.FeatureCollection => {
        const { cities: list, boundaries: b, maxVisits: max } = latest.current;
        const features: GeoJSON.Feature[] = [];
        list.forEach((city, index) => {
          const geo = b.get(city.cityName);
          if (!geo) return;
          const o = 0.18 + Math.min(city.totalVisits / max, 1) * 0.12;
          features.push(...toFeatures(geo, { index, o }));
        });
        return { type: 'FeatureCollection', features };
      };

      const addData = () => {
        if (m.getSource(BOUNDARY_SOURCE)) return;
        m.addSource(BOUNDARY_SOURCE, { type: 'geojson', data: buildBoundaries() });
        m.addSource(CLUSTER_SOURCE, { type: 'geojson', data: buildClusters() });
        m.addLayer({ id: BOUNDARY_LAYER, type: 'fill', source: BOUNDARY_SOURCE, paint: { 'fill-color': token('--globe-pin', LIFE_MAP_COLOR), 'fill-opacity': ['get', 'o'] } });
        void addPins();
      };

      // Marks are hand-drawn doodle pins (symbol layer) in the --globe-pin gold.
      const addPins = async () => {
        let img: HTMLImageElement;
        try { const c = globePinColors(); img = await doodlePinImage({ color: c.fill, outline: c.outline, width: 32 }); } catch { return; }
        if (cancelled || !m.getSource(CLUSTER_SOURCE)) return;
        if (m.hasImage(PIN_IMAGE)) m.removeImage(PIN_IMAGE);
        m.addImage(PIN_IMAGE, img, { pixelRatio: 2 });
        if (m.getLayer(CLUSTER_LAYER)) return;
        // Invisible ~28px tap target under the (now small) pin.
        m.addLayer({
          id: HIT_LAYER,
          type: 'circle',
          source: CLUSTER_SOURCE,
          paint: { 'circle-radius': 14, 'circle-opacity': 0, 'circle-translate': [0, -8] },
        });
        m.addLayer({
          id: CLUSTER_LAYER,
          type: 'symbol',
          source: CLUSTER_SOURCE,
          layout: {
            'icon-image': PIN_IMAGE,
            'icon-size': ['get', 'z'],
            'icon-anchor': 'bottom',
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
            'icon-pitch-alignment': 'viewport',
          },
        });
      };

      // Accent changed (Settings): repaint the pin image and area fill in place.
      let lastAccent = readAccentTriplet();
      const applyAccentColor = () => {
        const next = readAccentTriplet();
        if (next === lastAccent) return;
        lastAccent = next;
        if (m.getLayer(BOUNDARY_LAYER)) m.setPaintProperty(BOUNDARY_LAYER, 'fill-color', token('--globe-pin', LIFE_MAP_COLOR));
        if (m.getSource(CLUSTER_SOURCE)) void addPins();
        applyAtmosphere();
      };

      refreshRef.current = () => {
        (m.getSource(BOUNDARY_SOURCE) as GeoJSONSource | undefined)?.setData(buildBoundaries());
        (m.getSource(CLUSTER_SOURCE) as GeoJSONSource | undefined)?.setData(buildClusters());
      };

      // One language per label (the default style stacks "Russia" over "Россия").
      const applyLabelLanguage = () => {
        if (!m.isStyleLoaded()) return; // style.load calls this again
        const field = ['coalesce', ['get', latest.current.lang.startsWith('zh') ? 'name:zh' : 'name:en'], ['get', 'name:en'], ['get', 'name']];
        for (const l of m.getStyle()?.layers ?? []) {
          if (l.type === 'symbol' && m.getLayoutProperty(l.id, 'text-field') != null) {
            m.setLayoutProperty(l.id, 'text-field', field as ExpressionSpecification);
          }
        }
      };
      labelLanguageRef.current = applyLabelLanguage;

      m.on('style.load', () => {
        // Keep the basemap quiet under the marks.
        for (const l of m.getStyle()?.layers ?? []) {
          if (/^(poi_|road_one_way_arrow|airport)/.test(l.id)) m.setLayoutProperty(l.id, 'visibility', 'none');
        }
        applyLabelLanguage();
        m.setProjection({ type: 'globe' });
        applyAtmosphere();
        addData();
      });
      m.on('zoomend', () => (m.getSource(CLUSTER_SOURCE) as GeoJSONSource | undefined)?.setData(buildClusters()));

      const enter = (index: number) => { if (index >= 0) latest.current.onEnterCity(index); };
      const onPinClick = (e: MapMouseEvent & { features?: GeoJSON.Feature[] }) => {
        const props = e.features?.[0]?.properties;
        if (!props) return;
        if (Number(props.index) >= 0) { enter(Number(props.index)); return; }
        const pts = JSON.parse(String(props.bounds)) as [number, number][];
        const b = new maplibregl.LngLatBounds(pts[0], pts[0]);
        pts.forEach((p) => b.extend(p));
        m.fitBounds(b, { padding: 64, maxZoom: 9, duration: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 900 });
      };
      m.on('click', CLUSTER_LAYER, onPinClick);
      // The tap target only acts when the visible pin itself was missed (no double fire).
      m.on('click', HIT_LAYER, (e: MapMouseEvent & { features?: GeoJSON.Feature[] }) => {
        if (m.queryRenderedFeatures(e.point, { layers: [CLUSTER_LAYER] }).length === 0) onPinClick(e);
      });
      m.on('click', BOUNDARY_LAYER, (e: MapMouseEvent & { features?: GeoJSON.Feature[] }) => {
        // A mark on top wins; this only fires for the area fill itself.
        if (m.queryRenderedFeatures(e.point, { layers: [CLUSTER_LAYER, HIT_LAYER] }).length > 0) return;
        enter(Number(e.features?.[0]?.properties?.index ?? -1));
      });
      const onPinEnter = (e: MapMouseEvent & { features?: GeoJSON.Feature[] }) => {
        m.getCanvas().style.cursor = 'pointer';
        const f = e.features?.[0];
        if (!f || f.geometry.type !== 'Point' || !popup) return;
        const zh = latest.current.lang.startsWith('zh');
        const el = document.createElement('div');
        const title = document.createElement('p');
        title.className = 'life-globe-popup-title';
        title.textContent = String(f.properties?.title ?? '');
        const sub = document.createElement('p');
        sub.className = 'life-globe-popup-sub';
        const n = Number(f.properties?.places ?? 0);
        sub.textContent = zh ? `${n} 个地点` : `${n} ${n === 1 ? 'place' : 'places'}`;
        el.append(title, sub);
        popup.setLngLat(f.geometry.coordinates as [number, number]).setDOMContent(el).addTo(m);
      };
      const onPinLeave = () => { m.getCanvas().style.cursor = ''; popup?.remove(); };
      for (const layer of [CLUSTER_LAYER, HIT_LAYER]) { m.on('mouseenter', layer, onPinEnter); m.on('mouseleave', layer, onPinLeave); }

      if (intro) {
        m.once('load', () => m.flyTo({ center: [target.lng, target.lat], zoom: frame.zoom, duration: 3200, curve: 1.2, essential: false }, { intro: true }));
      }

      // ---- idle auto-spin: chained linear easeTo, ~3 deg/s ----
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
      let onScreen = true;
      let lastTouch = performance.now();
      const memoryPopup = new maplibregl.Popup({ closeButton: true, closeOnClick: true, offset: 12, className: 'life-globe-popup' });
      const STEP_MS = 1000;
      const canSpin = () => {
        const { autoSpin: on } = latest.current;
        return !!on && !reduced?.matches && !document.hidden && onScreen && m.getZoom() < 3
          && !popup?.isOpen() && !memoryPopup.isOpen() && !m.isMoving();
      };
      const schedule = () => {
        clearTimeout(spinTimer);
        const wait = Math.max(latest.current.idleMs - (performance.now() - lastTouch), 250);
        spinTimer = setTimeout(spinStep, wait);
      };
      function spinStep() {
        if (cancelled) return;
        if (performance.now() - lastTouch < latest.current.idleMs || !canSpin()) { schedule(); return; }
        const c = m.getCenter();
        m.easeTo({ center: [c.lng + latest.current.spinDegPerSec * (STEP_MS / 1000), c.lat], duration: STEP_MS, easing: (t) => t, essential: false }, { spin: true });
      }
      // Exposed for e2e and debugging: where the globe is looking now.
      const markCenter = () => {
        const c = m.getCenter();
        container.dataset.center = `${c.lng.toFixed(2)},${c.lat.toFixed(2)}`;
      };
      m.once('load', markCenter);
      m.on('moveend', (e: { spin?: boolean }) => {
        markCenter();
        if (e.spin) spinStep(); else schedule();
      });
      // Only note the touch. Never call m.stop() here: it also cancels the drag
      // gesture that this very mousedown / touchstart is starting. MapLibre
      // already halts the running spin animation itself when a drag begins.
      const interrupt = () => { lastTouch = performance.now(); schedule(); };
      for (const type of ['mousedown', 'touchstart', 'wheel', 'dragstart'] as const) {
        // Capture phase: note the touch before MapLibre's own handlers run, so
        // the spin step that their stop() triggers sees it and stays paused.
        container.addEventListener(type, interrupt, { passive: true, capture: true });
        cleanups.push(() => container.removeEventListener(type, interrupt, { capture: true }));
      }
      const onVisibility = () => { if (!document.hidden) schedule(); };
      document.addEventListener('visibilitychange', onVisibility);
      cleanups.push(() => document.removeEventListener('visibilitychange', onVisibility));
      const io = typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver((entries) => { onScreen = entries[entries.length - 1]?.isIntersecting ?? true; if (onScreen) schedule(); })
        : null;
      io?.observe(container);
      cleanups.push(() => io?.disconnect());
      cleanups.push(() => memoryPopup.remove());
      // Intro first, then idle countdown.
      lastTouch = performance.now() + (intro ? 3200 : 0);
      schedule();

      // ---- random memory: quick spin, then fly to a random place ----
      memoryRef.current = () => {
        const places = latest.current.cities.flatMap((c) => c.places.map((p) => ({ ...p, cityName: c.cityName })));
        if (places.length === 0) return;
        hapticTap();
        lastTouch = performance.now();
        popup?.remove();
        memoryPopup.remove();
        const pick = places[Math.floor(Math.random() * places.length)];
        const quick = reduced?.matches;
        const land = () => {
          const el = document.createElement('div');
          const title = document.createElement('p');
          title.className = 'life-globe-popup-title';
          title.textContent = pick.name;
          const sub = document.createElement('p');
          sub.className = 'life-globe-popup-sub';
          sub.textContent = pick.cityName;
          el.append(title, sub);
          memoryPopup.setLngLat([pick.lng, pick.lat]).setDOMContent(el).addTo(m);
        };
        if (quick) { m.jumpTo({ center: [pick.lng, pick.lat], zoom: 5 }); land(); return; }
        const c = m.getCenter();
        m.easeTo({ center: [c.lng + 120, c.lat], zoom: Math.min(m.getZoom(), 1.2), duration: 700, easing: (t) => t, essential: true }, { memory: true });
        m.once('moveend', () => {
          m.flyTo({ center: [pick.lng, pick.lat], zoom: 5, duration: 2200, essential: true }, { memory: true });
          m.once('moveend', land);
        });
      };

      resizeObserver = new ResizeObserver(() => m.resize());
      resizeObserver.observe(container);
      // Theme switch: swap to the matching basemap; style.load re-adds the marks.
      let wasDark = isDark();
      themeObserver = new MutationObserver(() => {
        applyAccentColor();
        if (isDark() === wasDark) return;
        wasDark = isDark();
        m.setStyle(wasDark ? VECTOR_STYLE_URLS.dark : VECTOR_STYLE_URLS.light);
      });
      themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });
    }).catch((err) => {
      console.warn('Globe failed to load', err);
      if (!cancelled) latest.current.onFail();
    });

    return () => {
      cancelled = true;
      clearTimeout(spinTimer);
      cleanups.forEach((fn) => fn());
      themeObserver?.disconnect();
      resizeObserver?.disconnect();
      popup?.remove();
      refreshRef.current = () => {};
      memoryRef.current = () => {};
      mapRef.current = null;
      try { map?.remove(); } catch { /* already gone */ }
    };
  }, []);

  // Data changes (names resolving, boundaries arriving) update the sources in place.
  useEffect(() => { refreshRef.current(); }, [cities, boundaries, maxVisits, lang]);
  useEffect(() => { labelLanguageRef.current(); }, [lang]);

  const hasPlaces = cities.some((c) => c.places.length > 0);
  const zh = lang.startsWith('zh');
  const onMemory = useCallback(() => memoryRef.current(), []);

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="h-full w-full bg-transparent" role="img" aria-label={zh ? '生活足迹地球' : 'Life Map globe'} />
      {hasPlaces && (
        <button
          type="button"
          onClick={onMemory}
          aria-label={zh ? '随机回忆' : 'Random memory'}
          title={zh ? '随机回忆' : 'Random memory'}
          className="absolute right-3 top-3 z-10 flex h-11 w-11 items-center justify-center rounded-full glass-thin text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 active:opacity-60"
        >
          <Shuffle size={18} />
        </button>
      )}
    </div>
  );
}
