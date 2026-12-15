import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { format, parseISO } from 'date-fns';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Moment } from '@/types';
import { useLanguage } from '@/hooks/useLanguage';
import { useAuth } from '@/hooks/useAuth';
import { useDateLocale } from '@/hooks/useDateLocale';
import { Calendar } from '@/components/ui/calendar';
import { WeekDateBar } from '@/components/WeekDateBar';
import { DoodleNode, DoodleUnderline, DoodleWavyLine } from '@/components/DoodleCircle';
import { DoodleEmoji } from '@/components/DoodleEmoji';
import { WashiTape } from '@/components/views/today/RecapScrapbook';
import { tapeCornerFor, tapeTiltFor, tiltFor } from '@/components/views/today/recapLayout';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { toast } from 'sonner';
import { StorageImage } from '@/components/StorageImage';
import { addBasemap } from '@/lib/mapBasemap';
import { deleteServerRouteDay, fetchServerRoutePoints, mergeRoutePoints } from '@/lib/routeSync';
import {
  clearRouteDay,
  getRoutePoints,
  isRouteRecordingEnabled,
  localDayKey,
  type RoutePoint,
} from '@/lib/routeRecorder';
import { dayRouteLine } from '@/lib/doodleRoute';
import {
  groupStops,
  rangeBounds,
  rangeLabel,
  rangeMapData,
  shiftRange,
  stopsByDay,
  stopsForDay,
  summarizeRange,
  type RangeKind,
  type RangeMapData,
  type RangeSummary,
  type RouteStop as Stop,
} from '@/lib/rangeRoute';
import { photoMarkerHtml, escapeHtml, MAP_PIN_COLOR, MAP_FRAME_COLOR } from '@/lib/photoMarker';
import { resolveMomentPhotoUrl } from '@/lib/momentPhotos';
import { cn } from '@/lib/utils';

// Stops and range helpers live in @/lib/rangeRoute (pure, tested).
export { groupStops };

/** Pin width for a label like "2" or "2·3", so grouped stops never clip. */
export const stopPinWidth = (label: string) => Math.max(24, 12 + label.length * 7);

/** A hand-drawn, slightly uneven ring: the stop number sits inside it like a numbered stop in a travel journal. */
const BADGE_RING = 'M12 2.6C17.6 2.2 21.8 6.4 21.4 12.2C21 17.8 16.8 21.6 11.6 21.3C6 21 2.4 16.8 2.7 11.4C3 6.2 7 2.9 12 2.6Z';

/** The numbered badge: gold paper, thin ink ring drawn by hand, the number in ink. */
const stopBadgeHtml = (label: string, w: number, h: number, size: number) =>
  `<div data-stop-badge style="position:relative;isolation:isolate;width:${w}px;height:${h}px"><svg viewBox="0 0 24 24" preserveAspectRatio="none" aria-hidden="true" style="position:absolute;inset:0;z-index:-1;width:100%;height:100%;overflow:visible"><path d="${BADGE_RING}" fill="${MAP_PIN_COLOR}" stroke="hsl(var(--map-ink))" stroke-width="1.4" stroke-linejoin="round" vector-effect="non-scaling-stroke" /></svg><span style="position:absolute;inset:0;z-index:1;font-family:inherit;font-size:${size}px;font-weight:700;line-height:${h}px;text-align:center;white-space:nowrap;color:hsl(var(--map-ink))">${escapeHtml(label)}</span></div>`;

/** A little flag on a pole, planted on the last stop of the day. */
const STOP_FLAG_HTML =
  '<svg data-stop-flag viewBox="0 0 14 18" aria-hidden="true" style="position:absolute;right:-9px;top:-17px;width:14px;height:18px;overflow:visible;pointer-events:none"><path d="M2 17V1.5" fill="none" stroke="hsl(var(--map-ink))" stroke-width="1.3" stroke-linecap="round" /><path d="M2.4 2C6 0.8 8.4 3.6 12.4 2.4C11.6 4.4 11.8 6 12.4 8C8.6 9 6 6.6 2.4 8Z" fill="hsl(var(--primary))" stroke="hsl(var(--map-ink))" stroke-width="1" stroke-linejoin="round" /></svg>';

/**
 * Stop without a photo: the numbered ring (see stopBadgeHtml) with a small
 * pointed corner like the photo markers. Inherits the app font.
 */
const stopIconHtml = (label: string, selected: boolean, last: boolean) => {
  const w = stopPinWidth(label) + (selected ? 6 : 0);
  const h = selected ? 30 : 24;
  return `<div style="position:relative;width:${w}px;height:${h}px;filter:drop-shadow(0 1px 4px rgba(0,0,0,.3))">${stopBadgeHtml(label, w, h, 12)}<div style="position:absolute;left:50%;bottom:-4px;width:8px;height:8px;background:${MAP_PIN_COLOR};border-right:1.5px solid hsl(var(--map-ink));border-bottom:1.5px solid hsl(var(--map-ink));transform:translateX(-50%) rotate(45deg);border-bottom-right-radius:2px;z-index:-1"></div>${last ? STOP_FLAG_HTML : ''}</div>`;
};

