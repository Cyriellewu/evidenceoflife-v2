import { forwardRef, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Bookmark, MapPin, Navigation, Search, Loader2, X, Map as MapIcon } from 'lucide-react';
import { LocationMapPicker } from '@/components/LocationMapPicker';
import { cn, isImeComposing, isImeEnter } from '@/lib/utils';
import { useLanguage } from '@/hooks/useLanguage';
import { useIsMobile } from '@/hooks/use-mobile';
import { readCachedGeoCoords, writeCachedGeoCoords } from '@/lib/geoCoords';
import {
  formatDistanceLabel,
  sanitizePlaceName,
  splitPlaceLabel,
} from '@/lib/geoPlaceName';
import {
  edgeSearch,
  nearbyRecommendations,
  reversePlace,
  searchPlaces,
  type GeoPlaceResult,
} from '@/lib/geoClient';
import {
  classifyGeoError,
  geoErrorMessage,
  getGeoPosition,
} from '@/lib/geolocation';
import { toast } from 'sonner';
import { detectedPlaceName } from '@/lib/capturePlace';
import { loadGazetteer } from '@/lib/placeGeo';
import { getKnownPlaces, isSamePlace, knownPlacesAnchor, matchKnownPlaces } from '@/lib/knownPlaces';

type LocationCategory = 'restaurant' | 'coffee' | 'grocery' | 'park' | 'museum' | 'other';

interface LocationPopoverProps {
  onSelect: (location: { name: string; lat: number; lng: number; category: LocationCategory }) => void;
  onClose: () => void;
  autoLocateToken?: number;
  className?: string;
  /**
   * The moment's own place (e.g. from its photos' GPS). Searches are centred
   * here before the device's position, "Choose on map" opens here, and a
   * typed name is pinned here. Defaults to the last GPS fix.
   */
  mapCenter?: { lat: number; lng: number } | null;
  /** Where mapCenter came from, for the typed-name row's wording. */
  centerSource?: 'photo' | 'moment';
  /** Force sheet/popover. Default: sheet on phone, popover on desktop. */
  presentation?: 'auto' | 'sheet' | 'popover';
}

