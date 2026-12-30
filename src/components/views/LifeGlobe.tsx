import { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { DoodlePaperPlane } from '@/components/doodles';
import type { Map as MapLibreMap, GeoJSONSource, Popup, Marker, MapMouseEvent, ExpressionSpecification } from 'maplibre-gl';
import { GLOBE_ATTRIBUTION, LIFE_MAP_COLOR, VECTOR_STYLE_URLS, webglAvailable } from '@/lib/mapBasemap';
import { clusterCitiesForZoom, GLOBE_FLOOR_SLACK, globeFraming, type GlobeCity } from '@/lib/lifeGlobe';
import { readAccentTriplet } from '@/lib/accentPalette';
import { doodlePinImage } from '@/lib/doodlePin';
import { doodlePlaneImage } from '@/lib/doodlePlane';
import {
  JOURNEY_START_MS, handDrawnArc, journeyFrame, journeyLabel, journeyPlayedToday, legDurationMs, markJourneyPlayed,
  partialPath, pathPosition, type JourneyStop,
} from '@/lib/globeJourney';
import { haversineKm } from '@/lib/lifeGlobe';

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
  /**
   * Chronological city sequence (already collapsed and capped by buildJourney).
   * With 2+ stops the globe auto-plays a paper-plane flight through them once
   * per calendar day and offers a replay button.
   */
  journey?: JourneyStop[];
}

const BOUNDARY_SOURCE = 'life-boundaries';
const CLUSTER_SOURCE = 'life-clusters';
const CLUSTER_LAYER = 'life-clusters-dot';
const HIT_LAYER = 'life-clusters-hit';
const PIN_IMAGE = 'life-doodle-pin';
const BOUNDARY_LAYER = 'life-boundaries-fill';
const ARC_SOURCE = 'life-journey-arc';
const ARC_LAYER = 'life-journey-arc-line';
const PLANE_SOURCE = 'life-journey-plane';
const PLANE_LAYER = 'life-journey-plane-icon';
const PLANE_IMAGE = 'life-journey-plane';

/** Globe pins, boundary wash and journey arc are always gold (--globe-pin), never the accent. */
const GLOBE_PIN_TOKEN = '--globe-pin';

/** `--token` ("18 45% 55%") as a comma-separated hsl() colour MapLibre can parse. */
function token(name: string, fallback: string): string {
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    const parts = raw.split(/\s+/);
    if (parts.length >= 3) return `hsl(${parts[0]}, ${parts[1]}, ${parts[2]})`;
  } catch { /* fall through */ }
  return fallback;
}

/** Pin fill / outline come from the gold --globe-pin and --background tokens. */
export function globePinColors(): { fill: string; outline: string } {
  return { fill: token(GLOBE_PIN_TOKEN, 'hsl(40, 90%, 58%)'), outline: token('--background', 'hsl(0, 0%, 0%)') };
}

/**
 * Camera latitude during replay. Looking straight down at a high-latitude
 * point (a great-circle leg can cross the pole) makes the sphere balloon past
 * the frame, so the camera never tilts further than this from the equator.
 */
export const JOURNEY_MAX_CAMERA_LAT = 55;
export const clampCameraLat = (lat: number) => Math.max(-JOURNEY_MAX_CAMERA_LAT, Math.min(JOURNEY_MAX_CAMERA_LAT, lat));

const isDark = () => document.documentElement.classList.contains('dark');

function toFeatures(geojson: GeoJSON.GeoJsonObject, props: GeoJSON.GeoJsonProperties): GeoJSON.Feature[] {
  if (geojson.type === 'FeatureCollection') {
    return (geojson as GeoJSON.FeatureCollection).features.map((f) => ({ ...f, properties: { ...f.properties, ...props } }));
  }
  if (geojson.type === 'Feature') return [{ ...(geojson as GeoJSON.Feature), properties: { ...(geojson as GeoJSON.Feature).properties, ...props } }];
  return [{ type: 'Feature', geometry: geojson as GeoJSON.Geometry, properties: props }];
}

/** No basemap tile by then means the tile host is unreachable (pm audit #28). */
export const BASEMAP_TIMEOUT_MS = 12_000;
/** Failed basemap tiles, before any tile drew, that count as "the host is blocked". */
const BASEMAP_TILE_ERRORS = 3;

