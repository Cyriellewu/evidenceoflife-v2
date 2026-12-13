import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { format, parseISO } from 'date-fns';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { CalendarDays, ChevronLeft, X } from 'lucide-react';
import { Moment } from '@/types';
import { useLanguage } from '@/hooks/useLanguage';
import { useAuth } from '@/hooks/useAuth';
import { useDateLocale } from '@/hooks/useDateLocale';
import { Calendar } from '@/components/ui/calendar';
import { WeekDateBar } from '@/components/WeekDateBar';
import { DoodleNode, DoodleWavyLine } from '@/components/DoodleCircle';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { toast } from 'sonner';
import { StorageImage } from '@/components/StorageImage';
import { addBasemap } from '@/lib/mapBasemap';
import { deleteServerRouteDay, fetchServerRoutePoints, mergeRoutePoints } from '@/lib/routeSync';
import {
  clearRouteDay,
  getRoutePoints,
  isRouteRecordingEnabled,
  distanceM,
  localDayKey,
  type RoutePoint,
} from '@/lib/routeRecorder';
import { dayRouteLine } from '@/lib/doodleRoute';
import { parseSubtitleDetail } from '@/components/views/today/todayHelpers';
import { photoMarkerHtml, escapeHtml, MAP_PIN_COLOR, MAP_FRAME_COLOR } from '@/lib/photoMarker';
import { resolveMomentPhotoUrl } from '@/lib/momentPhotos';
import { cn } from '@/lib/utils';

interface Stop {
  id: string;
  t: number;
  lat: number;
  lng: number;
  text: string;
  /** The note under the title, when there is one. */
  detail: string;
  place: string;
  photos: string[];
}

function stopsForDay(moments: Moment[], dayKey: string): Stop[] {
  return moments
    .filter(m => m.location && m.date?.slice(0, 10) === dayKey)
    .map(m => {
      const iso = m.timer_started_at || m.createdAt;
      const { subtitle, detail } = parseSubtitleDetail(m.text);
      return {
        id: m.id,
        t: iso ? parseISO(iso).getTime() : 0,
        lat: m.location!.lat,
        lng: m.location!.lng,
        text: subtitle.trim() || m.emoji || '',
        detail: detail?.trim() ?? '',
        place: m.location!.name,
        photos: (m.photos ?? []).filter((p): p is string => typeof p === 'string' && p.length > 0),
      };
    })
    .filter(s => Number.isFinite(s.lat) && Number.isFinite(s.lng))
    .sort((a, b) => a.t - b.t);
}

/** Pin width for a label like "2" or "2·3", so grouped stops never clip. */
export const stopPinWidth = (label: string) => Math.max(24, 12 + label.length * 7);

/**
 * Stop without a photo: a small hand-drawn blob with a pointed corner (like the
 * photo markers) and the stop number inside. Inherits the app font.
 */
const stopIconHtml = (label: string, selected: boolean) => {
  const w = stopPinWidth(label) + (selected ? 6 : 0);
  const h = selected ? 30 : 24;
  return `<div style="position:relative;width:${w}px;height:${h}px;filter:drop-shadow(0 1px 4px rgba(0,0,0,.3))"><div style="width:100%;height:100%;padding:0 5px;box-sizing:border-box;border-radius:52% 48% 50% 50% / 55% 50% 50% 45%;background:${MAP_PIN_COLOR};color:hsl(var(--map-ink));font-family:inherit;font-size:12px;font-weight:700;line-height:${h - 4}px;text-align:center;white-space:nowrap;border:2px solid ${MAP_FRAME_COLOR}">${escapeHtml(label)}</div><div style="position:absolute;left:50%;bottom:-5px;width:9px;height:9px;background:${MAP_PIN_COLOR};border-right:2px solid ${MAP_FRAME_COLOR};border-bottom:2px solid ${MAP_FRAME_COLOR};transform:translateX(-50%) rotate(45deg);border-bottom-right-radius:2px"></div></div>`;
};

