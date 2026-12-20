import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { X } from 'lucide-react';
import { DoodlePin } from '@/components/DoodleIcons';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { reversePlace } from '@/lib/geoClient';
import { sanitizePlaceName } from '@/lib/geoPlaceName';
import { addBasemap } from '@/lib/mapBasemap';
import { formatCoordinates, loadGazetteer, placeNameFromCoords } from '@/lib/placeGeo';
import { useBackToCloseWhileMounted } from '@/hooks/useBackToClose';

export interface PickedPlace {
  name: string;
  lat: number;
  lng: number;
}

interface LocationMapPickerProps {
  /** GPS fix or the moment's current place; null falls back to a world view. */
  initialCenter: { lat: number; lng: number } | null;
  onConfirm: (place: PickedPlace) => void;
  onCancel: () => void;
}

const GEOCODE_DEBOUNCE_MS = 500;
const WORLD_VIEW: [number, number] = [20, 0];

/** Free map with a fixed pin: drag the map, the place under the pin is the choice. */
export function LocationMapPicker({ initialCenter, onConfirm, onCancel }: LocationMapPickerProps) {
  const { lang } = useLanguage();
  // Back cancels the picker only, not the editor it was opened from.
  useBackToCloseWhileMounted(onCancel);
  const { isDemo } = useAuth();
  const zh = lang === 'zh';
  const mapEl = useRef<HTMLDivElement>(null);
  const start = initialCenter ?? { lat: WORLD_VIEW[0], lng: WORLD_VIEW[1] };
  const [center, setCenter] = useState<{ lat: number; lng: number }>(start);
  const [name, setName] = useState(() => (isDemo ? formatCoordinates(start.lat, start.lng) : ''));
  const [resolving, setResolving] = useState(false);
  // Once the person types, geocoding must never overwrite their words.
  const editedRef = useRef(false);
  const requestRef = useRef(0);
  const firstRef = useRef(true);

  useEffect(() => {
    if (!mapEl.current) return;
    const map = L.map(mapEl.current, { zoomControl: false, attributionControl: true })
      .setView(initialCenter ? [initialCenter.lat, initialCenter.lng] : WORLD_VIEW, initialCenter ? 16 : 3);
    addBasemap(map, { raster: true });
    const onMoveEnd = () => {
      const c = map.getCenter();
      setCenter({ lat: c.lat, lng: c.lng });
    };
    map.on('moveend', onMoveEnd);
    const el = mapEl.current;
    // The sheet animates in; tiles stay grey unless the size is re-measured.
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => map.invalidateSize({ animate: false })) : null;
    ro?.observe(el);
    return () => { ro?.disconnect(); map.off('moveend', onMoveEnd); map.stop(); map.remove(); };
    // The map is created once; later centre changes come from the person dragging it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (isDemo) {
      if (!editedRef.current) setName(formatCoordinates(center.lat, center.lng));
      return;
    }
    // The opening view is the fix we were handed; only a drag needs a lookup.
    if (firstRef.current) {
      firstRef.current = false;
      if (!initialCenter) return;
    }
    const id = ++requestRef.current;
    const handle = window.setTimeout(() => {
      setResolving(true);
      reversePlace({ lat: center.lat, lng: center.lng, lang })
        .then(async (r) => {
          const found = sanitizePlaceName(r.name, '') || sanitizePlaceName(r.city ?? '', '');
          if (!found) await loadGazetteer();
          if (id !== requestRef.current || editedRef.current) return;
          // Remote spot with no named place: "Near Svolvær" before raw coordinates.
          setName(found || placeNameFromCoords(center.lat, center.lng, lang));
        })
        .catch(() => {
          if (id !== requestRef.current || editedRef.current) return;
          void loadGazetteer().then(() => {
            if (id === requestRef.current && !editedRef.current) setName(placeNameFromCoords(center.lat, center.lng, lang));
          });
        })
        .finally(() => {
          if (id === requestRef.current) setResolving(false);
        });
    }, GEOCODE_DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [center, isDemo, lang, initialCenter]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onCancel(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const trimmed = name.trim();
  const confirm = useCallback(() => {
    if (!trimmed) return;
    onConfirm({ name: trimmed, lat: center.lat, lng: center.lng });
  }, [trimmed, center, onConfirm]);

  const title = zh ? '在地图上选择' : 'Choose on map';
  const label = isDemo
    ? formatCoordinates(center.lat, center.lng)
    : resolving
      ? (zh ? '正在查找地址…' : 'Finding the address…')
      : (trimmed || placeNameFromCoords(center.lat, center.lng, lang));

  return createPortal(
    <div className="fixed inset-0 z-[310]" role="dialog" aria-modal="true" aria-label={title} data-testid="location-map-picker" data-edit-popover="true">
      <div className="absolute inset-0 bg-black/45 backdrop-blur-[2px]" aria-hidden="true" onClick={onCancel} />
      <div
        className="absolute inset-x-0 bottom-0 mx-auto flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-[22px] border border-border/50 bg-[hsl(var(--background))] pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-12px_40px_hsl(var(--foreground)/0.14)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-3">
          <h2 className="text-body font-semibold tracking-[-0.02em] text-foreground">{title}</h2>
          <button
            type="button"
            onClick={onCancel}
            className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-[hsl(var(--surface-soft))] hover:text-foreground"
            aria-label={zh ? '关闭' : 'Close'}
          >
            <X size={16} />
          </button>
        </div>
        <div className="relative isolate mx-4 h-[min(48dvh,380px)] overflow-hidden rounded-2xl border border-border/50">
          <div
            ref={mapEl}
            className="h-full w-full !bg-background [&_.leaflet-control-attribution]:!bg-background/60 [&_.leaflet-control-attribution]:!text-caption2 [&_.leaflet-control-attribution]:!leading-tight [&_.leaflet-control-attribution]:!text-muted-foreground"
            data-testid="location-map-canvas"
          />
          {/* Fixed pin: its tip sits on the exact centre of the map. */}
          <div className="pointer-events-none absolute left-1/2 top-1/2 z-[500] -translate-x-1/2" aria-hidden="true">
            <DoodlePin size={36} strokeWidth={2} className="-translate-y-full text-primary drop-shadow" />
          </div>
          <span className="pointer-events-none absolute left-1/2 top-1/2 z-[500] h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary" aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-2 px-4 pt-3">
          <p className="text-footnote text-muted-foreground/70" data-testid="location-map-label" aria-live="polite">{label}</p>
          <input
            type="text"
            value={name}
            onChange={(e) => { editedRef.current = true; setName(e.target.value); }}
            placeholder={zh ? '给这个地方起个名字' : 'Name this place'}
            aria-label={zh ? '地点名称' : 'Place name'}
            className="w-full rounded-xl border border-border/50 bg-[hsl(var(--surface-soft))] px-3 py-2.5 text-body text-foreground placeholder:text-muted-foreground/40 focus:outline-none sm:text-subhead"
          />
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 rounded-full border border-border/55 bg-[hsl(var(--surface-contrast))] px-3 py-3 text-subhead font-medium text-foreground/85 transition-colors hover:bg-[hsl(var(--surface-soft))]"
            >
              {zh ? '取消' : 'Cancel'}
            </button>
            <button
              type="button"
              onClick={confirm}
              disabled={!trimmed}
              className="flex-1 rounded-full bg-primary px-3 py-3 text-subhead font-medium text-primary-foreground transition-opacity disabled:opacity-50"
            >
              {zh ? '使用这里' : 'Use this place'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