/**
 * Calls `onFail` once when the basemap cannot draw: the style fails to load,
 * its first tiles all fail, or nothing has drawn after BASEMAP_TIMEOUT_MS.
 * A loaded style with no tiled basemap source counts as drawn.
 * Without it a blocked tile host left a blank frame with only the replay
 * button (pm audit #28). Once one basemap tile has drawn it never fires, so a
 * later dropped tile keeps the working globe.
 */
export function watchBasemap(m: MapLibreMap, onFail: () => void, cleanups: Array<() => void>): void {
  let drawn = false;
  let failed = false;
  let tileErrors = 0;
  // Our own GeoJSON sources (pins, arcs, boundaries) also emit tiles; they are not the basemap.
  const isBasemap = (sourceId?: string) => !!sourceId && !sourceId.startsWith('life-');
  const fail = () => {
    if (drawn || failed) return;
    failed = true;
    clearTimeout(timer);
    onFail();
  };
  const timer = setTimeout(fail, BASEMAP_TIMEOUT_MS);
  cleanups.push(() => clearTimeout(timer));
  // A style with no tiled basemap source (e.g. a plain background) has nothing
  // to wait for: once it loads, the globe is drawn.
  m.on('load', () => {
    const sources = Object.keys(m.getStyle?.()?.sources ?? {}).filter(isBasemap);
    if (sources.length === 0) {
      drawn = true;
      clearTimeout(timer);
    }
  });
  m.on('data', (e: { dataType?: string; sourceId?: string; tile?: unknown }) => {
    if (e.dataType === 'source' && e.tile && isBasemap(e.sourceId)) {
      drawn = true;
      clearTimeout(timer);
    }
  });
  m.on('error', (e: { sourceId?: string; error?: { message?: string } }) => {
    if (drawn || failed) return;
    if (isBasemap(e.sourceId)) {
      if (++tileErrors >= BASEMAP_TILE_ERRORS) fail();
    } else if (!e.sourceId && !m.isStyleLoaded()) {
      console.warn('Globe basemap unavailable', e.error?.message);
      fail();
    }
  });
}

/**
 * The Life Map as a 3D globe (MapLibre globe projection on the free
 * OpenFreeMap vector style). Zooming in flattens it into the regular map.
 * Marks are GeoJSON circle layers so they sit correctly on the sphere.
 */
const GLOBE_CREDITS_CSS = `.life-globe-wrap .maplibregl-ctrl-attrib-button{position:relative;background-color:transparent !important;background-image:none !important;filter:none !important}
.life-globe-wrap .maplibregl-ctrl-attrib.maplibregl-compact:not(.maplibregl-compact-show){background:transparent !important}
.life-globe-wrap .maplibregl-ctrl-attrib-button::after{content:"i";position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font:italic 600 0.875rem/1 serif;color:hsl(var(--muted-foreground))}
.life-globe-wrap .maplibregl-ctrl-attrib-button::before{content:"";position:absolute;inset:-10px}
.life-globe-wrap .maplibregl-ctrl-attrib-button:focus{box-shadow:none}
.life-globe-wrap .maplibregl-ctrl-attrib-button:focus-visible{box-shadow:0 0 0 2px hsl(var(--primary) / 0.4)}
.life-globe-wrap .maplibregl-ctrl-attrib.maplibregl-compact-show{max-width:min(11rem,55vw);margin:0 6px 6px 0;padding:2px 8px 6px;background:hsl(var(--card)) !important;color:hsl(var(--muted-foreground))}
.life-globe-wrap .maplibregl-ctrl-attrib a{color:hsl(var(--foreground) / 0.8)}
.life-globe-wrap .maplibregl-ctrl-attrib.maplibregl-compact-show .maplibregl-ctrl-attrib-button{margin-left:auto}`;