/** Photo marker (same look as the city map) with the stop number as a small badge. */
const stopPhotoIconHtml = (photoUrl: string, label: string, place: string, selected: boolean) =>
  `<div style="position:relative">${photoMarkerHtml(photoUrl, MAP_PIN_COLOR, selected, place)}<span style="position:absolute;right:-6px;top:-6px;min-width:18px;height:18px;padding:0 4px;box-sizing:border-box;border-radius:9px;background:${MAP_PIN_COLOR};color:hsl(var(--map-ink));border:2px solid ${MAP_FRAME_COLOR};font-family:inherit;font-size:11px;font-weight:700;line-height:14px;text-align:center;white-space:nowrap">${escapeHtml(label)}</span></div>`;

/**
 * Stops within ~80 m share one pin instead of stacking on top of each other.
 * The label lists every stop number at that spot ("2·3", "1·4"), so a return
 * visit isn't hidden behind a range; long runs collapse to "2–6".
 */
export function groupStops(stops: { lat: number; lng: number }[]): { lat: number; lng: number; label: string; members: number[] }[] {
  const groups: { lat: number; lng: number; nums: number[] }[] = [];
  stops.forEach((s, i) => {
    const near = groups.find(g => distanceM(g, s) < 80);
    if (near) near.nums.push(i + 1);
    else groups.push({ lat: s.lat, lng: s.lng, nums: [i + 1] });
  });
  return groups.map(g => {
    const { nums } = g;
    const consecutive = nums.every((n, k) => k === 0 || n === nums[k - 1] + 1);
    const label = nums.length <= 3 ? nums.join('·') : consecutive ? `${nums[0]}–${nums[nums.length - 1]}` : `${nums.slice(0, 2).join('·')}+${nums.length - 2}`;
    return { lat: g.lat, lng: g.lng, label, members: nums.map(n => n - 1) };
  });
}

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
  }, [path, stops, fallbackCenter]);

  // Markers live in their own layer so selecting one restyles it without refitting the map.
  useEffect(() => {
    const map = mapRef.current;
    const layer = markerLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    groupStops(stops).forEach(g => {
      const rep = g.members.map(i => stops[i]).find(st => st.photos[0] && signed[st.photos[0]]) ?? stops[g.members[0]];
      const url = rep.photos[0] ? signed[rep.photos[0]] : undefined;
      const selected = g.members.some(i => stops[i].id === selectedId);
      const marker = url
        ? L.marker([g.lat, g.lng], {
            icon: L.divIcon({
              className: 'map-photo-icon',
              html: stopPhotoIconHtml(url, g.label, rep.place, selected),
              iconSize: selected ? [52, 62] : [42, 52],
              iconAnchor: selected ? [26, 62] : [21, 52],
            }),
            interactive,
            zIndexOffset: selected ? 1000 : 0,
          })
        : L.marker([g.lat, g.lng], {
            icon: L.divIcon({
              className: 'map-doodle-icon',
              html: stopIconHtml(g.label, selected),
              iconSize: [stopPinWidth(g.label), selected ? 30 : 24],
              iconAnchor: [stopPinWidth(g.label) / 2, (selected ? 30 : 24) + 5],
            }),
            interactive,
            zIndexOffset: selected ? 1000 : 0,
          });
      if (interactive) marker.on('click', () => onSelectRef.current?.((g.members.map(i => stops[i]).find(st => st.id === selectedId) ?? stops[g.members[0]]).id));
      marker.addTo(layer);
    });
  }, [stops, signed, selectedId, interactive]);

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