/** Photo marker (same look as the city map) with the stop number as a small ringed badge. */
const stopPhotoIconHtml = (photoUrl: string, label: string, place: string, selected: boolean, last: boolean) =>
  `<div style="position:relative">${photoMarkerHtml(photoUrl, MAP_PIN_COLOR, selected, place)}<div style="position:absolute;right:-8px;top:-8px">${stopBadgeHtml(label, Math.max(20, 10 + label.length * 7), 20, 11)}</div>${last ? STOP_FLAG_HTML.replace('right:-9px;top:-17px', 'left:-4px;top:-14px') : ''}</div>`;

/** The demo must never read or start a real track on this device. */
function useRouteOwner(): string | undefined {
  const { user, isDemo } = useAuth();
  return isDemo ? undefined : user?.id;
}

/** Whether recording is on for this account; follows the Settings switch. */
function useRouteRecordingFlag(owner: string | undefined): boolean {
  const [on, setOn] = useState(() => isRouteRecordingEnabled(owner));
  useEffect(() => {
    const sync = () => setOn(isRouteRecordingEnabled(owner));
    sync();
    window.addEventListener('eol:route-recording-change', sync);
    return () => window.removeEventListener('eol:route-recording-change', sync);
  }, [owner]);
  return on;
}

/** One day's stops (moments with a location) + recorded points, merged in time order. */
function useDayRoute(moments: Moment[], dayKey: string, owner: string | undefined, live: boolean) {
  const [tick, setTick] = useState(0);
  const stops = useMemo(() => stopsForDay(moments, dayKey), [moments, dayKey]);
  // Re-read recorded points when the day changes or new ones land.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const local = useMemo<RoutePoint[]>(() => getRoutePoints(owner, dayKey), [owner, dayKey, tick]);
  // Points other devices uploaded for this day (cached; one small query per day).
  const [server, setServer] = useState<{ key: string; points: RoutePoint[] }>({ key: '', points: [] });
  useEffect(() => {
    if (!owner) return;
    let cancelled = false;
    void fetchServerRoutePoints(owner, dayKey)
      .then(points => {
        if (cancelled) return;
        const key = `${owner}:${dayKey}`;
        // Same cached array → keep state, so the map doesn't redraw and re-fit.
        setServer(prev => (prev.key === key && prev.points === points ? prev : { key, points }));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [owner, dayKey, tick]);
  const tracked = useMemo(
    () => mergeRoutePoints(local, server.key === `${owner}:${dayKey}` ? server.points : []),
    [local, server, owner, dayKey],
  );
  const path = useMemo(
    () => [...tracked.map(p => ({ t: p.t, lat: p.lat, lng: p.lng })), ...stops.map(s => ({ t: s.t, lat: s.lat, lng: s.lng }))]
      .sort((a, b) => a.t - b.t),
    [tracked, stops],
  );
  // Pick up points the recorder stores while this is on screen.
  useEffect(() => {
    if (!live) return;
    const id = window.setInterval(() => setTick(n => n + 1), 30_000);
    return () => window.clearInterval(id);
  }, [live]);
  const refresh = () => setTick(n => n + 1);
  return { stops, tracked, path, refresh };
}

/** Draws a route into a Leaflet map mounted on `mapEl`. */
function useRouteMap(
  mapEl: React.RefObject<HTMLDivElement>,
  path: { lat: number; lng: number }[],
  stops: Stop[],
  fallbackCenter: [number, number] | null,
  interactive: boolean,
  selectedId: string | null = null,
  onSelect?: (id: string) => void,
  /** A month / quarter / year: lines per day and dots per place instead of one day's path. */
  range: RangeMapData | null = null,
) {
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  // Storage paths -> signed URLs, so photo markers can use a plain image tag.
  const [signed, setSigned] = useState<Record<string, string>>({});
  useEffect(() => {
    let cancelled = false;
    for (const s of stops) {
      const p = s.photos[0];
      if (!p) continue;
      void resolveMomentPhotoUrl(p).then(url => {
        if (!cancelled && url) setSigned(prev => (prev[p] === url ? prev : { ...prev, [p]: url }));
      });
    }
    return () => { cancelled = true; };
  }, [stops]);
  // Last view we fitted, so a resize can re-apply it.
  const fitRef = useRef<L.LatLngBounds | null>(null);

  useEffect(() => {
    if (!mapEl.current || mapRef.current) return;
    const map = L.map(mapEl.current, {
      zoomControl: false,
      attributionControl: true, // OpenStreetMap data needs visible credit, also on the mini map
      dragging: interactive,
      scrollWheelZoom: interactive,
      doubleClickZoom: interactive,
      touchZoom: interactive,
      boxZoom: interactive,
      keyboard: interactive,
    }).setView([20, 0], 2);
    addBasemap(map, { raster: true });
    mapRef.current = map;
    layerRef.current = L.layerGroup().addTo(map);
    markerLayerRef.current = L.layerGroup().addTo(map);
    // Leaflet caches its container size. If the map mounted while hidden or
    // mid-layout (sheet animating in, pane collapsed), tiles stay grey and the
    // view never follows a day change; re-measure whenever the box resizes.
    const el = mapEl.current;
    // Only react to a real size change, so a refit can never feed back into
    // another resize callback.
    let lastSize = '';
    const ro = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => {
          const size = `${el.clientWidth}x${el.clientHeight}`;
          if (size === lastSize) return;
          lastSize = size;
          map.invalidateSize({ animate: false });
          if (fitRef.current) map.fitBounds(fitRef.current, { padding: [28, 28], maxZoom: 16, animate: false });
        })
      : null;
    ro?.observe(el);
    return () => { ro?.disconnect(); map.stop(); map.remove(); mapRef.current = null; layerRef.current = null; markerLayerRef.current = null; };
  }, [mapEl, interactive]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    map.stop(); // cancel a zoom/pan still animating from the previous day
    map.invalidateSize({ animate: false });
    if (range) {
      // One hand-drawn line per day; colour and width live in CSS (.range-route-line), the ramp is the line's opacity.
      for (const l of range.lines) {
        L.polyline(l.pts.map(p => L.latLng(p.lat, p.lng)), { className: 'range-route-line', opacity: l.opacity, lineJoin: 'round', lineCap: 'round', smoothFactor: 1, interactive: false }).addTo(layer);
      }
      if (range.dots.length === 0) {
        fitRef.current = null;
        if (fallbackCenter) map.setView(fallbackCenter, 13, { animate: false });
        return;
      }
      fitRef.current = L.latLngBounds(range.dots.map(d => L.latLng(d.lat, d.lng)));
      map.fitBounds(fitRef.current, { padding: [28, 28], maxZoom: 16, animate: false });
      return;
    }
    if (path.length === 0) {
      fitRef.current = null;
      if (fallbackCenter) map.setView(fallbackCenter, 13, { animate: false });
      return;
    }
    const latlngs = path.map(p => L.latLng(p.lat, p.lng));
    // One calm line for the selected day (the sheet only ever holds one day's path).
    // Colour and width live in CSS (.day-route-line) so the line follows the accent token.
    const drawn = dayRouteLine(path);
    if (drawn.length > 1) {
      L.polyline(drawn.map(p => L.latLng(p.lat, p.lng)), { className: 'day-route-line', lineJoin: 'round', lineCap: 'round', smoothFactor: 0, interactive: false }).addTo(layer);
    }
    if (stops.length === 0) {
      // Recorded track only: mark where the day started and where it ends.
      const dot = (ll: L.LatLng) =>
        L.circleMarker(ll, { radius: 5, weight: 2, fillOpacity: 1, className: 'day-route-dot', interactive: false }).addTo(layer);
      dot(latlngs[0]);
      if (latlngs.length > 1) dot(latlngs[latlngs.length - 1]);
    }
    fitRef.current = L.latLngBounds(latlngs);
    map.fitBounds(fitRef.current, { padding: [28, 28], maxZoom: 16, animate: false });
  }, [path, stops, fallbackCenter, range]);

  // Markers live in their own layer so selecting one restyles it without refitting the map.
  useEffect(() => {
    const map = mapRef.current;
    const layer = markerLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    if (range) {
      // Small gold dots, bigger for places visited on more days. Capped upstream.
      for (const d of range.dots) {
        L.circleMarker(L.latLng(d.lat, d.lng), { radius: 4 + Math.min(5, d.days - 1), weight: 2, fillOpacity: 1, className: 'day-route-dot', interactive: false }).addTo(layer);
      }
      return;
    }
    const groups = groupStops(stops);
    groups.forEach((g, gi) => {
      // The last place of a day with more than one gets a little flag.
      const last = groups.length > 1 && gi === groups.length - 1;
      const rep = g.members.map(i => stops[i]).find(st => st.photos[0] && signed[st.photos[0]]) ?? stops[g.members[0]];
      const url = rep.photos[0] ? signed[rep.photos[0]] : undefined;
      const selected = g.members.some(i => stops[i].id === selectedId);
      const marker = url
        ? L.marker([g.lat, g.lng], {
            icon: L.divIcon({
              className: 'map-photo-icon',
              html: stopPhotoIconHtml(url, g.label, rep.place, selected, last),
              iconSize: selected ? [52, 62] : [42, 52],
              iconAnchor: selected ? [26, 62] : [21, 52],
            }),
            interactive,
            zIndexOffset: selected ? 1000 : 0,
          })
        : L.marker([g.lat, g.lng], {
            icon: L.divIcon({
              className: 'map-doodle-icon',
              html: stopIconHtml(g.label, selected, last),
              iconSize: [stopPinWidth(g.label), selected ? 30 : 24],
              iconAnchor: [stopPinWidth(g.label) / 2, (selected ? 30 : 24) + 5],
            }),
            interactive,
            zIndexOffset: selected ? 1000 : 0,
          });
      if (interactive) marker.on('click', () => onSelectRef.current?.((g.members.map(i => stops[i]).find(st => st.id === selectedId) ?? stops[g.members[0]]).id));
      marker.addTo(layer);
    });
  }, [stops, signed, selectedId, interactive, range]);

  // A stop chosen from the list brings its marker to the middle of the map.
  useEffect(() => {
    const map = mapRef.current;
    const st = stops.find(x => x.id === selectedId);
    if (!map || !st) return;
    // Land the marker in the upper part of the map, clear of the detail card over its lower half.
    const zoom = map.getZoom();
    const target = map.project(L.latLng(st.lat, st.lng), zoom).add([0, map.getSize().y * 0.2]);
    map.panTo(map.unproject(target, zoom), { animate: true });
  }, [selectedId, stops]);
}

/**
 * Desktop Recap side card: the selected day's route as a small, still map.
 * Hidden when the day has no locations. Click opens the full Day route sheet.
 */
export function DayRouteCard({ moments, allMoments, dayKey }: { moments: Moment[]; allMoments?: Moment[]; dayKey: string }) {
  const { lang } = useLanguage();
  const zh = lang === 'zh';
  const owner = useRouteOwner();
  const isToday = dayKey === localDayKey(Date.now());
  // Today keeps polling (cache-throttled to one small query per 5 min) so a
  // route the phone records shows up here even when this device isn't recording.
  const live = isToday && !!owner;
  const { stops, tracked, path } = useDayRoute(moments, dayKey, owner, live);
  const [open, setOpen] = useState(false);

  if (path.length === 0) return null;
  const summary = [
    stops.length > 0 ? (zh ? `${stops.length} 个地点` : `${stops.length} ${stops.length === 1 ? 'place' : 'places'}`) : '',
    tracked.length > 0 ? (zh ? `${tracked.length} 个位置点` : `${tracked.length} points`) : '',
  ].filter(Boolean).join(' · ');

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="block w-full rounded-2xl border border-border/40 bg-card p-4 text-left transition-colors hover:border-border/70"
      >
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[17px] font-semibold tracking-tight text-foreground">{zh ? (isToday ? '今天的路线' : '这天的路线') : (isToday ? "Today's route" : 'Route')}</span>
          <span className="text-footnote text-muted-foreground">{summary}</span>
        </div>
        <div className="mt-3 overflow-hidden rounded-xl">
          <RouteMiniMap path={path} stops={stops} />
        </div>
      </button>
      {open && <DayRouteSheet moments={allMoments ?? moments} initialDayKey={dayKey} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Mounted only once there is a route, so Leaflet always gets a sized container. */
function RouteMiniMap({ path, stops }: { path: { lat: number; lng: number }[]; stops: Stop[] }) {
  const mapEl = useRef<HTMLDivElement | null>(null);
  useRouteMap(mapEl, path, stops, null, false);
  // The basemap is dimmed and desaturated so the route, not the road network, reads first.
  return (
    <div
      ref={mapEl}
      className="pointer-events-none h-40 w-full !bg-background [&_.leaflet-tile-pane]:opacity-70 [&_.leaflet-tile-pane]:saturate-50 [&_.leaflet-control-attribution]:!bg-background/60 [&_.leaflet-control-attribution]:!text-caption2 [&_.leaflet-control-attribution]:!leading-tight [&_.leaflet-control-attribution]:!text-muted-foreground"
    />
  );
}

const EMPTY_PATH: { lat: number; lng: number }[] = [];
const EMPTY_STOPS: Stop[] = [];

type Mode = 'day' | RangeKind;
const MODES: Mode[] = ['day', 'month', 'quarter', 'year'];
const MODE_LABEL: Record<Mode, { en: string; zh: string }> = {
  day: { en: 'Day', zh: '日' },
  month: { en: 'Month', zh: '月' },
  quarter: { en: 'Quarter', zh: '季' },
  year: { en: 'Year', zh: '年' },
};

const formatKm = (km: number) => (km < 10 ? km.toFixed(1) : Math.round(km).toLocaleString('en-US'));

/** The range's numbers on a small tilted paper card, in the Recap's hand-journal style. */
function RangeSummaryCard({ summary, zh }: { summary: RangeSummary; zh: boolean }) {
  const rows: { key: string; text: string }[] = [];
  if (summary.top) {
    rows.push({
      key: 'top',
      text: zh ? `去得最多：${summary.top.name}（${summary.top.days} 天）` : `Most visited: ${summary.top.name} (${summary.top.days} days)`,
    });
  }
  if (summary.farthest) {
    const km = formatKm(summary.farthest.km);
    rows.push({ key: 'far', text: zh ? `最远：${summary.farthest.name}，${km} 公里外` : `Farthest: ${summary.farthest.name}, ${km} km away` });
  }
  if (summary.cities >= 2) rows.push({ key: 'cities', text: zh ? `${summary.cities} 个城市` : `${summary.cities} cities` });
  const chips = summary.ranked.slice(0, 5);
  return (
    <div data-testid="day-route-range-summary" className="relative mt-4 -rotate-1 rounded-xl border border-border/50 bg-card px-3.5 pb-3.5 pt-3 shadow-[0_1px_2px_hsl(var(--foreground)/0.06),0_8px_16px_-10px_hsl(var(--foreground)/0.22)] motion-reduce:rotate-0">
      <WashiTape corner="right" tilt={-4} />
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5">
        <p className="relative text-title3 text-foreground">
          {zh ? `${summary.places} 个地点` : `${summary.places} ${summary.places === 1 ? 'place' : 'places'}`}
          <DoodleUnderline variant={summary.places} animate={false} />
        </p>
        <p className="text-subhead text-muted-foreground">
          {zh ? `出门 ${summary.days} 天` : `${summary.days} ${summary.days === 1 ? 'day' : 'days'} out`}
        </p>
      </div>
      {rows.length > 0 && (
        <ul className="mt-2.5 space-y-1.5">
          {rows.map((r, i) => (
            <li key={r.key} className="flex items-start gap-2 text-footnote text-foreground">
              <DoodleNode color="hsl(var(--primary))" variant={i + 1} className="mt-1.5" />
              <span className="min-w-0 break-words">{r.text}</span>
            </li>
          ))}
        </ul>
      )}
      {chips.length > 1 && (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label={zh ? '常去的地点' : 'Places'}>
          {chips.map((p, i) => (
            <li
              key={`${p.lat},${p.lng}`}
              className="max-w-full rotate-[var(--tilt)] truncate rounded-lg border border-border/50 bg-background px-2 py-1 text-footnote text-foreground motion-reduce:rotate-0"
              style={{ '--tilt': `${tiltFor(`${p.name}:${i}`)}deg` } as React.CSSProperties}
            >
              {p.name}
              {p.days > 1 && <span className="ml-1 tabular-nums text-muted-foreground">{p.days}</span>}
            </li>
          ))}
        </ul>
      )}
      {/* The ramp on the map: earlier days fade, later days are inked in. */}
      <div className="mt-3 flex items-center gap-2 text-caption2 text-muted-foreground" aria-hidden>
        <span>{zh ? '较早' : 'Earlier'}</span>
        <svg viewBox="0 0 60 6" className="h-1.5 w-16 overflow-visible" fill="none">
          {[0.3, 0.45, 0.6, 0.75, 0.9].map((o, i) => (
            <path key={o} d={`M${i * 12 + 1} ${i % 2 ? 4 : 2.5} C${i * 12 + 4} ${i % 2 ? 1.5 : 4.5} ${i * 12 + 8} ${i % 2 ? 4.5 : 1.5} ${i * 12 + 11} ${i % 2 ? 2.5 : 4}`} stroke="hsl(var(--globe-pin))" strokeOpacity={o} strokeWidth={2.2} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        <span>{zh ? '较近' : 'Later'}</span>
      </div>
    </div>
  );
}

export function DayRouteSheet({ moments, onClose, initialDayKey }: { moments: Moment[]; onClose: () => void; initialDayKey?: string }) {
  const { lang } = useLanguage();
  const zh = lang === 'zh';
  const { formatDate } = useDateLocale();
  const owner = useRouteOwner();
  const todayKey = localDayKey(Date.now());
  const [dayKey, setDayKey] = useState(initialDayKey ?? todayKey);
  const [mode, setMode] = useState<Mode>('day');
  // Any day inside the period shown in Month / Quarter / Year.
  const [anchor, setAnchor] = useState(initialDayKey ?? todayKey);
  const range: RangeKind | null = mode === 'day' ? null : mode;
  // Recording is switched in Settings; here it only decides whether to keep polling.
  const recording = useRouteRecordingFlag(owner);
  const [pickerOpen, setPickerOpen] = useState(false);
  // Days that have at least one place, highlighted in the picker.
  const routeDayKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const m of moments) if (m.location && m.date) keys.add(m.date.slice(0, 10));
    return keys;
  }, [moments]);
  const routeDays = useMemo(() => [...routeDayKeys].map(k => parseISO(k)), [routeDayKeys]);
  const mapEl = useRef<HTMLDivElement | null>(null);
  // A range is drawn from the moments in memory only: recorded points are per-day and
  // never asked for here, so Month / Quarter / Year cost the server nothing.
  const { stops, tracked, path, refresh } = useDayRoute(moments, dayKey, range ? undefined : owner, recording && !range);

  const bounds = useMemo(() => (range ? rangeBounds(range, anchor) : null), [range, anchor]);
  const rangeDays = useMemo(() => (bounds ? stopsByDay(moments, bounds.start, bounds.end) : []), [moments, bounds]);
  const summary = useMemo(() => summarizeRange(rangeDays), [rangeDays]);
  const mapData = useMemo(() => (range ? rangeMapData(rangeDays, summary) : null), [range, rangeDays, summary]);

  // With nothing for the day, open on the last place you recorded, not a fixed city.
  const fallbackCenter = useMemo<[number, number] | null>(() => {
    let best: Moment | null = null;
    for (const m of moments) {
      if (!m.location) continue;
      if (!best || (m.createdAt || '') > (best.createdAt || '')) best = m;
    }
    return best?.location ? [best.location.lat, best.location.lng] : null;
  }, [moments]);
  // The stop whose detail card is open; tapping a marker or a row sets it.
  const [pick, setPick] = useState<{ dayKey: string; id: string } | null>(null);
  const selectedId = !range && pick && pick.dayKey === dayKey ? pick.id : null;
  const selectStop = (id: string) => setPick({ dayKey, id });
  useRouteMap(mapEl, range ? EMPTY_PATH : path, range ? EMPTY_STOPS : stops, fallbackCenter, true, selectedId, selectStop, mapData);
  // The day's places, in order, once each: the signboard over the map names them.
  const signboardPlaces = useMemo(() => {
    const names = [...new Set(stops.map(st => st.place.trim()).filter(Boolean))];
    return names.length > 2 ? [...names.slice(0, 2), `+${names.length - 2}`] : names;
  }, [stops]);
  const selectedStop = stops.find(s => s.id === selectedId) ?? null;
  const selectedNo = selectedStop ? stops.indexOf(selectedStop) + 1 : 0;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const clearDay = () => {
    if (!owner) return;
    clearRouteDay(owner, dayKey);
    void deleteServerRouteDay(owner, dayKey).then(ok => {
      if (!ok) toast.error(zh ? '云端的位置点没删掉，请稍后再试' : "Couldn't clear the synced points. Try again later.");
      refresh();
    });
  };

  const chooseMode = (next: Mode) => {
    if (next === mode) return;
    if (mode === 'day') setAnchor(dayKey);
    setMode(next);
  };

  const isToday = dayKey === todayKey;
  const dayLabel = formatDate(parseISO(dayKey), zh ? 'M月d日 EEE' : 'EEE, MMM d');
  const periodLabel = range
    ? rangeLabel(range, anchor, zh, (y, m) => formatDate(new Date(y, m - 1, 1), zh ? 'yyyy年M月' : 'MMMM yyyy'))
    : '';
  const unitEn = range ?? 'month';
  const canNext = !!bounds && bounds.end < todayKey;
  const moveRange = (dir: -1 | 1) => { if (range) setAnchor(shiftRange(range, anchor, dir)); };

  return createPortal(
    <div className="fixed inset-0 z-[240] flex flex-col bg-background" role="dialog" aria-label={zh ? '一天的路线' : 'Day route'}>
      <div className="relative flex items-center justify-center border-b border-border/40 px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        {/* Same back control as the place sheet. */}
        <button
          type="button"
          onClick={onClose}
          className="absolute left-1.5 flex h-9 items-center text-[17px] text-primary active:opacity-50"
        >
          <ChevronLeft size={26} strokeWidth={2.4} className="-mr-0.5" />
          {zh ? '足迹' : 'Map'}
        </button>
        {range ? (
          <h2 className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => moveRange(-1)}
              aria-label={zh ? `上一${MODE_LABEL[range].zh}` : `Previous ${unitEn}`}
              className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground active:opacity-50"
            >
              <ChevronLeft size={20} />
            </button>
            <span className="relative min-w-[6.5rem] px-1 text-center text-headline text-foreground" aria-live="polite">
              {periodLabel}
              <DoodleUnderline key={`${range}:${anchor}`} variant={anchor.length + (bounds?.start.charCodeAt(6) ?? 0)} />
            </span>
            <button
              type="button"
              onClick={() => moveRange(1)}
              disabled={!canNext}
              aria-label={zh ? `下一${MODE_LABEL[range].zh}` : `Next ${unitEn}`}
              className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground active:opacity-50 disabled:opacity-30"
            >
              <ChevronRight size={20} />
            </button>
          </h2>
        ) : (
        <h2>
          <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={zh ? `选择日期，当前 ${dayLabel}` : `Choose a day, showing ${dayLabel}`}
                className="relative inline-flex items-center justify-center gap-1.5 rounded-full px-2 py-1 text-headline text-foreground active:opacity-60"
              >
                <span className="relative">
                  {dayLabel}
                  <DoodleUnderline key={dayKey} variant={parseISO(dayKey).getDate()} />
                </span>
                <CalendarDays size={15} className="text-muted-foreground" aria-hidden />
              </button>
            </PopoverTrigger>
            <PopoverContent align="center" className="z-[250] w-auto p-0">
              <Calendar
                mode="single"
                selected={parseISO(dayKey)}
                defaultMonth={parseISO(dayKey)}
                onSelect={d => {
                  if (!d) return;
                  setDayKey(format(d, 'yyyy-MM-dd'));
                  setPickerOpen(false);
                }}
                disabled={{ after: new Date() }}
                modifiers={{ hasRoute: routeDays }}
                modifiersClassNames={{ hasRoute: 'font-bold text-primary' }}
              />
              {!isToday && (
                <button
                  type="button"
                  onClick={() => { setDayKey(todayKey); setPickerOpen(false); }}
                  className="mb-3 ml-3 rounded-full px-3 py-1 text-footnote font-medium text-primary active:opacity-60"
                >
                  {zh ? '回到今天' : 'Today'}
                </button>
              )}
            </PopoverContent>
          </Popover>
        </h2>
        )}
      </div>

      {/* Day | Month | Quarter | Year. Ranges come from the moments already loaded. */}
      <div className="flex justify-center border-b border-border/40 py-1.5">
        <div role="group" aria-label={zh ? '路线范围' : 'Route range'} className="inline-flex rounded-full bg-secondary/60 p-0.5">
          {MODES.map(k => (
            <button
              key={k}
              type="button"
              onClick={() => chooseMode(k)}
              aria-pressed={mode === k}
              className={cn(
                'rounded-full px-3.5 py-1 text-footnote font-medium transition-colors active:opacity-60',
                mode === k ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground',
              )}
            >
              <span className="relative">
                {zh ? MODE_LABEL[k].zh : MODE_LABEL[k].en}
                {mode === k && <DoodleUnderline animate={false} variant={MODES.indexOf(k)} />}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Same week strip as the Calendar: the selected day is circled, days with a place get a dot. */}
      {!range && (
        <div className="border-b border-border/40 py-1" data-testid="day-route-week">
          <WeekDateBar
            selectedDate={parseISO(dayKey)}
            onDateSelect={d => { if (format(d, 'yyyy-MM-dd') <= todayKey) setDayKey(format(d, 'yyyy-MM-dd')); }}
            recordedDates={routeDayKeys}
            todayDate={parseISO(todayKey)}
            circleSelected
          />
        </div>
      )}

      <div className={cn('relative shrink-0', range ? 'h-[44vh] lg:h-[54vh]' : 'h-[52vh] lg:h-[60vh]')}>
        <div ref={mapEl} className="absolute inset-0" />
        {!range && signboardPlaces.length > 0 && (
          <div
            data-testid="day-route-signboard"
            className="pointer-events-none absolute left-1/2 top-2 z-[500] max-w-[78%] -translate-x-1/2 -rotate-1 rounded-md border-2 border-foreground/45 bg-card px-4 py-1 shadow-md"
          >
            <span aria-hidden className="absolute left-1.5 top-1/2 h-1 w-1 -translate-y-1/2 rounded-full bg-foreground/45" />
            <span aria-hidden className="absolute right-1.5 top-1/2 h-1 w-1 -translate-y-1/2 rounded-full bg-foreground/45" />
            <p className="truncate text-center font-serif text-subhead font-semibold text-foreground">{signboardPlaces.join(' · ')}</p>
          </div>
        )}
        {selectedStop && (
          <div
            role="region"
            aria-label={zh ? '地点详情' : 'Stop details'}
            data-testid="day-route-stop-card"
            className="absolute inset-x-3 bottom-3 z-[500] max-h-[60%] overflow-y-auto rounded-2xl border border-border/50 bg-card p-3.5 shadow-lg"
          >
            <div className="flex items-start gap-2">
              <span className="mt-0.5 flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1 text-caption2 font-semibold text-primary-foreground">{selectedNo}</span>
              <div className="min-w-0 flex-1">
                <p className="text-headline text-foreground">{selectedStop.place}</p>
                {selectedStop.t > 0 && <p className="text-footnote tabular-nums text-muted-foreground">{formatDate(new Date(selectedStop.t), 'p')}</p>}
              </div>
              <button
                type="button"
                onClick={() => setPick(null)}
                aria-label={zh ? '关闭' : 'Close'}
                className="-m-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground active:opacity-50"
              >
                <X size={16} />
              </button>
            </div>
            {selectedStop.text && <p className="mt-2 whitespace-pre-wrap break-words text-subhead text-foreground">{selectedStop.text}</p>}
            {selectedStop.detail && <p className="mt-1 whitespace-pre-wrap break-words text-footnote text-muted-foreground">{selectedStop.detail}</p>}
            {selectedStop.photos.length > 0 && (
              <div className="mt-2.5 flex gap-2 overflow-x-auto">
                {selectedStop.photos.map((ph, pi) => (
                  <span key={`${ph}-${pi}`} className="h-28 w-28 shrink-0 overflow-hidden rounded-xl bg-secondary/50">
                    <StorageImage src={ph} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3 lg:mx-auto lg:w-full lg:max-w-[720px]">
        {range && (
          rangeDays.length === 0 ? (
            <p className="mt-6 text-center text-footnote text-muted-foreground">
              {zh ? `这${MODE_LABEL[range].zh}还没有地点` : `No places this ${range}`}
            </p>
          ) : (
            <RangeSummaryCard summary={summary} zh={zh} />
          )
        )}

        {!range && tracked.length > 0 && (
          <div className="mt-3 flex items-center justify-between px-1 text-footnote text-muted-foreground">
            <span>{zh ? `这天记录了 ${tracked.length} 个位置点` : `${tracked.length} recorded ${tracked.length === 1 ? 'point' : 'points'} this day`}</span>
            <button type="button" onClick={clearDay} className="text-destructive active:opacity-50">
              {zh ? '清除' : 'Clear'}
            </button>
          </div>
        )}

        {!range && path.length === 0 && (
          <p className="mt-6 text-center text-footnote text-muted-foreground">
            {zh ? '这天还没有位置记录' : 'No locations for this day yet'}
          </p>
        )}

        {!range && stops.length > 0 && (
          <ol data-testid="day-route-stops" className="relative mt-3">
            {/* The day's path, drawn by hand; each stop is a node on it, and every stop is a small paper card. */}
            <DoodleWavyLine
              key={dayKey}
              waves={Math.max(2, stops.length)}
              variant={parseISO(dayKey).getDate()}
              className="bottom-5 left-[5.5rem] top-5"
            />
            {stops.map((s, i) => (
              <li
                key={s.id}
                data-testid="day-route-stop"
                data-selected={s.id === selectedId ? 'true' : undefined}
                className="py-1.5"
                style={{ '--tilt': `${tiltFor(s.id)}deg` } as React.CSSProperties}
              >
                <button
                  type="button"
                  onClick={() => selectStop(s.id)}
                  aria-pressed={s.id === selectedId}
                  className={cn(
                    'relative flex w-full rotate-[var(--tilt)] items-start gap-2 rounded-xl border bg-card px-3 py-2.5 text-left shadow-[0_1px_2px_hsl(var(--foreground)/0.06),0_8px_16px_-10px_hsl(var(--foreground)/0.22)] transition-colors active:opacity-60 motion-reduce:rotate-0',
                    s.id === selectedId ? 'border-primary/60 bg-primary/10' : 'border-border/50',
                  )}
                >
                  {i === 0 && <WashiTape corner={tapeCornerFor(s.id)} tilt={tapeTiltFor(s.id)} />}
                  {/* The time is ticked in by hand: a short wobbly stroke under it. */}
                  <span className="relative w-12 shrink-0 pt-0.5 text-right text-footnote tabular-nums text-muted-foreground">
                    {s.t ? <span className="relative inline-block">{formatDate(new Date(s.t), 'p')}<DoodleUnderline animate={false} variant={i} className="opacity-60" /></span> : ''}
                  </span>
                  <span className="relative z-10 flex h-5 w-5 shrink-0 items-center justify-center">
                    <DoodleNode color="hsl(var(--primary))" variant={i} className="absolute inset-0 h-5 w-5" />
                    <span className="relative text-caption2 font-semibold leading-none text-primary-foreground">{i + 1}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-subhead text-foreground">{s.place}</span>
                    {s.text && (
                      <span className="flex items-center gap-1 text-footnote text-muted-foreground">
                        {s.emoji && <span className="flex-shrink-0 leading-none"><DoodleEmoji emoji={s.emoji} /></span>}
                        <span className="truncate">{s.text}</span>
                      </span>
                    )}
                  </span>
                  {s.photos[0] && (
                    <span className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border-2 border-background bg-secondary/50 shadow-sm">
                      <StorageImage src={s.photos[0]} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>,
    document.body,
  );
}