export function LifeGlobe({ cities, boundaries, maxVisits, focus, lang, onEnterCity, onFail, autoSpin = true, spinDegPerSec = 3, idleMs = 5000, journey }: LifeGlobeProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  // Latest props for map callbacks, which are bound once.
  const latest = useRef({ cities, boundaries, maxVisits, focus, lang, onEnterCity, onFail, autoSpin, spinDegPerSec, idleMs, journey });
  latest.current = { cities, boundaries, maxVisits, focus, lang, onEnterCity, onFail, autoSpin, spinDegPerSec, idleMs, journey };
  const refreshRef = useRef<() => void>(() => {});
  const labelLanguageRef = useRef<() => void>(() => {});
  const journeyToggleRef = useRef<() => void>(() => {});
  const journeyAutoRef = useRef<() => void>(() => {});
  const [journeyPlaying, setJourneyPlaying] = useState(false);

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
      const framePoints = latest.current.cities.map((c) => ({ lat: c.centerLat, lng: c.centerLng }));
      // `frame.zoom` is the zoom at which the WHOLE sphere fits the container
      // (min of width and height). Resting, the intro and the journey all stay
      // at it, so the globe is never clipped or zoomed into a flat-looking map.
      let frame = globeFraming(framePoints, { width: rect.width, height: rect.height });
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
      // MapLibre opens the compact credits by default; keep them collapsed to the (i) button
      // until the person opens them (a later styledata must not snap them shut again).
      let creditsTouched = false;
      container.querySelector('.maplibregl-ctrl-attrib-button')?.addEventListener('click', () => { creditsTouched = true; });
      const collapseAttribution = () => {
        if (creditsTouched) return;
        const el = container.querySelector('.maplibregl-ctrl-attrib');
        el?.classList.remove('maplibregl-compact-show');
        el?.removeAttribute('open');
      };
      collapseAttribution();
      map.once('load', collapseAttribution);
      map.on('styledata', collapseAttribution);
      popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 10, className: 'life-globe-popup' });
      const m = map;
      watchBasemap(m, () => { if (!cancelled) latest.current.onFail(); }, cleanups);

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
        m.addLayer({ id: BOUNDARY_LAYER, type: 'fill', source: BOUNDARY_SOURCE, paint: { 'fill-color': token(GLOBE_PIN_TOKEN, LIFE_MAP_COLOR), 'fill-opacity': ['get', 'o'] } });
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
        if (m.getLayer(BOUNDARY_LAYER)) m.setPaintProperty(BOUNDARY_LAYER, 'fill-color', token(GLOBE_PIN_TOKEN, LIFE_MAP_COLOR));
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
        if (journeyActive) stopJourney(); // a theme swap drops the journey layers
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
      let journeyActive = false;
      let stopJourney: () => void = () => {};
      let lastTouch = performance.now();
      const STEP_MS = 1000;
      const canSpin = () => {
        const { autoSpin: on } = latest.current;
        return !!on && !reduced?.matches && !document.hidden && onScreen && m.getZoom() < 3
          && !popup?.isOpen() && !m.isMoving() && !journeyActive;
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
        container.dataset.zoom = m.getZoom().toFixed(2);
      };
      m.once('load', markCenter);
      // The whole-sphere fit is also the floor: the resting globe never stays smaller.
      // Owner, 2026-12-20 ("电脑版上这个地球也太小了"): scrolling the page with the
      // pointer over the desktop globe zoomed it out to minZoom 0.5, a ~260px ball
      // in a 1300px frame, and nothing brought it back. Any zoom-out below the fit
      // (wheel, pinch, an interrupted intro) eases back once the camera settles.
      // (Not setMinZoom: MapLibre's globe shifts that limit with latitude.) Armed once
      // the intro, which starts further out on purpose, has ended or been cut short.
      let floorArmed = !intro;
      m.on('moveend', (e: { spin?: boolean; intro?: boolean; journey?: boolean }) => {
        markCenter();
        if (e.intro) floorArmed = true;
        if (floorArmed && !journeyActive && !e.journey && m.getZoom() < frame.zoom - GLOBE_FLOOR_SLACK) {
          m.easeTo({ zoom: frame.zoom, duration: reduced?.matches ? 0 : 400, essential: true });
          return;
        }
        if (e.spin) spinStep(); else schedule();
      });
      // Only note the touch. Never call m.stop() here: it also cancels the drag
      // gesture that this very mousedown / touchstart is starting. MapLibre
      // already halts the running spin animation itself when a drag begins.
      const interrupt = () => { lastTouch = performance.now(); if (journeyActive) stopJourney(); schedule(); };
      for (const type of ['mousedown', 'touchstart', 'wheel', 'dragstart'] as const) {
        // Capture phase: note the touch before MapLibre's own handlers run, so
        // the spin step that their stop() triggers sees it and stays paused.
        container.addEventListener(type, interrupt, { passive: true, capture: true });
        cleanups.push(() => container.removeEventListener(type, interrupt, { capture: true }));
      }
      // At the floor, scrolling down over the globe scrolls the page (to the
      // city list) instead of being swallowed by a zoom that cannot go further.
      // Pinch (ctrlKey) stays with the map so it never zooms the browser page.
      const passWheel = (e: WheelEvent) => {
        if (e.deltaY > 0 && !e.ctrlKey && !journeyActive && m.getZoom() <= frame.zoom + GLOBE_FLOOR_SLACK) e.stopPropagation();
      };
      container.addEventListener('wheel', passWheel, { passive: true, capture: true });
      cleanups.push(() => container.removeEventListener('wheel', passWheel, { capture: true }));
      const onVisibility = () => { if (!document.hidden) schedule(); };
      document.addEventListener('visibilitychange', onVisibility);
      cleanups.push(() => document.removeEventListener('visibilitychange', onVisibility));
      const io = typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver((entries) => { onScreen = entries[entries.length - 1]?.isIntersecting ?? true; if (onScreen) schedule(); })
        : null;
      io?.observe(container);
      cleanups.push(() => io?.disconnect());
      // Intro first, then idle countdown.
      lastTouch = performance.now() + (intro ? 3200 : 0);
      schedule();


      // ---- journey: a paper plane flies the owner's cities in order ----
      let journeyRaf = 0;
      let journeyTimer: ReturnType<typeof setTimeout> | undefined;
      let labelMarker: Marker | null = null;
      let planeReady = false;
      const emptyFc = (): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: [] });
      const clearJourneyMap = () => {
        labelMarker?.remove();
        labelMarker = null;
        for (const id of [PLANE_LAYER, ARC_LAYER]) if (m.getLayer(id)) m.removeLayer(id);
        for (const id of [PLANE_SOURCE, ARC_SOURCE]) if (m.getSource(id)) m.removeSource(id);
      };
      let cancelPending: () => void = () => {};
      stopJourney = () => {
        cancelPending();
        cancelAnimationFrame(journeyRaf);
        clearTimeout(journeyTimer);
        journeyActive = false;
        try { clearJourneyMap(); } catch { /* style swapped out */ }
        if (!cancelled) setJourneyPlaying(false);
      };
      cleanups.push(() => { journeyActive = false; cancelAnimationFrame(journeyRaf); clearTimeout(journeyTimer); labelMarker?.remove(); });
      const ensureJourneyLayers = async () => {
        if (!planeReady) {
          try {
            const c = globePinColors();
            const img = await doodlePlaneImage({ color: c.fill, outline: c.outline, width: 40 });
            if (cancelled) return;
            if (m.hasImage(PLANE_IMAGE)) m.removeImage(PLANE_IMAGE);
            m.addImage(PLANE_IMAGE, img, { pixelRatio: 2 });
            planeReady = true;
          } catch { /* the arc still draws without the plane */ }
        }
        if (cancelled || !journeyActive) return;
        if (!m.getSource(ARC_SOURCE)) m.addSource(ARC_SOURCE, { type: 'geojson', data: emptyFc() });
        if (!m.getSource(PLANE_SOURCE)) m.addSource(PLANE_SOURCE, { type: 'geojson', data: emptyFc() });
        if (!m.getLayer(ARC_LAYER)) {
          m.addLayer({
            id: ARC_LAYER, type: 'line', source: ARC_SOURCE,
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': token(GLOBE_PIN_TOKEN, LIFE_MAP_COLOR), 'line-width': 2.4, 'line-dasharray': [2, 1.6], 'line-opacity': ['case', ['==', ['get', 'live'], 1], 0.95, 0.55] },
          });
        }
        if (planeReady && !m.getLayer(PLANE_LAYER)) {
          m.addLayer({
            id: PLANE_LAYER, type: 'symbol', source: PLANE_SOURCE,
            layout: {
              'icon-image': PLANE_IMAGE, 'icon-size': 0.9, 'icon-rotate': ['get', 'bearing'], 'icon-rotation-alignment': 'map',
              'icon-pitch-alignment': 'viewport', 'icon-allow-overlap': true, 'icon-ignore-placement': true,
            },
          });
        }
      };
      const showLabel = (stop: JourneyStop | undefined) => {
        if (!stop) { labelMarker?.remove(); labelMarker = null; return; }
        if (!labelMarker) {
          const el = document.createElement('div');
          el.className = 'life-globe-journey-label';
          labelMarker = new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, -16] });
        }
        labelMarker.getElement().textContent = journeyLabel(stop.firstAt, stop.cityName, latest.current.lang);
        labelMarker.setLngLat([stop.lng, stop.lat]).addTo(m);
      };
      const startJourney = () => {
        const stops = latest.current.journey ?? [];
        if (stops.length < 2) return;
        // A click while the style is still settling (sources loading after style.load) must not be
        // dropped: show "Stop journey" now and begin once the map goes idle.
        if (!m.isStyleLoaded()) {
          if (journeyActive) return;
          stopJourney();
          journeyActive = true;
          setJourneyPlaying(true);
          const begin = () => { cancelPending(); if (!cancelled && journeyActive) { journeyActive = false; startJourney(); } };
          cancelPending = () => { m.off('idle', begin); clearTimeout(journeyTimer); cancelPending = () => {}; };
          m.once('idle', begin);
          journeyTimer = setTimeout(begin, 3000);
          return;
        }
        stopJourney();
        journeyActive = true;
        setJourneyPlaying(true);
        lastTouch = performance.now();
        popup?.remove();
        const legs = stops.slice(1).map((b, i) => {
          const a = stops[i];
          return { a, b, path: handDrawnArc(a, b, i), km: haversineKm(a.lat, a.lng, b.lat, b.lng) };
        });
        const arcFeature = (coords: Array<[number, number]>, live: number): GeoJSON.Feature => ({ type: 'Feature', properties: { live }, geometry: { type: 'LineString', coordinates: coords } });
        const setArc = (features: GeoJSON.Feature[]) => (m.getSource(ARC_SOURCE) as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features });
        const setPlane = (p: { lng: number; lat: number; bearing: number } | null) =>
          (m.getSource(PLANE_SOURCE) as GeoJSONSource | undefined)?.setData(p
            ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { bearing: p.bearing }, geometry: { type: 'Point', coordinates: [p.lng, p.lat] } }] }
            : emptyFc());
        const reduce = !!reduced?.matches;
        void ensureJourneyLayers().then(() => {
          if (cancelled || !journeyActive) return;
          if (reduce) {
            // No flight: draw the whole route on the globe and jump from stop to stop.
            setArc(legs.map((l) => arcFeature(l.path, 0)));
            let i = 0;
            const hop = () => {
              if (cancelled || !journeyActive) return;
              if (i >= stops.length) {
                stopJourney();
                m.jumpTo({ center: [target.lng, target.lat], zoom: frame.zoom }, { journey: true });
                return;
              }
              const s = stops[i++];
              m.jumpTo({ center: [s.lng, clampCameraLat(s.lat)], zoom: frame.zoom }, { journey: true });
              showLabel(s);
              journeyTimer = setTimeout(hop, 1500);
            };
            hop();
            return;
          }
          const durations = legs.map((l) => legDurationMs(l.km));
          const first = pathPosition(legs[0].path, 0);
          setPlane(first);
          showLabel(stops[0]);
          // Same zoom as resting: the camera turns the sphere, it never zooms into a flat-looking map.
          m.easeTo({ center: [stops[0].lng, clampCameraLat(stops[0].lat)], zoom: frame.zoom, duration: JOURNEY_START_MS - 100, essential: true }, { journey: true });
          let elapsed = 0;
          let last = performance.now();
          let shownStop: number | null = 0;
          const tick = (now: number) => {
            if (cancelled || !journeyActive) return;
            // Cap the step so a hidden tab (no frames) simply pauses the flight.
            elapsed += Math.min(now - last, 100);
            last = now;
            lastTouch = now;
            const f = journeyFrame(durations, elapsed);
            if (f.done) {
              stopJourney();
              lastTouch = performance.now();
              m.easeTo({ center: [target.lng, target.lat], zoom: frame.zoom, duration: 1200, essential: true }, { journey: true });
              return;
            }
            if (f.leg >= 0) {
              const done = legs.slice(0, f.leg).map((l) => arcFeature(l.path, 0));
              const cur = legs[f.leg];
              setArc([...done, arcFeature(partialPath(cur.path, f.t), 1)]);
              const pos = pathPosition(cur.path, f.t);
              setPlane(pos);
              if (elapsed >= JOURNEY_START_MS) m.jumpTo({ center: [pos.lng, clampCameraLat(pos.lat)] }, { journey: true });
            }
            if (f.labelStop !== shownStop) { shownStop = f.labelStop; showLabel(f.labelStop == null ? undefined : stops[f.labelStop]); }
            journeyRaf = requestAnimationFrame(tick);
          };
          journeyRaf = requestAnimationFrame((t0) => { last = t0; tick(t0); });
        });
      };
      journeyToggleRef.current = () => { if (journeyActive) stopJourney(); else startJourney(); };
      // Auto-play once per calendar day, after the intro fly-in has settled.
      let autoArmed = false;
      journeyAutoRef.current = () => {
        if (!autoArmed || cancelled || journeyActive) return;
        if (reduced?.matches || document.hidden || !onScreen || !latest.current.autoSpin) return;
        if ((latest.current.journey?.length ?? 0) < 2 || !m.isStyleLoaded() || journeyPlayedToday()) return;
        markJourneyPlayed();
        startJourney();
      };
      m.once('load', () => {
        journeyTimer = setTimeout(() => { autoArmed = true; journeyAutoRef.current(); }, intro ? 3600 : 800);
      });

      resizeObserver = new ResizeObserver(() => {
        m.resize();
        // Keep the whole sphere in view when the frame changes size (rotation, window resize).
        const r = container.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return;
        const next = globeFraming(framePoints, { width: r.width, height: r.height });
        const resting = Math.abs(m.getZoom() - frame.zoom) < 0.05 && !m.isMoving();
        frame = next;
        if (resting && !journeyActive && Math.abs(m.getZoom() - next.zoom) > 0.01) m.jumpTo({ zoom: next.zoom });
      });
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
      journeyToggleRef.current = () => {};
      journeyAutoRef.current = () => {};
      mapRef.current = null;
      try { map?.remove(); } catch { /* already gone */ }
    };
  }, []);

  // Data changes (names resolving, boundaries arriving) update the sources in place.
  useEffect(() => { refreshRef.current(); }, [cities, boundaries, maxVisits, lang]);
  useEffect(() => { labelLanguageRef.current(); }, [lang]);
  // The journey can arrive after the map is ready; try the once-a-day auto-play again.
  useEffect(() => { journeyAutoRef.current(); }, [journey, autoSpin]);

  const zh = lang.startsWith('zh');
  const onJourney = useCallback(() => journeyToggleRef.current(), []);
  const canJourney = (journey?.length ?? 0) >= 2;

  return (
    // The globe fills the whole frame, so the sphere fits min(width, height) and
    // is never shortened by the control. Replay is a small icon button pinned in
    // the bottom-left corner, which lies outside the inscribed sphere.
    // Credits (license) stay, but open as a small box in their corner in the app's
    // caption size, not a full-width strip over the globe (owner, 2026-12-17).
    <div className="life-globe-wrap relative h-full w-full [&_.maplibregl-ctrl-attrib-inner]:font-serif [&_.maplibregl-ctrl-attrib-inner]:text-caption2">
      {/* The credits (i) follows the accent instead of maplibre's black icon. */}
      <style>{GLOBE_CREDITS_CSS}</style>
      <div ref={containerRef} data-testid="globe-canvas" className="h-full w-full bg-transparent" role="img" aria-label={zh ? '生活足迹地球' : 'Life Map globe'} />
      {canJourney && (
        <button
          type="button"
          data-testid="globe-journey-button"
          onClick={onJourney}
          aria-label={journeyPlaying ? (zh ? '停止旅程' : 'Stop journey') : (zh ? '回放旅程' : 'Replay journey')}
          title={journeyPlaying ? (zh ? '停止旅程' : 'Stop journey') : (zh ? '回放旅程' : 'Replay journey')}
          className="absolute bottom-0 left-0 flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 active:opacity-60"
        >
          {journeyPlaying ? <X size={18} /> : <DoodlePaperPlane size={22} />}
        </button>
      )}
    </div>
  );
}