export function DayRouteSheet({ moments, onClose, initialDayKey }: { moments: Moment[]; onClose: () => void; initialDayKey?: string }) {
  const { lang } = useLanguage();
  const zh = lang === 'zh';
  const { formatDate } = useDateLocale();
  const owner = useRouteOwner();
  const todayKey = localDayKey(Date.now());
  const [dayKey, setDayKey] = useState(initialDayKey ?? todayKey);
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
  const { stops, tracked, path, refresh } = useDayRoute(moments, dayKey, owner, recording);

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
  const selectedId = pick && pick.dayKey === dayKey ? pick.id : null;
  const selectStop = (id: string) => setPick({ dayKey, id });
  useRouteMap(mapEl, path, stops, fallbackCenter, true, selectedId, selectStop);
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

  const isToday = dayKey === todayKey;
  const dayLabel = formatDate(parseISO(dayKey), zh ? 'M月d日 EEE' : 'EEE, MMM d');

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
        <h2>
          <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={zh ? `选择日期，当前 ${dayLabel}` : `Choose a day, showing ${dayLabel}`}
                className="inline-flex items-center justify-center gap-1.5 rounded-full px-2 py-1 text-headline text-foreground active:opacity-60"
              >
                {dayLabel}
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
      </div>

      {/* Same week strip as the Calendar: the selected day is circled, days with a place get a dot. */}
      <div className="border-b border-border/40 py-1" data-testid="day-route-week">
        <WeekDateBar
          selectedDate={parseISO(dayKey)}
          onDateSelect={d => { if (format(d, 'yyyy-MM-dd') <= todayKey) setDayKey(format(d, 'yyyy-MM-dd')); }}
          recordedDates={routeDayKeys}
          todayDate={parseISO(todayKey)}
          circleSelected
        />
      </div>

      <div className="relative h-[52vh] shrink-0 lg:h-[60vh]">
        <div ref={mapEl} className="absolute inset-0" />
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
        {tracked.length > 0 && (
          <div className="mt-3 flex items-center justify-between px-1 text-footnote text-muted-foreground">
            <span>{zh ? `这天记录了 ${tracked.length} 个位置点` : `${tracked.length} recorded ${tracked.length === 1 ? 'point' : 'points'} this day`}</span>
            <button type="button" onClick={clearDay} className="text-destructive active:opacity-50">
              {zh ? '清除' : 'Clear'}
            </button>
          </div>
        )}

        {path.length === 0 && (
          <p className="mt-6 text-center text-footnote text-muted-foreground">
            {zh ? '这天还没有位置记录' : 'No locations for this day yet'}
          </p>
        )}

        {stops.length > 0 && (
          <ol data-testid="day-route-stops" className="relative mt-3">
            {/* The day's path, drawn by hand; each stop is a node on it. */}
            <DoodleWavyLine
              key={dayKey}
              waves={Math.max(2, stops.length)}
              variant={parseISO(dayKey).getDate()}
              className="bottom-5 left-[4.625rem] top-5"
            />
            {stops.map((s, i) => (
              <li key={s.id} data-testid="day-route-stop" data-selected={s.id === selectedId ? 'true' : undefined}>
                <button
                  type="button"
                  onClick={() => selectStop(s.id)}
                  aria-pressed={s.id === selectedId}
                  className={cn('flex w-full items-start gap-2 rounded-xl py-2.5 text-left transition-colors active:opacity-60', s.id === selectedId && 'bg-primary/10')}
                >
                  <span className="w-14 shrink-0 pt-0.5 text-right text-footnote tabular-nums text-muted-foreground">
                    {s.t ? formatDate(new Date(s.t), 'p') : ''}
                  </span>
                  <span className="relative z-10 flex h-5 w-5 shrink-0 items-center justify-center">
                    <DoodleNode color="hsl(var(--primary))" variant={i} className="absolute inset-0 h-5 w-5" />
                    <span className="relative text-caption2 font-semibold leading-none text-primary-foreground">{i + 1}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-subhead text-foreground">{s.place}</span>
                    {s.text && <span className="block truncate text-footnote text-muted-foreground">{s.text}</span>}
                  </span>
                  {s.photos[0] && (
                    <span className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-secondary/50">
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