function PlaceRow({
  place,
  lang,
  onPick,
  emphasize,
  saved,
}: {
  place: GeoPlaceResult;
  lang: string;
  onPick: () => void;
  emphasize?: boolean;
  /** One of the person's own places, not a map search hit. */
  saved?: boolean;
}) {
  const { title, subtitle } = splitPlaceLabel(place.name);
  const dist =
    typeof place.distance_m === 'number'
      ? formatDistanceLabel(place.distance_m, lang === 'zh' ? 'zh' : 'en')
      : '';
  // The brand/operator explains why a search for "hilton" found a place not named Hilton.
  // Every row says what it is: a saved place, or where the map hit is.
  const meta = saved
    ? (lang === 'zh' ? '你保存过的地点' : 'One of your saved places')
    : [place.alias, subtitle || place.city, dist].filter(Boolean).join(' · ')
      || (lang === 'zh' ? '地图上的地点' : 'Place on the map');

  return (
    <button
      type="button"
      onClick={onPick}
      className={cn(
        'flex w-full items-start gap-3 px-4 py-3 text-left transition-colors active:bg-[hsl(var(--surface-soft))]',
        emphasize ? 'bg-primary/[0.06]' : 'hover:bg-[hsl(var(--surface-soft))]',
      )}
    >
      <span
        className={cn(
          'mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full',
          emphasize ? 'bg-primary/15 text-primary' : 'bg-[hsl(var(--surface-soft))] text-muted-foreground/65',
        )}
      >
        {emphasize ? <Navigation size={15} /> : saved ? <Bookmark size={15} /> : <MapPin size={15} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-subhead font-medium leading-snug text-foreground/90 line-clamp-2">
          {title || place.name}
        </span>
        <span className="mt-0.5 block text-footnote leading-snug text-muted-foreground/70 line-clamp-1">
          {meta}
        </span>
      </span>
    </button>
  );
}

export const LocationPopover = forwardRef<HTMLDivElement, LocationPopoverProps>(
  function LocationPopover({ onSelect, onClose, autoLocateToken, className, mapCenter: mapCenterProp, centerSource = 'moment', presentation = 'auto' }, ref) {
    const { lang } = useLanguage();
    const isMobile = useIsMobile();
    const asSheet = presentation === 'sheet' || (presentation === 'auto' && isMobile);
    // Never treat a missing / 0,0 position as the moment's place.
    const mapCenter = mapCenterProp
      && Number.isFinite(mapCenterProp.lat) && Number.isFinite(mapCenterProp.lng)
      && !(mapCenterProp.lat === 0 && mapCenterProp.lng === 0)
      ? mapCenterProp
      : null;

    const [search, setSearch] = useState('');
    // Places around the person (nothing typed).
    const [results, setResults] = useState<GeoPlaceResult[]>([]);
    // Geocoder results, tagged with the query they answer: they show only
    // while that is still what's typed, so an older query's list never
    // lingers under newer text.
    const [found, setFound] = useState<{ q: string; items: GeoPlaceResult[] } | null>(null);
    const searchSeqRef = useRef(0);
    const [isSearching, setIsSearching] = useState(false);
    const [isGettingLocation, setIsGettingLocation] = useState(false);
    const [geoHint, setGeoHint] = useState<string | null>(null);
    // Nearby came back empty: say so instead of dressing the reverse-geocoded
    // street address up as a result.
    const [nearbyEmpty, setNearbyEmpty] = useState(false);
    const [currentAddress, setCurrentAddress] = useState<GeoPlaceResult | null>(null);
    const [coordsEpoch, setCoordsEpoch] = useState(0);
    const [mapOpen, setMapOpen] = useState(false);
    const composingRef = useRef(false);
    const coordsRef = useRef<{ lat: number; lng: number } | null>(readCachedGeoCoords());
    const searchRef = useRef(search);
    const inputRef = useRef<HTMLInputElement>(null);
    const didAutoNearby = useRef(false);
    searchRef.current = search;

    const rememberCoords = useCallback((next: { lat: number; lng: number }) => {
      coordsRef.current = next;
      writeCachedGeoCoords(next);
      setCoordsEpoch((n) => n + 1);
    }, []);

    /** Resolve coords. Prefer cache; only hit GPS when needed / forced. */
    const ensureCoords = useCallback(async (force = false): Promise<{
      coords: { lat: number; lng: number } | null;
      errorMsg: string | null;
    }> => {
      if (!force && coordsRef.current) return { coords: coordsRef.current, errorMsg: null };
      try {
        const next = await getGeoPosition({ force, allowCache: !force });
        rememberCoords(next);
        setGeoHint(null);
        return { coords: next, errorMsg: null };
      } catch (err) {
        if (coordsRef.current) return { coords: coordsRef.current, errorMsg: null };
        const errorMsg = geoErrorMessage(classifyGeoError(err), lang);
        setGeoHint(errorMsg);
        return { coords: null, errorMsg };
      }
    }, [lang, rememberCoords]);

    /**
     * Where to centre a search: the moment's own place (its photos were taken
     * there; the person may be home by now); else the GPS fix; else the middle
     * of the person's saved places (no prompt, no extra query). Only a real
     * fix measures distances "from you". "Search near me" still uses the fix.
     */
    const searchAnchor = useCallback((): { coords: { lat: number; lng: number } | null; isFix: boolean } => {
      if (mapCenter) return { coords: mapCenter, isFix: false };
      if (coordsRef.current) return { coords: coordsRef.current, isFix: true };
      return { coords: knownPlacesAnchor(getKnownPlaces()), isFix: false };
    }, [mapCenter]);

    const runSearch = useCallback(async (q: string, coords: { lat: number; lng: number } | null, isFix: boolean) => {
      const trimmed = q.trim();
      if (trimmed.length < 2) return;
      const seq = ++searchSeqRef.current;
      let next: GeoPlaceResult[] = [];
      try {
        setNearbyEmpty(false);
        next = await searchPlaces({ q: trimmed, limit: 10, coords });
        // Zero hits: ask the server geocoder once so street addresses resolve.
        if (next.length === 0 && seq === searchSeqRef.current) {
          next = await edgeSearch({ q: trimmed, limit: 10, coords }).catch(() => [] as GeoPlaceResult[]);
        }
      } catch {
        next = [];
      }
      // A newer query (or a cleared box) owns the list now.
      if (seq !== searchSeqRef.current) return;
      setFound({ q: trimmed, items: isFix ? next : next.map(({ distance_m: _d, ...r }) => r) });
    }, []);

    useEffect(() => {
      // Any edit invalidates the request in flight, even before the debounce fires.
      searchSeqRef.current += 1;
      const q = search.trim();
      if (!q || q.length < 2) return;
      const handle = window.setTimeout(() => {
        const { coords, isFix } = searchAnchor();
        void runSearch(q, coords, isFix);
      }, 280);
      return () => window.clearTimeout(handle);
    }, [search, coordsEpoch, runSearch, searchAnchor]);

    const loadNearby = useCallback(async (opts?: { forceGps?: boolean }) => {
      const forceGps = opts?.forceGps === true;
      if (forceGps) setGeoHint(null);
      setIsGettingLocation(true);
      setIsSearching(true);
      try {
        // Auto-open uses cache first (iOS often blocks silent GPS from useEffect
        // even when Settings says allowed). Explicit button tap forces a fresh fix.
        const { coords, errorMsg } = await ensureCoords(forceGps);
        if (!coords) {
          if (!errorMsg) setGeoHint(geoErrorMessage('unknown', lang));
          return;
        }
        const nearby = await nearbyRecommendations(coords, lang);
        // The person started typing while nearby was loading: their search
        // results own the list now; don't replace them with nearby places.
        if (searchRef.current.trim().length >= 2) return;
        setResults(nearby);
        setNearbyEmpty(nearby.length === 0);
        setCurrentAddress(null);
        if (nearby.length === 0) {
          const alone = await reversePlace({ ...coords, lang }).catch(() => null);
          await loadGazetteer();
          const aloneName = detectedPlaceName(coords, alone, lang);
          setCurrentAddress({ ...(alone ?? { ...coords, category: 'other' }), name: aloneName, distance_m: 0 });
        }
        setGeoHint(null);
      } catch {
        const msg = lang === 'zh' ? '附近地点加载失败，请稍后重试' : 'Could not load nearby places';
        setGeoHint(msg);
      } finally {
        setIsGettingLocation(false);
        // A typed search running meanwhile clears its own spinner.
        if (searchRef.current.trim().length < 2) setIsSearching(false);
      }
    }, [ensureCoords, lang]);

    const handleUseCurrentLocation = useCallback(async () => {
      const q = searchRef.current.trim();
      if (q.length >= 2) {
        setIsGettingLocation(true);
        try {
          const { coords, errorMsg } = await ensureCoords(true);
          if (!coords) {
            toast.error(errorMsg || geoErrorMessage('unknown', lang));
            return;
          }
          await runSearch(q, coords, true);
        } finally {
          setIsGettingLocation(false);
        }
        return;
      }
      // The sheet already owns the inline error state. Avoid a second toast
      // repeating the same permission message over the controls.
      await loadNearby({ forceGps: true });
    }, [ensureCoords, runSearch, loadNearby, lang]);
    // Phone sheet: reuse an existing fix, but never start geolocation from an
    // effect. iOS Safari may reject a background request even when the site is
    // allowed; the visible button keeps the first request tied to a user tap.
    useEffect(() => {
      if (!asSheet || didAutoNearby.current) return;
      didAutoNearby.current = true;
      if (coordsRef.current) void loadNearby({ forceGps: false });
    }, [asSheet, loadNearby]);

    useEffect(() => {
      if (autoLocateToken === undefined) return;
      void handleUseCurrentLocation();
    }, [autoLocateToken, handleUseCurrentLocation]);

    useEffect(() => {
      if (!asSheet) return;
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') onClose();
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }, [asSheet, onClose]);

    const handleSelectResult = useCallback((r: GeoPlaceResult) => {
      // Real name, else the city, else the gazetteer fallback, else coordinates.
      void loadGazetteer();
      const name = detectedPlaceName({ lat: r.lat, lng: r.lng }, r, lang);
      onSelect({
        name,
        lat: r.lat,
        lng: r.lng,
        category: (r.category || 'other') as LocationCategory,
      });
      onClose();
    }, [onSelect, onClose, lang]);

    // Use exactly what was typed as the place name — for the places the free
    // map data doesn't know (a new restaurant, a friend's flat). The pin is the
    // moment's own place (its photos), else the current position. Never invent
    // coordinates: with neither, the person picks a spot on the map.
    const handleUseTyped = useCallback(() => {
      const name = search.trim();
      const coords = mapCenter ?? coordsRef.current;
      if (!name || !coords) return;
      onSelect({ name, lat: coords.lat, lng: coords.lng, category: 'other' });
      onClose();
    }, [search, mapCenter, onSelect, onClose]);

    const chooseOnMapRow = (
      <button
        type="button"
        onClick={() => setMapOpen(true)}
        data-testid="place-choose-on-map"
        className="flex w-full items-center justify-center gap-2 rounded-full border border-border/55 bg-[hsl(var(--surface-contrast))] px-3 py-3 text-subhead font-medium text-foreground/85 transition-colors hover:bg-[hsl(var(--surface-soft))] active:scale-[0.99]"
      >
        <MapIcon size={15} className="text-primary" />
        {lang === 'zh' ? '在地图上选择' : 'Choose on map'}
      </button>
    );
    const mapPicker = mapOpen ? (
      <LocationMapPicker
        initialCenter={mapCenter ?? coordsRef.current}
        onCancel={() => setMapOpen(false)}
        onConfirm={(p) => {
          onSelect({ name: p.name, lat: p.lat, lng: p.lng, category: 'other' });
          setMapOpen(false);
          onClose();
        }}
      />
    ) : null;

    const hasQuery = search.trim().length >= 2;
    const trimmedSearch = search.trim();
    const knownPlaces = getKnownPlaces();
    // The person's own places that match, listed before any geocoder result.
    const savedMatches = useMemo(
      () => (hasQuery ? matchKnownPlaces(knownPlaces, trimmedSearch) : []),
      [hasQuery, knownPlaces, trimmedSearch],
    );
    const searchPending = hasQuery && found?.q !== trimmedSearch;
    const listed: GeoPlaceResult[] = hasQuery
      ? [
          ...savedMatches,
          ...(found?.q === trimmedSearch ? found.items : []).filter(r => !savedMatches.some(k => isSamePlace(k, r))),
        ]
      : results;
    // No fix and nothing typed: the person's own places, most visited / recent first.
    const savedSuggestions = !hasQuery && results.length === 0 && !coordsRef.current ? knownPlaces.slice(0, 6) : [];
    const headerTitle = lang === 'zh' ? '选择地点' : 'Choose a place';
    const useCurrentLabel = hasQuery
      ? (lang === 'zh' ? '在附近搜索' : 'Search near me')
      : (lang === 'zh' ? '使用我的位置' : 'Use my location');

    const searchField = (
      <div className="flex items-center gap-2 rounded-xl border border-border/50 bg-[hsl(var(--surface-soft))] px-3 py-2.5">
        {/* One loading indicator only: the results area shows progress. */}
        <Search size={15} className="flex-shrink-0 text-muted-foreground/50" />
        <input
          ref={inputRef}
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          value={search}
          onChange={e => setSearch(e.target.value)}
          onCompositionStart={() => { composingRef.current = true; }}
          onCompositionEnd={() => { composingRef.current = false; }}
          onKeyDown={e => {
            if ((e.key === 'Enter' && !isImeEnter(e.nativeEvent))) {
              e.preventDefault();
              if (composingRef.current || isImeComposing(e.nativeEvent as KeyboardEvent)) return;
              // Enter never commits a result; it just dismisses the keyboard.
              e.currentTarget.blur();
            }
            e.stopPropagation();
          }}
          placeholder={lang === 'zh' ? '搜索附近地点…' : 'Search nearby…'}
          className="min-w-0 flex-1 bg-transparent text-body text-foreground placeholder:text-muted-foreground/40 focus:outline-none sm:text-subhead"
          autoFocus={!asSheet}
        />
      </div>
    );

    const typedName = search.trim();
    const canSaveHere = mapCenter !== null || coordsRef.current !== null;
    const typedPinNote = mapCenter
      ? centerSource === 'photo'
        ? (lang === 'zh' ? '位置用照片里的' : 'Pinned where the photo was taken')
        : (lang === 'zh' ? '位置用这条记录原来的' : 'Pinned where this moment already is')
      : canSaveHere
        ? (lang === 'zh' ? '位置用你现在所在的地方' : 'Pinned at your current location')
        : (lang === 'zh' ? '还没有位置：先点下方「在地图上选择」' : 'No location yet — use “Choose on map” below');
    const typedRow = hasQuery && !searchPending ? (
      <button
        type="button"
        onClick={handleUseTyped}
        disabled={!canSaveHere}
        data-testid="place-use-typed"
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[hsl(var(--surface-soft))] disabled:opacity-60"
      >
        <MapPin size={15} className="flex-shrink-0 text-muted-foreground/55" />
        <span className="min-w-0 flex-1">
          <span className="block break-words text-subhead leading-snug text-muted-foreground/80">
            {lang === 'zh' ? `用「${typedName}」作为地点名` : `Use “${typedName}” as the place name`}
          </span>
          <span className="mt-0.5 block text-footnote leading-snug text-muted-foreground/60">
            {typedPinNote}
          </span>
        </span>
      </button>
    ) : null;

    const resultsList = (
      <div className={cn('overflow-y-auto overscroll-contain', asSheet ? 'min-h-0 flex-1' : 'max-h-[min(280px,42vh)]')}>
        {listed.length > 0 || (hasQuery && !searchPending && !isGettingLocation) ? (
          <div className="divide-y divide-border/35 py-1">
            {listed.map((r, i) => (
              <PlaceRow
                key={`${r.lat}-${r.lng}-${r.name}`}
                place={r}
                lang={lang}
                emphasize={i === 0 && !hasQuery}
                saved={hasQuery && i < savedMatches.length}
                onPick={() => handleSelectResult(r)}
              />
            ))}
            {searchPending ? (
              <div data-testid="place-searching" className="flex items-center gap-2 px-4 py-3 text-footnote text-muted-foreground/60">
                <Loader2 size={13} className="animate-spin" />
                {lang === 'zh' ? '正在搜索…' : 'Searching…'}
              </div>
            ) : typedRow}
          </div>
        ) : searchPending || isSearching || isGettingLocation ? (
          <div data-testid={searchPending ? 'place-searching' : undefined} className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-muted-foreground/60">
            <Loader2 size={20} className="animate-spin" />
            <span className="text-footnote">
              {searchPending
                ? (lang === 'zh' ? '正在搜索…' : 'Searching…')
                : (lang === 'zh' ? '正在查找附近地点…' : 'Finding places near you…')}
            </span>
          </div>
        ) : savedSuggestions.length > 0 ? (
          <div className="py-1" data-testid="place-saved-suggestions">
            <p className="px-4 pb-1 pt-2 text-footnote text-muted-foreground/60">
              {lang === 'zh' ? '你去过的地方' : 'Your places'}
            </p>
            <div className="divide-y divide-border/35">
              {savedSuggestions.map((r) => (
                <PlaceRow key={`${r.lat}-${r.lng}-${r.name}`} place={r} lang={lang} saved onPick={() => handleSelectResult(r)} />
              ))}
            </div>
          </div>
        ) : nearbyEmpty ? (
          <div className="flex flex-col gap-1 py-2" data-testid="place-nearby-empty">
            <p className="px-4 py-2 text-footnote leading-relaxed text-muted-foreground/60">
              {lang === 'zh' ? '附近没找到地点，可以按名字或地址搜索' : 'No places found nearby. Search by name or address.'}
            </p>
            {currentAddress && (
              <button
                type="button"
                onClick={() => handleSelectResult(currentAddress)}
                data-testid="place-current-address"
                className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[hsl(var(--surface-soft))]"
              >
                <MapPin size={15} className="flex-shrink-0 text-muted-foreground/55" />
                <span className="min-w-0 break-words text-subhead leading-snug text-muted-foreground/80">
                  {lang === 'zh' ? `当前地址：${currentAddress.name}` : `Current address: ${currentAddress.name}`}
                </span>
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
            <p className="text-footnote leading-relaxed text-muted-foreground/60">
              {geoHint
                || (lang === 'zh'
                  ? '点下方「使用我的位置」，或直接搜索地点名称'
                  : 'Tap “Use my location”, or search for a place name')}
            </p>
            {geoHint && (
              <button
                type="button"
                onClick={() => { void loadNearby({ forceGps: true }); }}
                className="text-footnote font-medium text-primary"
              >
                {lang === 'zh' ? '再试一次' : 'Try again'}
              </button>
            )}
          </div>
        )}
      </div>
    );

    const nearMeButton = (
      <button
        type="button"
        onClick={() => { void handleUseCurrentLocation(); }}
        disabled={isGettingLocation}
        className="flex w-full items-center justify-center gap-2 rounded-full border border-border/55 bg-[hsl(var(--surface-contrast))] px-3 py-3 text-subhead font-medium text-foreground/85 transition-colors hover:bg-[hsl(var(--surface-soft))] disabled:opacity-60 active:scale-[0.99]"
      >
        <Navigation size={15} className="text-primary" />
        {isGettingLocation ? (lang === 'zh' ? '正在定位…' : 'Locating…') : useCurrentLabel}
      </button>
    );

    if (asSheet && typeof document !== 'undefined') {
      return createPortal(
        // A bottom sheet on phones; on wider screens the same panel sits centred
        // (it used to be md:hidden, which left the place button doing nothing on desktop).
        <div className="fixed inset-0 z-[300]" style={{ zIndex: 300 }} role="dialog" aria-modal="true" aria-label={headerTitle} data-hides-timer-pill>
          <button
            type="button"
            className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
            aria-label={lang === 'zh' ? '关闭' : 'Close'}
            onClick={onClose}
          />
          <div
            ref={ref}
            className={cn(
              'absolute inset-x-0 bottom-0 flex max-h-[min(78dvh,640px)] flex-col rounded-t-[22px] border border-border/50 bg-[hsl(var(--background))] shadow-[0_-12px_40px_hsl(var(--foreground)/0.14)]',
              'pb-[max(0.75rem,env(safe-area-inset-bottom))]',
              'md:inset-x-auto md:bottom-auto md:left-1/2 md:top-1/2 md:w-[420px] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-[22px] md:pb-3',
              className,
            )}
            style={{ zIndex: 301 }}
            data-edit-popover="true"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex flex-col items-center pt-2.5">
              <span className="h-1 w-10 rounded-full bg-border/70 md:invisible" />
            </div>
            {/* The shared sheet header (pm audit #37): title left, borderless × right. */}
            <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-2">
              <h2 className="min-w-0 break-words text-headline text-foreground">{headerTitle}</h2>
              <button
                type="button"
                onClick={onClose}
                className="-mr-2.5 flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={lang === 'zh' ? '关闭' : 'Close'}
              >
                <X size={20} />
              </button>
            </div>
            <div className="px-4 pb-2">{searchField}</div>
            {resultsList}
            <div className="flex flex-col gap-2 border-t border-border/40 px-4 pt-2.5">{nearMeButton}{chooseOnMapRow}</div>
          </div>
          {mapPicker}
        </div>,
        document.body,
      );
    }

    return (
      <div
        ref={ref}
        className={cn(
          'w-full min-w-[260px] max-w-[min(100vw-1.5rem,320px)] overflow-hidden rounded-[14px] border border-border/55 bg-[hsl(var(--background)/0.98)] shadow-[0_12px_28px_hsl(var(--foreground)/0.09)] backdrop-blur-xl',
          className,
        )}
        data-edit-popover="true"
      >
        <div className="px-3 pt-3">{searchField}</div>
        <div className="px-1 pt-1">{resultsList}</div>
        <div className="flex flex-col gap-2 border-t border-border/35 p-2.5">{nearMeButton}{chooseOnMapRow}</div>
        {mapPicker}
      </div>
    );
  }
);
