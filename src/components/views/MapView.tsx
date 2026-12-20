import { escapeHtml, photoMarkerHtml, MAP_PIN_COLOR } from '@/lib/photoMarker';
import { useState, useMemo, useEffect, useRef, useCallback, Component, type ErrorInfo, type ReactNode, type CSSProperties } from 'react';
import { DoodleDivider } from '@/components/DoodleDivider';
import { DoodleChevron } from '@/components/DoodleIcons';
import { useDateLocale } from '@/hooks/useDateLocale';
import { MapPin, Coffee, UtensilsCrossed, Trees, Building2, ChevronLeft, ChevronRight, Search, X, MapPinned, Route } from 'lucide-react';
import { useIsMobile } from '@/hooks/use-mobile';
import { DayRouteSheet } from '@/components/views/DayRouteSheet';
import { isRouteRecordingEnabled } from '@/lib/routeRecorder';
import { useAuth } from '@/hooks/useAuth';
import { useBackToClose } from '@/hooks/useBackToClose';
import { toast } from 'sonner';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.heat';
import { Moment } from '@/types';
import { addBasemap } from '@/lib/mapBasemap';
import { categoryPalette, readTokenColor, withAlpha } from '@/lib/accentPalette';
import { doodlePinIconOptions } from '@/lib/doodlePin';
import { useAccentColor } from '@/hooks/useAccentColor';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/hooks/useLanguage';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState } from '@/components/ui/empty-state';
import { Button } from '@/components/ui/button';

import { CityWithPlaces } from '@/hooks/usePlaces';
import { StorageImage } from "@/components/StorageImage";
import { SlidingSegmented } from '@/components/SlidingSegmented';
import { PhotoLightbox } from '@/components/PhotoLightbox';
import { resolveMomentPhotoUrls } from "@/lib/momentPhotos";
import { isNewYorkCity, loadNewYorkNeighborhoods, localizedAreaName, visitedAreas, type NeighborhoodCollection } from '@/lib/neighborhoods';
import { momentTitle, parseSubtitleDetail } from '@/components/views/today/todayHelpers';
import { getCachedCityName, resolveCityName } from '@/lib/cityName';
import { displayPlaceName } from '@/lib/geoPlaceName';
import { reportClientError } from '@/lib/errorReporting';
import { formatLastVisited, formatPlaceCount } from '@/lib/placesStats';
import { cityFromPlaceNames, countryCodeFromLatLng, countryCodeFromName, countryLabel, fallbackClusterName, groupByContinentCountry, loadGazetteer, sortPlaces, type PlaceSort } from '@/lib/placeGeo';
import { LifeGlobe } from '@/components/views/LifeGlobe';
import { CollectibleStamp } from '@/components/map/CollectibleStamp';
import { getMapLayout } from '@/lib/mapLayout';
import { getStampStyle } from '@/lib/stampStyle';
import { useStampDate } from '@/hooks/useStampDate';
import { prefersReducedMotion } from '@/lib/reducedMotion';
import { CITY_FIT_MAX_ZOOM, filterValidCoordinates, planCityFit, type LatLng } from '@/lib/mapFit';
import { dedupePlaces } from '@/lib/placeDedupe';
import { searchPlaces } from '@/lib/placeSearch';
import { groupPlacesByVenue } from '@/lib/placeVenues';
import { buildJourney, journeyVisitsFromCities } from '@/lib/globeJourney';


interface MapViewProps {
  moments: Moment[];
  placesData?: {
    cities: CityWithPlaces[];
    loading: boolean;
  };
  // When set, the map jumps to this place (used when opening the map from a moment's location).
  focusPlace?: { name: string; lat: number; lng: number; token: number } | null;
  // Open the day a visit happened on (jumps back to the Today recap for that date).
  onOpenDate?: (dateStr: string) => void;
  /** Public demo (kept for callers; the Map's cities already come from demo moments). */
  isDemo?: boolean;
  /** "Stamp album" beside Visited cities: opens the Postmarks sheet on its Travel tab. */
  onOpenPostmarks?: () => void;
  /** Focus a place on the map (same path the Postmarks album uses). Kept for callers. */
  onFocusLocation?: (location: { name: string; lat: number; lng: number }) => void;
}

type Category = 'all' | 'restaurant' | 'coffee' | 'park' | 'museum' | 'other';

const categoryKeys: { id: Category; labelKey: string; icon: typeof MapPin }[] = [
  { id: 'all', labelKey: 'map.all', icon: MapPin },
  { id: 'restaurant', labelKey: 'map.food', icon: UtensilsCrossed },
  { id: 'coffee', labelKey: 'map.coffee', icon: Coffee },
  { id: 'park', labelKey: 'map.outdoors', icon: Trees },
  { id: 'museum', labelKey: 'map.culture', icon: Building2 },
];

// Category colours are the accent (--primary) with small hue / lightness
// offsets (see lib/accentPalette), so a city's marks read as one family that
// follows Settings. Module-level and refreshed in place by syncMapPalette()
// from the render body, because marker HTML and chips read them directly.
const categoryColors: Record<string, string> = categoryPalette();
// Chips share the same family.
const chipAccents: Record<string, string> = categoryPalette();
let paletteTriplet = '';
function syncMapPalette(triplet: string) {
  if (triplet === paletteTriplet) return;
  paletteTriplet = triplet;
  const next = categoryPalette(triplet);
  Object.assign(categoryColors, next);
  Object.assign(chipAccents, next);
}
/** Accent as a CSS colour for React inline styles (follows the theme live). */
const ACCENT_CSS = 'hsl(var(--primary))';
/** Visited cities: plain lines on the page in a responsive grid (1 / 2 / 3 columns), each sized to its content. */
const CITY_GRID = 'grid grid-cols-1 items-start gap-2.5 md:grid-cols-2 xl:grid-cols-3';

// When a place is saved as a generic 'other' (common for geocoded spots like
// 海淀区 whose POIs never got a category), guess a category from its name so the
// city card still shows a real palette instead of flat terracotta.
const CATEGORY_NAME_HINTS: { category: Category; keywords: string[] }[] = [
  { category: 'coffee', keywords: ['coffee', 'café', 'cafe', 'espresso', 'starbucks', 'latte', '咖啡', '星巴克'] },
  { category: 'restaurant', keywords: ['restaurant', 'diner', 'bistro', 'kitchen', 'grill', 'noodle', 'bar', 'pizza', 'sushi', 'bbq', '餐', '饭', '面', '火锅', '烧烤', '食', '酒馆', '小吃'] },
  { category: 'park', keywords: ['park', 'garden', 'lake', 'trail', 'mountain', 'river', 'forest', 'beach', '公园', '园', '湖', '山', '河', '湿地', '植物园'] },
  { category: 'museum', keywords: ['museum', 'gallery', 'theater', 'theatre', 'library', 'temple', 'cathedral', 'palace', 'art', '博物馆', '美术馆', '展', '剧院', '图书馆', '寺', '宫', '画廊', '艺术'] },
];

const resolveCategory = (place: { name?: string; category?: string }): string => {
  if (place.category && place.category !== 'other' && categoryColors[place.category]) {
    return place.category;
  }
  const name = (place.name || '').toLowerCase();
  for (const { category, keywords } of CATEGORY_NAME_HINTS) {
    if (keywords.some(k => name.includes(k))) return category;
  }
  return 'other';
};

// China's four direct-administered municipalities tag their sub-divisions as
// districts (海淀区 / "Haidian District"), so a place there gets stored with the
// district as its city. Map those districts straight to the municipality so the
// card reads "北京市" / "Beijing" instead of "海淀区". This runs client-side so it
// works in the public demo too, where the authenticated geo lookup can't run.
const MUNICIPALITY_DISTRICTS: { name: { zh: string; en: string }; districts: string[] }[] = [
  {
    name: { zh: '北京市', en: 'Beijing' },
    districts: ['东城', '西城', '朝阳', '丰台', '石景山', '海淀', '门头沟', '房山', '通州', '顺义', '昌平', '大兴', '怀柔', '平谷', '密云', '延庆'],
  },
  {
    name: { zh: '上海市', en: 'Shanghai' },
    districts: ['黄浦', '徐汇', '长宁', '静安', '普陀', '虹口', '杨浦', '闵行', '宝山', '嘉定', '浦东新', '浦东', '金山', '松江', '青浦', '奉贤', '崇明'],
  },
  {
    name: { zh: '天津市', en: 'Tianjin' },
    districts: ['和平', '河东', '河西', '南开', '河北', '红桥', '东丽', '西青', '津南', '北辰', '武清', '宝坻', '滨海新', '宁河', '静海', '蓟州'],
  },
  {
    name: { zh: '重庆市', en: 'Chongqing' },
    districts: ['万州', '涪陵', '渝中', '大渡口', '江北', '沙坪坝', '九龙坡', '南岸', '北碚', '綦江', '大足', '渝北', '巴南', '黔江', '长寿', '江津', '合川', '永川', '南川', '璧山', '铜梁', '潼南', '荣昌', '开州', '梁平', '武隆'],
  },
];

// Saved when reverse geocoding failed; treat it like no name at all.
const isPlaceholderCityName = (name?: string) => !name || /^(unknown|未知)$/i.test(name.trim());

const normalizeMunicipalityDistrict = (name: string, isZh: boolean): string => {
  if (!name) return name;
  const isDistrict = /区$/.test(name) || /\bDistrict$/i.test(name);
  if (!isDistrict) return name;
  // Strip the suffix to compare against bare district stems (海淀区 → 海淀, "Haidian District" → "haidian").
  const stemZh = name.replace(/区$/, '');
  const stemEn = name.replace(/\s*District$/i, '').trim().toLowerCase();
  for (const muni of MUNICIPALITY_DISTRICTS) {
    for (const d of muni.districts) {
      if (stemZh === d || stemEn === d.toLowerCase()) {
        return isZh ? muni.name.zh : muni.name.en;
      }
    }
  }
  return name;
};



// Warm orange accent for life map
const DETAIL_MAP_ENABLED = true;
const MAP_SAFE_MODE = false;
const HEATMAP_ENABLED = false;

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

interface PlaceInfo {
  id: string;
  name: string;
  category: string;
  visits: number;
  lastVisit: string;
  photos: string[];
  lat: number;
  lng: number;
  visitDetails: { date: string; photos: string[]; text?: string; momentId?: string }[];
}

interface CityCluster {
  places: PlaceInfo[];
  centerLat: number;
  centerLng: number;
  cityName: string;
  totalVisits: number;
  /** True while cityName is only a neutral placeholder awaiting a real name. */
  provisional?: boolean;
  /** Saved country text for the cluster (majority of its places), if any. */
  country?: string | null;
}

interface DisplayPlacePoint {
  place: PlaceInfo;
  renderLat: number;
  renderLng: number;
}

type HeatPoint = [number, number, number];
type HeatLayerOptions = Record<string, unknown>;

function createHeatLayer(points: HeatPoint[], options: HeatLayerOptions): L.Layer | null {
  const heatFactory = (L as unknown as {
    heatLayer?: (pts: HeatPoint[], opts: HeatLayerOptions) => L.Layer;
  }).heatLayer;
  return heatFactory ? heatFactory(points, options) : null;
}

class MapDetailErrorBoundary extends Component<
  { children: ReactNode; onClose: () => void; lang: string },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Map detail overlay crashed:', error, info);
    reportClientError(error, { kind: 'boundary', boundary: 'MapDetail' });
  }

  componentDidUpdate(prevProps: Readonly<{ children: ReactNode; onClose: () => void; lang: string }>) {
    if (this.state.hasError && prevProps.children !== this.props.children) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 z-[240] bg-background flex flex-col overflow-hidden pt-[env(safe-area-inset-top)]">
          <div className="flex items-center gap-3 px-4 py-3 border-b border-border/40 flex-shrink-0 bg-background/95 backdrop-blur-sm">
            <Button variant="ghost" size="icon" onClick={this.props.onClose} className="h-8 w-8 rounded-xl">
              <ChevronLeft size={20} />
            </Button>
            <div className="flex-1 min-w-0">
              <h2 className="font-semibold text-sm truncate">
                {this.props.lang === 'zh' ? '地点详情' : 'Place details'}
              </h2>
              <p className="text-caption text-muted-foreground/60">
                {this.props.lang === 'zh' ? '详情暂时打不开' : "This detail card couldn't load."}
              </p>
            </div>
          </div>
          <div className="flex-1 flex items-center justify-center px-6 text-center">
            <div>
              <p className="text-sm font-medium text-foreground/85">
                {this.props.lang === 'zh' ? '详情加载失败' : 'Detail failed to load'}
              </p>
              <p className="mt-2 text-footnote leading-6 text-muted-foreground/65">
                {this.props.lang === 'zh' ? '请返回列表重新打开该地点' : 'Go back and reopen the place.'}
              </p>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

function clusterByProximity(places: PlaceInfo[], radiusKm = 30): CityCluster[] {
  const assigned = new Set<number>();
  const clusters: CityCluster[] = [];

  for (let i = 0; i < places.length; i++) {
    if (assigned.has(i)) continue;
    const group: PlaceInfo[] = [places[i]];
    assigned.add(i);

    for (let j = i + 1; j < places.length; j++) {
      if (assigned.has(j)) continue;
      const close = group.some(g => haversineKm(g.lat, g.lng, places[j].lat, places[j].lng) < radiusKm);
      if (close) {
        group.push(places[j]);
        assigned.add(j);
      }
    }

    const centerLat = group.reduce((s, p) => s + p.lat, 0) / group.length;
    const centerLng = group.reduce((s, p) => s + p.lng, 0) / group.length;
    const totalVisits = group.reduce((s, p) => s + p.visits, 0);

    clusters.push({ places: group, centerLat, centerLng, cityName: '', totalVisits });
  }

  return clusters.sort((a, b) => b.totalVisits - a.totalVisits);
}

function normalizePhotoList(photos: unknown): string[] {
  if (!Array.isArray(photos)) return [];
  return photos.filter((photo): photo is string => typeof photo === 'string' && photo.trim().length > 0);
}

function dedupeVisitDetails(visits: PlaceInfo['visitDetails']): PlaceInfo['visitDetails'] {
  const seen = new Set<string>();
  const result: PlaceInfo['visitDetails'] = [];

  visits.forEach((visit) => {
    const key = visit.momentId
      ? `moment:${visit.momentId}`
      : `fallback:${visit.date}:${visit.text || ''}:${normalizePhotoList(visit.photos).join('|')}`;
    const existing = result.find(item => {
      const itemKey = item.momentId
        ? `moment:${item.momentId}`
        : `fallback:${item.date}:${item.text || ''}:${normalizePhotoList(item.photos).join('|')}`;
      return itemKey === key;
    });

    if (existing) {
      existing.text = existing.text || visit.text;
      existing.photos = Array.from(new Set([...normalizePhotoList(existing.photos), ...normalizePhotoList(visit.photos)]));
      return;
    }

    if (seen.has(key)) return;
    seen.add(key);
    result.push({
      ...visit,
      photos: Array.from(new Set(normalizePhotoList(visit.photos))),
    });
  });

  return result;
}

function getPlaceCoverPhoto(place: PlaceInfo): string | null {
  if (place.photos.length > 0) return place.photos[0];
  for (const visit of place.visitDetails) {
    if (visit.photos.length > 0) return visit.photos[0];
  }
  return null;
}

function spreadNearbyPlaces(places: PlaceInfo[]): DisplayPlacePoint[] {
  const remaining = places.map((place) => ({ place, renderLat: place.lat, renderLng: place.lng }));
  const used = new Set<string>();
  const groups: DisplayPlacePoint[][] = [];

  for (let i = 0; i < remaining.length; i++) {
    const base = remaining[i];
    if (used.has(base.place.id)) continue;

    const group = [base];
    used.add(base.place.id);

    for (let j = i + 1; j < remaining.length; j++) {
      const candidate = remaining[j];
      if (used.has(candidate.place.id)) continue;
      const distKm = haversineKm(base.place.lat, base.place.lng, candidate.place.lat, candidate.place.lng);
      if (distKm <= 0.12) {
        group.push(candidate);
        used.add(candidate.place.id);
      }
    }

    groups.push(group);
  }

  return groups.flatMap((group) => {
    if (group.length === 1) return group;

    const radius = Math.min(0.0018 + group.length * 0.00014, 0.0032);
    return group.map((item, index) => {
      const angle = (-Math.PI / 2) + (index / group.length) * Math.PI * 2;
      return {
        ...item,
        renderLat: item.place.lat + Math.sin(angle) * radius,
        renderLng: item.place.lng + Math.cos(angle) * radius,
      };
    });
  });
}

function sanitizePlaceInfo(place: PlaceInfo): PlaceInfo {
  return {
    id: place.id || crypto.randomUUID(),
    name: place.name || 'Untitled place',
    category: place.category || 'other',
    visits: Number.isFinite(place.visits) ? place.visits : 0,
    lastVisit: place.lastVisit || '',
    photos: normalizePhotoList(place.photos),
    lat: Number.isFinite(place.lat) ? place.lat : 0,
    lng: Number.isFinite(place.lng) ? place.lng : 0,
    visitDetails: Array.isArray(place.visitDetails)
      ? place.visitDetails.map((visit) => ({
          date: visit?.date || '',
          photos: normalizePhotoList(visit?.photos),
          text: typeof visit?.text === 'string' ? visit.text : undefined,
          momentId: typeof visit?.momentId === 'string' ? visit.momentId : undefined,
        }))
      : [],
  };
}

function formatVisitDateLabel(value: string, formatDate: (date: Date, formatStr?: string) => string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value || '';
  }
  return formatDate(parsed, 'MMM d, yyyy');
}

type ViewMode = 'world' | 'city';

/** Fold the duplicates of one building into its most visited / most recent record. */
function mergeDuplicatePlaceInfo(primary: PlaceInfo, others: PlaceInfo[]): PlaceInfo {
  const all = [primary, ...others];
  const visitDetails = dedupeVisitDetails(all.flatMap((p) => p.visitDetails));
  return {
    ...primary,
    visits: Math.max(visitDetails.length, primary.visits),
    lastVisit: all.map((p) => p.lastVisit || '').sort().pop() ?? '',
    photos: Array.from(new Set(all.flatMap((p) => p.photos))),
    visitDetails,
  };
}

/** Smallest zoom at which the Mercator world is at least as tall as the map
 *  frame, so zooming out (or fitting far-apart cities) never shows an empty
 *  band above the poles. */
function fillFrameMinZoom(map: L.Map) {
  const frameHeight = map.getSize().y;
  if (frameHeight <= 0) return;
  const minZoom = Math.max(0, Math.ceil(Math.log2(frameHeight / 256)));
  if (map.getMinZoom() !== minZoom) map.setMinZoom(minZoom);
}

export function MapView({ moments, placesData, focusPlace, onOpenDate, onOpenPostmarks }: MapViewProps) {
  // The hook's wrapper object changes on every parent render (including timer
  // ticks). Only actual city data should restart expensive geo requests.
  const structuredCities = placesData?.cities;
  const { formatDate } = useDateLocale();
  const { t, lang } = useLanguage();
  const { accentHsl } = useAccentColor();
  syncMapPalette(accentHsl);
  const [viewMode, setViewMode] = useState<ViewMode>('world');
  // Back (gesture or button) from a city returns to the globe, not out of the app.
  const backToWorld = useCallback(() => setViewMode('world'), []);
  useBackToClose({ field: 'eolMapCity', openKey: viewMode === 'city' ? 'city' : null, close: backToWorld });
  // City row whose stamp is mid-press (pointer down); cleared when the animation ends.
  // Temporary owner comparison switches (read once per load): ?mapLayout=a|b|c, ?stampStyle=a|b|c.
  const mapLayout = useMemo(() => getMapLayout(), []);
  const stampLook = useMemo(() => getStampStyle(), []);
  const reducedMotion = useMemo(() => prefersReducedMotion(), []);
  const stampDate = useStampDate();
  // The row whose stamp is being pressed (a short scale, like pressing a rubber stamp).
  const [pressedStamp, setPressedStamp] = useState<number | null>(null);
  const [showDayRoute, setShowDayRoute] = useState(false);
  const { user: routeUser } = useAuth();
  const [routeRecording, setRouteRecording] = useState(() => isRouteRecordingEnabled(routeUser?.id));
  useEffect(() => {
    const sync = () => setRouteRecording(isRouteRecordingEnabled(routeUser?.id));
    sync();
    window.addEventListener('eol:route-recording-change', sync);
    return () => window.removeEventListener('eol:route-recording-change', sync);
  }, [routeUser?.id]);
  const [activeCategory, setActiveCategory] = useState<Category>('all');
  const [placeQuery, setPlaceQuery] = useState('');
  // "Find a place…" under the globe: filters the visited places already loaded (no new queries).
  const [worldQuery, setWorldQuery] = useState('');
  const [placeSort, setPlaceSort] = useState<PlaceSort>('visits');
  // Collapsed continent / country headers in the world list.
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const toggleGroup = useCallback((key: string) => setCollapsedGroups((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  }), []);
  // Phones: Map has no top row (Index hides the bar). The world view's Day route
  // floats over the globe instead of sitting in a header line (owner, 2026-12-17).
  const isPhone = useIsMobile();
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [selectedPlace, setSelectedPlace] = useState<string | null>(null);
  const selectedPlaceRef = useRef<string | null>(selectedPlace);
  const [showPlaceDetail, setShowPlaceDetail] = useState<PlaceInfo | null>(null);
  // Full-screen photo from the place sheet (tap = zoom, never navigates).
  const [photoViewer, setPhotoViewer] = useState<string | null>(null);
  useEffect(() => {
    if (!photoViewer) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPhotoViewer(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [photoViewer]);
  const [mapPreviewFailed, setMapPreviewFailed] = useState(false);
  const [detailMapFailed, setDetailMapFailed] = useState(false);
  const [selectedCityIdx, setSelectedCityIdx] = useState<number>(-1);
  const autoSelectedRef = useRef(false);
  // Kept in sync with `viewMode` so async callbacks (geolocation) can check the
  // *current* view without capturing a stale value. Without this the geolocation
  // success callback would happily setViewMode('city') 5s after the user had
  // already navigated to world / another city, yanking them back.
  const viewModeRef = useRef<ViewMode>('world');
  // Which cityIdx we last fit the map to. Only bump when the user actually
  // enters a new city; that way filter/search changes update markers without
  // re-fitBounds every keystroke (which would visibly jump the map around).
  // The key also carries the category chip, so switching chips re-frames too.
  const lastFitKeyRef = useRef<string>('');
  // The place the selection effect last panned to (so a chip change, which
  // rebuilds the markers, does not drag the map back to the selected place).
  const lastPannedPlaceRef = useRef<string | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const detailMapRef = useRef<L.Map | null>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const markersRef = useRef<(L.Marker | L.CircleMarker | L.Circle)[]>([]);
  // Store city-view markers keyed by place name for lightweight updates on selection
  const cityMarkerMapRef = useRef(new Map<string, { marker: L.Marker; category: string; lat: number; lng: number; renderLat: number; renderLng: number }>());
  const heatLayerRef = useRef<L.Layer | null>(null);
  const boundaryLayersRef = useRef<L.GeoJSON[]>([]);
  const neighborhoodLayerRef = useRef<L.GeoJSON | null>(null);
  const [cityBoundaries, setCityBoundaries] = useState<Map<string, GeoJSON.GeoJsonObject>>(new Map());
  const [neighborhoods, setNeighborhoods] = useState<NeighborhoodCollection | null>(null);
  const [neighborhoodsLoading, setNeighborhoodsLoading] = useState(false);
  const [neighborhoodsFailed, setNeighborhoodsFailed] = useState(false);
  // The flat (Leaflet) map is only needed once a city is opened; the world view is the globe.
  const [leafletWanted, setLeafletWanted] = useState(false);
  // Flips once the Leaflet map exists so the city effects re-run against it.
  const [mapReady, setMapReady] = useState(false);
  const detailFixTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  // Build all places: merge from new places tables + legacy moments
  const allPlaces = useMemo(() => {
    const placeMap = new Map<string, PlaceInfo>();
    const momentsById = new Map(moments.map((moment) => [moment.id, moment]));
    const momentKey = (name: string, date: string) => `${name.trim().toLowerCase()}__${date}`;
    const momentsByPlaceAndDate = new Map<string, Moment[]>();

    moments.forEach((moment) => {
      if (!moment.location?.name) return;
      const key = momentKey(moment.location.name, moment.date);
      const current = momentsByPlaceAndDate.get(key) || [];
      current.push(moment);
      momentsByPlaceAndDate.set(key, current);
    });

    // 1) New structured places data (priority)
    if (structuredCities) {
      structuredCities.forEach(city => {
        city.places.forEach(p => {
          const existing = placeMap.get(p.name);
          const visitDetails = p.visits.map((v: { date?: string; photos?: unknown; note?: string | null; moment_id?: string | null }) => ({
            date: v.date || '',
            photos: normalizePhotoList(v.photos),
            text: typeof v.note === 'string' && v.note.trim().length > 0 ? v.note : undefined,
            // 如果 visits 表里有绑定 moment_id，用这个来去重
            momentId: v.moment_id || undefined,
          })).map((visit) => {
            const linkedMoment = visit.momentId ? momentsById.get(visit.momentId) : undefined;
            const fallbackMoment = !linkedMoment
              ? (momentsByPlaceAndDate.get(momentKey(p.name, visit.date)) || [])[0]
              : undefined;
            const sourceMoment = linkedMoment || fallbackMoment;

            return {
              ...visit,
              text: visit.text || sourceMoment?.text,
              photos: visit.photos.length > 0 ? visit.photos : normalizePhotoList(sourceMoment?.photos),
              momentId: visit.momentId || sourceMoment?.id,
            };
          });
          if (existing) {
            existing.visits += p.visits.length;
            existing.photos.push(...p.visits.flatMap(v => normalizePhotoList(v.photos)));
            existing.visitDetails.push(...visitDetails);
            if (p.visits.length > 0) {
              const latest = p.visits.reduce((a, b) => a.date > b.date ? a : b);
              if (latest.date > existing.lastVisit) existing.lastVisit = latest.date;
            }
          } else {
            placeMap.set(p.name, {
              id: p.id,
              name: p.name,
              category: p.category || 'other',
              visits: p.visits.length || 1,
              lastVisit: p.visits[0]?.date || '',
              photos: p.visits.flatMap(v => normalizePhotoList(v.photos)),
              lat: p.lat,
              lng: p.lng,
              visitDetails,
            });
          }
        });
      });
    }

    // 2) Legacy moments data (fill gaps)
    moments.forEach(m => {
      if (m.location) {
        const existing = placeMap.get(m.location.name);
        if (existing) {
          // 只要这个 moment 已经作为 visit 记录过（通过 momentId 绑定），就不要重复记次数
          const trackedVisit = existing.visitDetails.find(v => v.momentId === m.id);
          if (trackedVisit) {
            if (!trackedVisit.text && m.text) trackedVisit.text = m.text;
            if (trackedVisit.photos.length === 0 && m.photos.length > 0) {
              trackedVisit.photos = normalizePhotoList(m.photos);
            }
            existing.photos.push(...normalizePhotoList(m.photos));
            if (m.date > existing.lastVisit) existing.lastVisit = m.date;
          } else {
            existing.visits++;
            if (m.date > existing.lastVisit) existing.lastVisit = m.date;
            existing.photos.push(...normalizePhotoList(m.photos));
            existing.visitDetails.push({ date: m.date, photos: normalizePhotoList(m.photos), text: m.text, momentId: m.id });
          }
        } else {
          placeMap.set(m.location.name, {
            id: m.id,
            name: m.location.name,
            category: m.location.category || 'other',
            visits: 1,
            lastVisit: m.date,
            photos: normalizePhotoList(m.photos),
            lat: m.location.lat,
            lng: m.location.lng,
            visitDetails: [{ date: m.date, photos: normalizePhotoList(m.photos), text: m.text, momentId: m.id }],
          });
        }
      }
    });
    const merged = Array.from(placeMap.values())
      .map((place) => {
        const visitDetails = dedupeVisitDetails(place.visitDetails).map((visit) => ({
            ...visit,
            date: visit.date || '',
            photos: Array.from(new Set(normalizePhotoList(visit.photos))),
          }));

        return {
          ...place,
          visits: visitDetails.length,
          photos: Array.from(new Set(normalizePhotoList(place.photos))),
          visitDetails,
        };
      });
    // A place with no real coordinate (null saved as 0) can't be mapped, and
    // used to drag its city out to (0, 0). Then fold duplicates of one building
    // into a single place at display time; nothing is written back.
    return dedupePlaces(filterValidCoordinates(merged), mergeDuplicatePlaceInfo)
      .sort((a, b) => b.visits - a.visits);
  }, [moments, structuredCities]);

  // The offline city gazetteer is its own chunk; naming waits for it (ready
  // on failure too) so a real city never flashes "Unnamed city".
  const [gazetteerReady, setGazetteerReady] = useState(false);
  useEffect(() => {
    let alive = true;
    void loadGazetteer().finally(() => { if (alive) setGazetteerReady(true); });
    return () => { alive = false; };
  }, []);

  // Cluster into cities
  const [cities, setCities] = useState<CityCluster[]>([]);

  // Single sequential effect: resolve names → fetch boundaries → reclassify (all in order)
  // const geoInitRef = useRef(false);

  useEffect(() => {
    if (allPlaces.length === 0) {
      setCities([]);
      setCityBoundaries(new Map());
      return;
    }
    if (!gazetteerReady) return;

    const initialCities = clusterByProximity(allPlaces);
    // Use city names from structured places data when available (database has proper names)
    const knownCityNames = new Map<string, string>();
    const knownCountries = new Map<string, string>();
    const knownCityList: Array<{ name: string; lat: number; lng: number }> = [];
    if (structuredCities) {
      structuredCities.forEach(city => {
        if (!isPlaceholderCityName(city.name)) knownCityList.push({ name: city.name, lat: city.lat, lng: city.lng });
      });
      structuredCities.forEach(city => {
        city.places.forEach(p => {
          // Map place coords to their parent city name
          const key = `${p.lat.toFixed(3)},${p.lng.toFixed(3)}`;
          // "Unknown" rows come from a failed reverse geocode when the place
          // was saved; never let one name a whole city cluster.
          if (city.country && !knownCountries.has(key)) knownCountries.set(key, city.country);
          if (!knownCityNames.has(key) && !isPlaceholderCityName(city.name)) {
            knownCityNames.set(key, city.name);
          }
        });
      });
    }

    initialCities.forEach((c) => {
      // Try to find a matching city name from structured data
      // Majority vote across the cluster's places, so one odd row (a
      // district name, a duplicate) can't rename a city of 30 places.
      const votes = new Map<string, number>();
      for (const p of c.places) {
        const cityName = knownCityNames.get(`${p.lat.toFixed(3)},${p.lng.toFixed(3)}`);
        if (cityName) votes.set(cityName, (votes.get(cityName) ?? 0) + 1);
      }
      let resolvedName = '';
      let bestVotes = 0;
      votes.forEach((count, cityName) => {
        if (count > bestVotes) { resolvedName = cityName; bestVotes = count; }
      });
      // Also check placesData cities by proximity
      if (!resolvedName && structuredCities) {
        for (const dbCity of structuredCities) {
          if (isPlaceholderCityName(dbCity.name)) continue;
          const dist = haversineKm(c.centerLat, c.centerLng, dbCity.lat, dbCity.lng);
          if (dist < 30) { resolvedName = dbCity.name; break; }
        }
      }
      // The town written in the saved place names ("…, South Lake Tahoe")
      // beats a guess from the nearest big city.
      if (!resolvedName) resolvedName = cityFromPlaceNames(c.places);
      // A name looked up on an earlier visit is on the device: use it right away.
      if (!resolvedName) resolvedName = getCachedCityName(c.centerLat, c.centerLng, lang);
      const normalizedName = normalizeMunicipalityDistrict(resolvedName, lang.startsWith('zh'));
      c.cityName = normalizedName || fallbackClusterName(c.places, { lat: c.centerLat, lng: c.centerLng }, lang, knownCityList);
      c.provisional = !normalizedName;
      const countryVotes = new Map<string, number>();
      for (const p of c.places) {
        const country = knownCountries.get(`${p.lat.toFixed(3)},${p.lng.toFixed(3)}`);
        if (country) countryVotes.set(country, (countryVotes.get(country) ?? 0) + 1);
      }
      c.country = [...countryVotes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    });
    setCities(initialCities);

    let geoSeqCancelled = false;

    const runGeoSequence = async () => {
      try {
        const { supabase } = await import('@/integrations/supabase/client');

        // Step 1: Resolve city names for clusters that don't already have a
        // proper name from the database. We also re-resolve names that are still
        // a raw administrative district (e.g. "海淀区" / "Haidian District"), so
        // the card shows the municipality ("北京市" / "Beijing") instead.
        const isRawDistrict = (name?: string) => !!name && (/区$/.test(name) || /\bDistrict$/i.test(name));
        const needsResolve = (c: CityCluster) => !!c.provisional || !c.cityName || isPlaceholderCityName(c.cityName) || isRawDistrict(c.cityName);
        // `resolved` starts as a shallow copy of initialCities and is the
        // authoritative naming source for the boundary/reclassify steps below.
        // Previously step 2 read from initialCities directly, so any city whose
        // name was only filled in by reverse-geocode never got a boundary.
        const resolved = [...initialCities];
        const unresolvedCities = initialCities.filter(needsResolve);
        if (unresolvedCities.length > 0) {
          // Each name is shown as soon as it is known (and remembered on the
          // device by resolveCityName). Waiting for all of them meant any
          // re-render in between threw the whole batch away and the cards
          // stayed "Area 3", "Area 5"…
          for (let i = 0; i < resolved.length; i++) {
            if (geoSeqCancelled) return;
            // Skip cities that already have a proper municipal name
            if (!needsResolve(resolved[i])) continue;
            const { centerLat, centerLng } = resolved[i];
            const wasCached = !!getCachedCityName(centerLat, centerLng, lang);
            const name = await resolveCityName(centerLat, centerLng, lang);
            if (geoSeqCancelled) return;
            if (name) {
              resolved[i] = { ...resolved[i], provisional: false, cityName: normalizeMunicipalityDistrict(name, lang.startsWith('zh')) };
              setCities([...resolved]);
            }
            // Be polite to the free geocoder; cached answers need no pause.
            if (!wasCached && i < resolved.length - 1) await new Promise(r => setTimeout(r, 250));
          }
        }

        if (geoSeqCancelled) return;

        // Step 2: Fetch boundaries (single call, but the edge fn internally rate-limits)
        const citiesWithNames = resolved.filter(c => c.cityName && !c.provisional);
        if (citiesWithNames.length > 0) {
          try {
            const { data } = await supabase.functions.invoke('geo', {
              body: {
                type: 'boundaries',
                cities: citiesWithNames.slice(0, 6).map(c => ({
                  name: c.cityName,
                  lat: c.centerLat,
                  lng: c.centerLng,
                })),
              },
            });
            if (!geoSeqCancelled && data?.boundaries?.length > 0) {
              const map = new Map<string, GeoJSON.GeoJsonObject>();
              data.boundaries.forEach((b: { name: string; geojson: GeoJSON.GeoJsonObject }) => {
                map.set(b.name, b.geojson);
              });
              setCityBoundaries(map);
            }
          } catch (err) {
            console.warn('Failed to fetch city boundaries:', err);
          }
        }

        if (geoSeqCancelled) return;

        // Step 3: Reclassify (fire-and-forget, non-critical)
        const otherPlaces = allPlaces.filter(p => p.category === 'other');
        if (otherPlaces.length > 0) {
          try {
            const candidates = otherPlaces.slice(0, 10);
            const reclassifyKey = `map-reclassify-v2:${new Date().toISOString().slice(0, 10)}:${candidates.map(p => p.id).sort().join(',')}`;
            if (window.localStorage.getItem(reclassifyKey)) return;
            const { error } = await supabase.functions.invoke('geo', {
              body: {
                type: 'reclassify',
                places: candidates.map(p => ({ id: p.id, name: p.name, lat: p.lat, lng: p.lng })),
              },
            });
            if (!error) window.localStorage.setItem(reclassifyKey, '1');
          } catch { /* non-critical */ }
        }
      } catch (err) {
        console.warn('Geo sequence failed:', err);
      }
    };

    runGeoSequence();
    return () => { geoSeqCancelled = true; };
  }, [allPlaces, structuredCities, lang, gazetteerReady]);

  // Auto-select closest city to user's location on first load.
  // We start in world view with no city selected so users never see a
  // most-visited-first city (e.g. New York) flash before geolocation resolves.
  // Once we have a coord — or geolocation fails/times out — we jump to the
  // closest city and switch to city view.
  useEffect(() => {
    viewModeRef.current = viewMode;
    // Leaving city view resets the fit token so re-entering any city triggers
    // a fresh fitBounds. Without this, going world → city2 → world → city2
    // would skip the fit on the second entry because the token still matches.
    if (viewMode !== 'city') lastFitKeyRef.current = '';
  }, [viewMode]);

  // The life map opens on the globe. (It used to jump to the city nearest the
  // user via geolocation; the globe is now the default landing view.)
  useEffect(() => {
    if (autoSelectedRef.current || cities.length === 0) return;
    autoSelectedRef.current = true;
    setSelectedCityIdx(0);
  }, [cities]);

  // External focus request (e.g. user tapped a moment's location): jump to that place.
  useEffect(() => {
    selectedPlaceRef.current = selectedPlace;
  }, [selectedPlace]);

  // External focus request (e.g. user tapped a moment's location): jump to that place.
  useEffect(() => {
    if (!focusPlace || cities.length === 0) return;
    const target = focusPlace.name.trim().toLowerCase();
    let bestIdx = -1;
    let bestDist = Infinity;
    cities.forEach((city, i) => {
      city.places.forEach((p) => {
        if (p.name.trim().toLowerCase() === target) {
          if (bestIdx !== i) { bestIdx = i; bestDist = 0; }
        } else if (bestDist > 0) {
          const d = haversineKm(focusPlace.lat, focusPlace.lng, p.lat, p.lng);
          if (d < bestDist) { bestDist = d; bestIdx = i; }
        }
      });
    });
    if (bestIdx < 0) return;
    autoSelectedRef.current = true;
    setViewMode('city');
    setSelectedCityIdx(bestIdx);
    setSelectedPlace(focusPlace.name);
  }, [focusPlace, cities]);

  const currentCity = selectedCityIdx >= 0 ? cities[selectedCityIdx] : null;
  // Map pins are HTML strings, so StorageImage can't sign them: resolve each
  // cover photo to a signed URL up front (works with a private bucket).
  const [signedCovers, setSignedCovers] = useState<Record<string, string>>({});
  useEffect(() => {
    const covers = [...new Set(allPlaces.map(getPlaceCoverPhoto).filter((c): c is string => !!c))];
    if (covers.length === 0) return;
    let cancelled = false;
    void resolveMomentPhotoUrls(covers).then((urls) => {
      if (cancelled) return;
      setSignedCovers(Object.fromEntries(covers.map((cover, i) => [cover, urls[i]])));
    });
    return () => { cancelled = true; };
  }, [allPlaces]);
  const signedCoverFor = useCallback((place: PlaceInfo | null | undefined): string | null => {
    const cover = place ? getPlaceCoverPhoto(place) : null;
    return cover ? signedCovers[cover] || null : null;
  }, [signedCovers]);

  const cityPlaces = useMemo(() => currentCity?.places ?? [], [currentCity]);
  const supportsNeighborhoods = isNewYorkCity(currentCity);

  useEffect(() => {
    if (viewMode !== 'city' || !supportsNeighborhoods || neighborhoods) return;

    let cancelled = false;
    setNeighborhoodsLoading(true);
    setNeighborhoodsFailed(false);
    loadNewYorkNeighborhoods()
      .then((collection) => {
        if (!cancelled) setNeighborhoods(collection);
      })
      .catch((error) => {
        console.error('Failed to load NYC neighborhoods:', error);
        if (!cancelled) setNeighborhoodsFailed(true);
      })
      .finally(() => {
        if (!cancelled) setNeighborhoodsLoading(false);
      });

    return () => { cancelled = true; };
  }, [neighborhoods, supportsNeighborhoods, viewMode]);

  // How many places sit in each category for the current city — drives the
  // filter pills so users can see what's available ("Coffee 3") and we can hide
  // categories the city has none of. Uses resolveCategory so the count matches
  // the colour/icon the cards actually show.
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    cityPlaces.forEach(p => {
      const cat = resolveCategory(p);
      counts[cat] = (counts[cat] || 0) + 1;
    });
    return counts;
  }, [cityPlaces]);

  const filteredPlaces = useMemo(() => {
    const q = placeQuery.trim().toLowerCase();
    let list = activeCategory === 'all'
      ? cityPlaces
      : cityPlaces.filter(p => resolveCategory(p) === activeCategory);
    if (q) list = list.filter(p => p.name.toLowerCase().includes(q));
    return sortPlaces(list, placeSort);
  }, [cityPlaces, activeCategory, placeQuery, placeSort]);

  // Places nested under their campus / venue / cluster. Membership is decided on
  // the whole city (stable while filtering); the filter then trims each group.
  const placeGroups = useMemo(() => groupPlacesByVenue(cityPlaces), [cityPlaces]);
  const visibleGroups = useMemo(() => {
    const shown = new Set<PlaceInfo>(filteredPlaces);
    const trim = (list: PlaceInfo[]) => sortPlaces(list.filter((p) => shown.has(p)), placeSort);
    const groups = placeGroups.groups
      .map((g) => ({ ...g, places: trim(g.places) }))
      .filter((g) => g.places.length > 0)
      .map((g) => ({ ...g, lastVisit: g.places.map((p) => p.lastVisit || '').sort().pop() ?? '' }));
    if (placeSort === 'name') groups.sort((a, b) => a.label.localeCompare(b.label));
    else if (placeSort === 'recent') groups.sort((a, b) => b.lastVisit.localeCompare(a.lastVisit));
    else groups.sort((a, b) => b.places.reduce((n, p) => n + p.visits, 0) - a.places.reduce((n, p) => n + p.visits, 0));
    return { groups, ungrouped: trim(placeGroups.ungrouped) };
  }, [filteredPlaces, placeGroups, placeSort]);

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'restaurant': return UtensilsCrossed;
      case 'coffee': return Coffee;
      case 'park': return Trees;
      case 'museum': return Building2;
      default: return MapPin;
    }
  };

  // Max visits across cities for intensity calc
  const maxCityVisits = useMemo(() => Math.max(...cities.map(c => c.totalVisits), 1), [cities]);


  const openPlaceDetail = useCallback((place: PlaceInfo) => {
    try {
      setShowPlaceDetail(sanitizePlaceInfo(place));
    } catch (err) {
      console.error('Failed to open place detail', err);
      setShowPlaceDetail({
        id: place.id || crypto.randomUUID(),
        name: place.name || 'Untitled place',
        category: place.category || 'other',
        visits: 0,
        lastVisit: '',
        photos: [],
        lat: Number.isFinite(place.lat) ? place.lat : 0,
        lng: Number.isFinite(place.lng) ? place.lng : 0,
        visitDetails: [],
      });
    }
  }, []);

  useEffect(() => { if (viewMode === 'city') setLeafletWanted(true); }, [viewMode]);

  // Initialize the main map once, but wait until the container has a measurable size.
  useEffect(() => {
    if (MAP_SAFE_MODE || mapPreviewFailed || !leafletWanted) return;
    if (!mapContainerRef.current) return;
    if (mapRef.current) return;

    let cancelled = false;
    const resizeTimers: ReturnType<typeof setTimeout>[] = [];

    const initMap = (attempt = 0) => {
      if (cancelled || mapRef.current || !mapContainerRef.current) return;

      const container = mapContainerRef.current;
      const rect = container.getBoundingClientRect();
      if ((rect.width < 8 || rect.height < 8) && attempt < 6) {
        resizeTimers.push(setTimeout(() => initMap(attempt + 1), 120));
        return;
      }

      try {
        const map = L.map(container, {
          center: [30, 0],
          zoom: 2,
          zoomControl: false,
          attributionControl: false,
          // Never show the empty band above/below the Mercator world: clamp
          // vertical panning to the tile edge (longitude stays free).
          maxBounds: L.latLngBounds([-85, -720], [85, 720]),
          maxBoundsViscosity: 1,
          // Smooth, fractional zoom (vector tiles stay crisp between levels).
          zoomSnap: 0.25,
          zoomDelta: 0.5,
          wheelPxPerZoomLevel: 90,
          // Tile fade-in occasionally stalls at opacity:0 when the container is
          // initialized while hidden / resized repeatedly, leaving a black map.
          // Disabling fade makes loaded tiles paint immediately.
          fadeAnimation: false,
        });

        mapRef.current = map;
        setMapReady(true);
        setMapPreviewFailed(false);

        map.on('resize', () => fillFrameMinZoom(map));
        fillFrameMinZoom(map);

        addBasemap(map);
        L.control.attribution({ position: 'bottomright', prefix: false }).addTo(map);

        [80, 200, 400, 800, 1400].forEach((ms) => {
          resizeTimers.push(setTimeout(() => {
            if (!cancelled) {
              try {
                map.invalidateSize();
              } catch {
                // Ignore transient map sizing race.
              }
            }
          }, ms));
        });
      } catch (err) {
        console.error('Failed to initialize life map', err);
        setMapPreviewFailed(true);
      }
    };

    const timer = setTimeout(() => initMap(), 50);
    const cityMarkerMap = cityMarkerMapRef.current;

    return () => {
      cancelled = true;
      clearTimeout(timer);
      resizeTimers.forEach(clearTimeout);

      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      cityMarkerMap.clear();

      if (heatLayerRef.current && mapRef.current) {
        mapRef.current.removeLayer(heatLayerRef.current);
        heatLayerRef.current = null;
      }

      boundaryLayersRef.current.forEach((l) => l.remove());
      boundaryLayersRef.current = [];

      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      setMapReady(false);
    };
  }, [mapPreviewFailed, leafletWanted]);
  useEffect(() => {
    if (MAP_SAFE_MODE || mapPreviewFailed) return;
    if (!mapContainerRef.current || !mapRef.current) return;

    const el = mapContainerRef.current;
    const observer = new ResizeObserver(() => {
      requestAnimationFrame(() => {
        mapRef.current?.invalidateSize();
      });
    });

    observer.observe(el);

    return () => {
      observer.disconnect();
    };
  }, [viewMode, showPlaceDetail, mapPreviewFailed, mapReady]);

  // Force the main map to recompute its size whenever it becomes visible again
  // (closing the place detail or switching world/city views). The container is
  // toggled with display:none while a detail is open, which leaves Leaflet with a
  // stale 0×0 size — the markers stay correctly positioned but the tiles render
  // black until invalidateSize() runs. The ResizeObserver above is timing-flaky
  // for display toggles, so we also fire invalidateSize() on a short schedule.
  useEffect(() => {
    if (MAP_SAFE_MODE || mapPreviewFailed) return;
    if (showPlaceDetail) return; // map is hidden; nothing to refresh yet
    if (!mapRef.current) return;

    const map = mapRef.current;
    const timers = [0, 60, 160, 320, 600].map((ms) =>
      setTimeout(() => {
        try {
          map.invalidateSize();
        } catch {
          // ignore stale leaflet state
        }
      }, ms)
    );
    return () => timers.forEach(clearTimeout);
  }, [showPlaceDetail, viewMode, mapPreviewFailed, mapReady]);

  // NYC neighborhoods you've been to: only the official DCP Neighborhood
  // Tabulation Areas that contain one of your places are drawn (soft fill +
  // name), so the map answers "which areas have I been to" without outlining
  // every one of NYC's ~200 neighborhoods.
  useEffect(() => {
    const map = mapRef.current;
    if (MAP_SAFE_MODE || mapPreviewFailed || !map || viewMode !== 'city') return;

    if (neighborhoodLayerRef.current) {
      neighborhoodLayerRef.current.remove();
      neighborhoodLayerRef.current = null;
    }
    if (!supportsNeighborhoods || !neighborhoods) return;

    if (!map.getPane('neighborhoods')) {
      const pane = map.createPane('neighborhoods');
      pane.style.zIndex = '350';
    }

    const areas = visitedAreas(neighborhoods, allPlaces.map(p => ({ lat: Number(p.lat), lng: Number(p.lng) })));
    if (areas.length === 0) return;

    // One soft wash per everyday area ("Upper West Side"), no inner borders,
    // and a single name label — not every official tabulation block.
    const layer = L.featureGroup();
    const labels: Array<{ marker: L.Marker; text: string }> = [];
    // One canvas for all areas: far smoother to pan and zoom than ~dozens of SVG paths.
    const renderer = L.canvas({ padding: 0.5, pane: 'neighborhoods' });
    // One calm warm-gold wash for every visited area (the globe-pin token,
    // resolved because the canvas renderer cannot read CSS variables).
    const areaFill = readTokenColor('--globe-pin', 'hsl(40, 90%, 58%)');
    areas.forEach((area) => {
      const label = localizedAreaName(area.name, lang);
      const countText = lang === 'zh' ? `去过 ${area.placeCount} 个地方` : `${area.placeCount} place${area.placeCount === 1 ? '' : 's'}`;
      // geometryToLayer hands these options to each polygon, so `renderer`
      // works here even though GeoJSONOptions doesn't type it.
      const shape = L.geoJSON({ type: 'FeatureCollection', features: area.features } as NeighborhoodCollection, {
        renderer,
        style: { stroke: false, fillColor: areaFill, fillOpacity: 0.16 },
      } as L.GeoJSONOptions & { renderer: L.Renderer });
      shape.bindPopup(
        `<div style="font-family:inherit;padding:2px 1px;">` +
        `<p style="font-weight:650;font-size:14px;margin:0;">${escapeHtml(label)}</p>` +
        `<p style="color:#888;font-size:13px;margin:2px 0 0;">${escapeHtml(area.borough || 'New York City')} · ${countText}</p>` +
        `</div>`,
        { className: 'map-popup-minimal' },
      );
      layer.addLayer(shape);
      const marker = L.marker(area.anchor, {
        pane: 'neighborhoods',
        interactive: false,
        keyboard: false,
        icon: L.divIcon({ className: 'neighborhood-area-label', html: `<span>${escapeHtml(label)}</span>`, iconSize: [0, 0] }),
      });
      layer.addLayer(marker);
      labels.push({ marker, text: label });
    });
    layer.addTo(map);

    // Like a printed map: most-visited areas get their name first, and a name
    // that would collide with one already placed is left out at this zoom.
    const syncLabels = () => {
      const placed: Array<{ l: number; r: number; t: number; b: number }> = [];
      // Names only once zoomed in; the colours alone say "different area".
      const zoomedOut = map.getZoom() < 13;
      for (const { marker, text } of labels) {
        const el = marker.getElement();
        if (!el) continue;
        const pt = map.latLngToContainerPoint(marker.getLatLng());
        const width = [...text].reduce((w, ch) => w + (/[\u3000-\u9fff]/.test(ch) ? 12 : 6.6), 0) + 8;
        const box = { l: pt.x - width / 2, r: pt.x + width / 2, t: pt.y - 9, b: pt.y + 9 };
        const hit = zoomedOut || placed.some(o => box.l < o.r && box.r > o.l && box.t < o.b && box.b > o.t);
        el.style.display = hit ? 'none' : '';
        if (!hit) placed.push(box);
      }
    };

    neighborhoodLayerRef.current = layer as unknown as L.GeoJSON;
    map.attributionControl.addAttribution('<a href="https://data.cityofnewyork.us/d/9nt8-h7nd">NYC Planning NTA 2020</a>');
    map.on('zoomend', syncLabels);
    syncLabels();

    return () => {
      map.off('zoomend', syncLabels);
      map.attributionControl.removeAttribution('<a href="https://data.cityofnewyork.us/d/9nt8-h7nd">NYC Planning NTA 2020</a>');
      layer.remove();
      if (neighborhoodLayerRef.current === layer) neighborhoodLayerRef.current = null;
    };
  }, [mapPreviewFailed, mapReady, neighborhoods, supportsNeighborhoods, viewMode, allPlaces, lang]);

  // Render city view: individual place markers with glow
  useEffect(() => {
    if (MAP_SAFE_MODE || mapPreviewFailed) return;
    if (!mapRef.current || viewMode !== 'city') return;

    let cancelled = false;

    try {
      markersRef.current.forEach(m => m.remove());
    } catch {
      // Marker detach can race with map teardown; safe to ignore.
    }
    markersRef.current = [];
    cityMarkerMapRef.current.clear();
    try {
      if (heatLayerRef.current) {
        mapRef.current.removeLayer(heatLayerRef.current);
        heatLayerRef.current = null;
      }
    } catch {
      // Ignore if heat layer was already removed.
    }
    try {
      boundaryLayersRef.current.forEach(l => l.remove());
    } catch {
      // Ignore stale boundary teardown during quick view switches.
    }
    boundaryLayersRef.current = [];

    // Invalidate size and fit bounds to places (detail map behavior)
    const map = mapRef.current;

    // Only fit the first time a given city renders, never on filter/search
    // changes (the viewport would jump while the user browses).
    const fitKey = `${selectedCityIdx}|${activeCategory}`;
    const shouldFit = lastFitKeyRef.current !== fitKey;
    const cityCenter: LatLng | null = currentCity ? { lat: currentCity.centerLat, lng: currentCity.centerLng } : null;
    let fitPoints: LatLng[] = [];

    // Frame the map only once the container really has a size (it is 0x0 while
    // the world view hides it, mid-transition, or before layout). Retried from
    // a ResizeObserver, rAF and timers until it succeeds.
    let fitted = false;
    const settleUntil = Date.now() + 900;
    const attemptFit = () => {
      if (cancelled || fitted || !mapRef.current) return;
      try {
        map.invalidateSize({ animate: false });
        if (!shouldFit) { fitted = true; return; }
        const size = map.getSize();
        const plan = planCityFit(fitPoints, { width: size.x, height: size.y }, cityCenter);
        if (plan.kind === 'wait') return;
        if (plan.kind === 'center') {
          map.setView([plan.lat, plan.lng], plan.zoom, { animate: false });
        } else if (plan.kind === 'bounds') {
          map.fitBounds([[plan.south, plan.west], [plan.north, plan.east]], { padding: [40, 40], maxZoom: CITY_FIT_MAX_ZOOM, animate: false });
        }
        if (plan.kind !== 'none') lastFitKeyRef.current = fitKey;
        // The wrapper animates its height; keep re-framing until it settles.
        if (Date.now() >= settleUntil) fitted = true;
      } catch {
        // swallow if map was removed or view changed
      }
    };
    const fitObserver = typeof ResizeObserver !== 'undefined' && mapContainerRef.current
      ? new ResizeObserver(() => attemptFit())
      : null;
    if (fitObserver && mapContainerRef.current) fitObserver.observe(mapContainerRef.current);
    const fitTimers = [0, 120, 400, 900, 1600].map((ms) => setTimeout(attemptFit, ms));
    const fitFrame = requestAnimationFrame(attemptFit);
    const stopFitting = () => {
      cancelled = true;
      fitObserver?.disconnect();
      cancelAnimationFrame(fitFrame);
      fitTimers.forEach(clearTimeout);
    };

    // With no places (empty filter), centre on the city.
    if (filteredPlaces.length === 0) return stopFitting;
    const maxPlaceVisits = Math.max(...filteredPlaces.map(p => p.visits), 1);
    const displayPlaces = spreadNearbyPlaces(filteredPlaces);
    fitPoints = displayPlaces.map((d) => ({ lat: d.renderLat, lng: d.renderLng }));

    // Heatmap glow for city view
    const heatPoints: HeatPoint[] = [];
    filteredPlaces.forEach((p) => {
      const normalized = Math.min(p.visits / maxPlaceVisits, 1);
      const intensity = 0.4 + normalized * 0.6;
      const repeat = Math.min(6, Math.max(1, Math.round(p.visits)));
      for (let i = 0; i < repeat; i++) {
        heatPoints.push([p.lat, p.lng, intensity]);
      }
    });

    if (HEATMAP_ENABLED) {
      const heatLayer = createHeatLayer(heatPoints, {
        radius: 20,
        blur: 22,
        maxZoom: 17,
        max: 1.0,
        minOpacity: 0.03,
        gradient: {
          0.0: 'rgba(232,130,90,0)',
          0.3: 'rgba(232,130,90,0.12)',
          0.6: 'rgba(232,130,90,0.22)',
          1.0: 'rgba(222,117,72,0.35)',
        },
      });
      if (heatLayer) {
        heatLayerRef.current = heatLayer.addTo(mapRef.current);
      }
    }

    // Dot markers on top
    displayPlaces.forEach(({ place, renderLat, renderLng }) => {
      const color = MAP_PIN_COLOR;
      const isSelected = selectedPlaceRef.current === place.name;
      const coverPhoto = signedCoverFor(place);
      const icon = coverPhoto
        ? L.divIcon({
          className: 'map-photo-icon',
          html: photoMarkerHtml(coverPhoto, color, isSelected, place.name),
          iconSize: [isSelected ? 52 : 42, (isSelected ? 52 : 42) + 10],
          iconAnchor: [(isSelected ? 52 : 42) / 2, (isSelected ? 52 : 42) + 2],
        })
        : L.divIcon(doodlePinIconOptions({ color, width: isSelected ? 28 : 22, variant: place.name.length, selected: isSelected }));

      const marker = L.marker([renderLat, renderLng], { icon })
        .addTo(mapRef.current!)
        .bindPopup(`<div style="text-align:center;font-family:inherit;padding:4px 2px;">
          <p style="font-weight:600;font-size:14px;margin:0 0 2px;">${escapeHtml(displayPlaceName(place.name, lang).text)}</p>
          <p style="color:#888;font-size:13px;margin:0;">${place.visits} ${place.visits === 1 ? t('map.visit') : t('map.visits')}</p>
        </div>`, { closeButton: false, className: 'map-popup-minimal' });

      marker.on('click', () => {
        setSelectedPlace(place.name);
        openPlaceDetail(place);
      });
      markersRef.current.push(marker);
      cityMarkerMapRef.current.set(place.name, { marker, category: place.category, lat: place.lat, lng: place.lng, renderLat, renderLng });
    });

    return stopFitting;
  }, [filteredPlaces, viewMode, currentCity, mapPreviewFailed, mapReady, lang, selectedCityIdx, activeCategory, openPlaceDetail, t, signedCoverFor, accentHsl]);

  // Lightweight effect: update only marker styling / pan when selectedPlace changes.
  useEffect(() => {
    if (MAP_SAFE_MODE || mapPreviewFailed) return;
    if (!mapRef.current || viewMode !== 'city') return;

    const map = mapRef.current;
    try {
      cityMarkerMapRef.current.forEach((entry, name) => {
        const isSelected = selectedPlace === name;
        const color = MAP_PIN_COLOR;
        const place = filteredPlaces.find((item) => item.name === name);
        const coverPhoto = signedCoverFor(place);
        const icon = coverPhoto
          ? L.divIcon({
            className: 'map-photo-icon',
            html: photoMarkerHtml(coverPhoto, color, isSelected, name),
            iconSize: [isSelected ? 52 : 42, (isSelected ? 52 : 42) + 10],
            iconAnchor: [(isSelected ? 52 : 42) / 2, (isSelected ? 52 : 42) + 2],
          })
          : L.divIcon(doodlePinIconOptions({ color, width: isSelected ? 28 : 22, variant: name.length, selected: isSelected }));
        entry.marker.setIcon(icon);
      });

      if (selectedPlace) {
        const entry = cityMarkerMapRef.current.get(selectedPlace);
        if (entry && lastPannedPlaceRef.current !== selectedPlace) {
          lastPannedPlaceRef.current = selectedPlace;
          map.setView([entry.renderLat, entry.renderLng], 16, { animate: true });
        }
      } else {
        lastPannedPlaceRef.current = null;
      }
    } catch (err) {
      // ignore
    }
  }, [selectedPlace, filteredPlaces, mapPreviewFailed, mapReady, viewMode, signedCoverFor, accentHsl]);

  const detailContainerRef = useRef<HTMLDivElement>(null);

  // Detail map: create/destroy via useEffect keyed on showPlaceDetail
  useEffect(() => {
    if (!DETAIL_MAP_ENABLED) return;
    setDetailMapFailed(false);

    if (detailMapRef.current) {
      try {
        detailMapRef.current.remove();
      } catch (err) {
        // ignore stale leaflet teardown issues
      }
      detailMapRef.current = null;
    }

    if (!showPlaceDetail || !detailContainerRef.current) return;

    const el = detailContainerRef.current as HTMLDivElement & { _leaflet_id?: number };

    // Clean old leaflet state
    if (el._leaflet_id) {
      el._leaflet_id = undefined;
    }
    el.innerHTML = '';

    let resizeObserver: ResizeObserver | null = null;
    let cancelled = false;

    const timer = setTimeout(() => {
      if (!detailContainerRef.current || cancelled) return;

      try {
        const map = L.map(detailContainerRef.current, {
          center: [showPlaceDetail.lat, showPlaceDetail.lng],
          zoom: 16,
          zoomControl: false,
          attributionControl: false,
          dragging: false,
          scrollWheelZoom: false,
          doubleClickZoom: false,
          touchZoom: false,
          fadeAnimation: false,
        });

        detailMapRef.current = map;

        addBasemap(map);
        L.control.attribution({ position: 'bottomright', prefix: false }).addTo(map);

        const color = MAP_PIN_COLOR;
        const coverPhoto = signedCoverFor(showPlaceDetail);
        const icon = coverPhoto
          ? L.divIcon({ className: 'map-photo-icon', html: photoMarkerHtml(coverPhoto, color, true, showPlaceDetail.name), iconSize: [52, 62], iconAnchor: [26, 54] })
          : L.divIcon(doodlePinIconOptions({ color, width: 28, variant: showPlaceDetail.name.length, selected: true }));

        L.marker([showPlaceDetail.lat, showPlaceDetail.lng], { icon }).addTo(map);

        const fixDetailMap = () => {
          if (!detailMapRef.current) return;
          detailMapRef.current.invalidateSize();
          detailMapRef.current.setView([showPlaceDetail.lat, showPlaceDetail.lng], 16, { animate: false });
        };

        const fixTimers = [0, 80, 200, 500].map((ms) =>
          setTimeout(() => {
            if (!cancelled) fixDetailMap();
          }, ms)
        );

        resizeObserver = new ResizeObserver(() => {
          requestAnimationFrame(() => {
            fixDetailMap();
          });
        });
        resizeObserver.observe(detailContainerRef.current);

        detailFixTimersRef.current = fixTimers;
      } catch (err) {
        console.error('Failed to initialize place detail map', err);
        setDetailMapFailed(true);
      }
    }, 120);

    return () => {
      cancelled = true;
      clearTimeout(timer);

      if (resizeObserver) {
        resizeObserver.disconnect();
      }

      if (detailMapRef.current) {
        detailFixTimersRef.current.forEach((t) => clearTimeout(t));
        detailFixTimersRef.current = [];
        try {
          detailMapRef.current.remove();
        } catch (err) {
          // ignore stale leaflet teardown issues
        }
        detailMapRef.current = null;
      }
    };
  }, [showPlaceDetail, signedCoverFor, accentHsl]);

  // continent > country > city, built offline from saved country text or lat/lng.
  const cityGroups = useMemo(() => groupByContinentCountry(
    cities.map((c, i) => ({ key: i, lat: c.centerLat, lng: c.centerLng, country: c.country, count: c.places.length, visits: c.totalVisits })),
    lang,
  ), [cities, lang]);
  const renderCityGroups = (renderCard: (city: CityCluster, index: number, country?: string) => ReactNode, grid = CITY_GRID) => {
    if (cityGroups.length <= 1 && (cityGroups[0]?.countries.length ?? 0) <= 1) return <div data-testid="city-grid" className={grid}>{cities.map((c, i) => renderCard(c, i))}</div>;
    const header = (key: string, label: string, count: number) => {
      const open = !collapsedGroups.has(key);
      return (
        <button
          type="button"
          onClick={() => toggleGroup(key)}
          aria-expanded={open}
          className={cn(
            'flex w-full items-center gap-2 rounded-lg py-1.5 text-left transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
            'font-handwriting text-subhead font-normal text-muted-foreground',
          )}
        >
          <ChevronRight size={14} className={cn('flex-shrink-0 text-muted-foreground/50 transition-transform', open && 'rotate-90')} />
          <span className="min-w-0 flex-1 truncate">{label}</span>
          <span className="flex-shrink-0 text-caption font-normal tabular-nums text-muted-foreground/60">{formatPlaceCount(count, lang)}</span>
        </button>
      );
    };
    return cityGroups.map((cg, gi) => (
      <section
        key={cg.continent}
        className={cn('relative space-y-1.5', gi > 0 && 'mt-6 border-t border-transparent pt-4')}
        data-testid={gi > 0 ? 'city-group-separator' : undefined}
      >
        {header(cg.continent, cg.label, cg.count)}
        {/* Cities sit directly under the continent (never another collapse);
            the country is just a small label on each row. */}
        {!collapsedGroups.has(cg.continent) && (
          <div data-testid="city-grid" className={cn(grid, 'pl-3')}>
            {cg.countries
              .flatMap((country) => country.items.map((item) => ({ item, country: country.known ? country.label : undefined })))
              .sort((x, y) => y.item.visits - x.item.visits)
              .map(({ item, country }) => renderCard(cities[item.key], item.key, country))}
          </div>
        )}
        {gi > 0 && <DoodleDivider edge="top" className="!mt-0 text-border/40" seed={8} />}
      </section>
    ));
  };

  const renderPlaceCard = (place: PlaceInfo, i: number) => {
        const resolvedCat = resolveCategory(place);
        const Icon = getCategoryIcon(resolvedCat);
        const color = categoryColors[resolvedCat] || categoryColors.other;
        const isActive = selectedPlace === place.name;
        const coverPhoto = getPlaceCoverPhoto(place);
        const openThis = () => {
          setSelectedPlace(place.name);
          if (mapRef.current) {
            mapRef.current.setView([place.lat, place.lng], 16, { animate: true });
          }
          openPlaceDetail(place);
        };
        return (
          <div
            key={place.name}
            onClick={openThis}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openThis(); } }}
            aria-label={`${place.name} — ${place.visits} ${place.visits === 1 ? t('map.visit') : t('map.visits')}`}
            className={cn(
              "group p-3.5 rounded-2xl bg-card flex items-center gap-3 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
              isActive
                ? "shadow-md ring-1 ring-primary/20"
                : "shadow-sm hover:shadow-md border border-border/30 hover:border-border/50"
            )}
            style={{ animationDelay: `${i * 40}ms` }}
          >
            {coverPhoto ? (
              <div className="w-11 h-11 rounded-2xl overflow-hidden shadow-sm flex-shrink-0 border border-[rgba(214,190,172,0.34)] bg-[rgba(232,130,90,0.06)]">
                <StorageImage src={coverPhoto} alt="" className="w-full h-full object-cover" loading="lazy" />
              </div>
            ) : (
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
                style={{ backgroundColor: withAlpha(color, 0.07) }}
              >
                <Icon size={16} style={{ color }} />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className={cn('font-medium text-footnote truncate leading-tight', displayPlaceName(place.name, lang).unnamed && 'italic text-muted-foreground/60')}>{displayPlaceName(place.name, lang).text}</p>
              <p data-testid="place-card-meta" className="mt-0.5 flex min-w-0 items-baseline whitespace-nowrap text-caption text-muted-foreground/60">
                {place.lastVisit && <span className="min-w-0 truncate">{formatLastVisited(place.lastVisit, lang)}</span>}
                <span className="shrink-0">
                  {place.lastVisit ? '\u00a0· ' : ''}
                  {place.visits} {place.visits === 1 ? t('map.visit') : t('map.visits')}
                  {place.photos.length > 0 && ` · ${place.photos.length} ${place.photos.length === 1 ? t('map.photo') : t('map.photos')}`}
                </span>
              </p>
            </div>
            <span className="text-lg font-semibold tabular-nums" style={{ color }}>{place.visits}</span>
            <ChevronRight size={16} className="text-muted-foreground/25 flex-shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:text-muted-foreground/50" />
          </div>
        );
  };

  const allCrumb = lang === 'zh' ? '全部' : 'All';
  const currentCountryLabel = useMemo(() => {
    if (!currentCity) return '';
    const saved = currentCity.country?.trim() ?? '';
    const code = countryCodeFromName(saved) ?? (saved ? null : countryCodeFromLatLng(currentCity.centerLat, currentCity.centerLng));
    return code ? countryLabel(code, lang) : saved;
  }, [currentCity, lang]);

  // "N countries" beside Visited cities (the rows already show the cities, so no "N cities").
  const countryCount = useMemo(() => cityGroups.reduce((n, g) => n + g.countries.filter((c) => c.known).length, 0), [cityGroups]);
  const countriesLine = lang === 'zh' ? `${countryCount} 个国家` : `${countryCount} ${countryCount === 1 ? 'country' : 'countries'}`;
  // Per city: its country (in the UI language) and first and last visit, for the stamp and its line.
  const cityFacts = useMemo(() => cities.map((c) => {
    const saved = c.country?.trim() ?? '';
    const code = countryCodeFromName(saved) ?? (saved ? null : countryCodeFromLatLng(c.centerLat, c.centerLng));
    let first: string | null = null;
    let last: string | null = null;
    for (const p of c.places) {
      const dates = [p.lastVisit, ...p.visitDetails.map((v) => v.date)].filter((d): d is string => !!d);
      for (const d of dates) {
        if (!first || d < first) first = d;
        if (!last || d > last) last = d;
      }
    }
    return { country: code ? countryLabel(code, lang) : saved || undefined, first, last };
  }), [cities, lang]);
  // The most recently visited city's stamp is the one pressed in when the Map opens.
  const newestCity = useMemo(() => {
    let best = -1;
    cityFacts.forEach((f, i) => { if (f.last && (best < 0 || f.last > (cityFacts[best].last ?? ''))) best = i; });
    return best;
  }, [cityFacts]);
  const openCity = (i: number) => { setSelectedPlace(null); setSelectedCityIdx(i); setViewMode('city'); setActiveCategory('all'); setPlaceQuery(''); };
  // Cities in the order they were visited (from visits already in memory): the globe's journey flight.
  const journey = useMemo(() => buildJourney(journeyVisitsFromCities(cities)), [cities]);
  const worldQueryTrimmed = worldQuery.trim();
  const worldHits = useMemo(() => searchPlaces(cities, worldQuery), [cities, worldQuery]);
  // Most recently visited place: where the globe's fly-in lands.
  const recentFocus = useMemo(() => {
    let best: PlaceInfo | null = null;
    for (const p of allPlaces) if (Number.isFinite(p.lat) && Number.isFinite(p.lng) && (!best || p.lastVisit > best.lastVisit)) best = p;
    return best ? { lat: best.lat, lng: best.lng } : null;
  }, [allPlaces]);

  // The route glyph; a dot marks route recording on.
  const routeIcon = (size: number) => (
    <span className="relative inline-flex">
      <Route size={size} />
      {routeRecording && (
        <span className="absolute -right-1 -top-1 h-1.5 w-1.5 rounded-full bg-primary" aria-hidden />
      )}
    </span>
  );

  const visitsWord = (n: number) => `${n} ${n === 1 ? t('map.visit') : t('map.visits')}`;
  const cityLabel = (city: CityCluster) => `${city.cityName} — ${city.places.length} ${lang === 'zh' ? '个地点' : (city.places.length === 1 ? 'place' : 'places')}`;
  /** "Since Apr 2025": when this city's stamp was first earned. */
  const sinceLine = (i: number) => {
    const { month, year } = stampDate(cityFacts[i]?.first ?? null);
    if (!month || !year) return null;
    return lang === 'zh' ? `${year}年${month}起` : `Since ${month} ${year}`;
  };
  const stampFor = (city: CityCluster, i: number) => {
    const { month, year } = stampDate(cityFacts[i]?.first ?? null);
    return (
      <CollectibleStamp
        look={stampLook}
        name={city.cityName}
        country={cityFacts[i]?.country}
        month={month}
        year={year}
        lang={lang}
        landing={i === newestCity && !reducedMotion}
      />
    );
  };
  const cityKeyDown = (i: number) => (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openCity(i); } };
  const pressProps = (i: number) => ({
    onPointerDown: () => setPressedStamp(i),
    onAnimationEnd: (e: React.AnimationEvent) => { if (e.animationName === 'doodle-stamp-press') setPressedStamp(null); },
  });
  const stampBox = (i: number, className: string, city: CityCluster) => (
    <div data-testid="city-stamp" className={cn(className, pressedStamp === i && 'doodle-stamp-press')}>{stampFor(city, i)}</div>
  );

  // Layout A: one line per city, led by its stamp.
  const renderStampRow = (city: CityCluster, i: number, countryName?: string) => {
    // The two biggest kinds of place, in words ("3 coffee · 2 outdoors").
    const counts = city.places.reduce<Record<string, number>>((acc, p) => {
      const resolved = resolveCategory(p);
      const key = categoryColors[resolved] ? resolved : 'other';
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {});
    const topKinds = Object.entries(counts).sort((a, b) => b[1] - a[1])
      .map(([cat, count]) => ({ count, key: categoryKeys.find(k => k.id === cat)?.labelKey }))
      .filter((k): k is { count: number; key: string } => !!k.key)
      .slice(0, 2)
      .map(k => `${k.count} ${lang === 'zh' ? t(k.key) : t(k.key).toLowerCase()}`);
    const since = sinceLine(i);
    return (
      <div
        key={i}
        onClick={() => openCity(i)}
        role="button"
        tabIndex={0}
        onKeyDown={cityKeyDown(i)}
        {...pressProps(i)}
        aria-label={cityLabel(city)}
        className="group w-full min-h-[44px] py-2 rounded-md hover:bg-secondary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 cursor-pointer transition-colors"
      >
        <div className="flex items-center gap-3.5">
          {stampBox(i, 'w-[3.75rem] flex-shrink-0 py-1', city)}
          <div className="flex-1 min-w-0">
            <p className="break-words font-serif text-subhead font-semibold leading-snug text-foreground">{city.cityName}</p>
            {/* One line always: the country truncates, the count never wraps. */}
            <p data-testid="city-card-meta" className="mt-0.5 flex min-w-0 items-baseline whitespace-nowrap text-caption text-muted-foreground/60">
              {countryName && <span className="min-w-0 truncate">{countryName}</span>}
              <span className="shrink-0">
                {countryName ? ' · ' : ''}{city.places.length} {lang === 'zh' ? '个地点' : (city.places.length === 1 ? 'place' : 'places')}
              </span>
            </p>
            {topKinds.length > 0 && (
              <p data-testid="city-card-mix" className="mt-0.5 text-caption2 text-muted-foreground/60">{topKinds.join(' · ')}</p>
            )}
            {/* How often, and since when: the facts the stamp stands for. */}
            <p className="mt-1 text-caption2 text-muted-foreground/70">
              <span data-testid="city-visit-count" className="tabular-nums text-muted-foreground/70">{visitsWord(city.totalVisits)}</span>
              {since && <span data-testid="city-first-visit">{' · '}{since}</span>}
            </p>
          </div>
          <DoodleChevron
            size={18}
            strokeWidth={1.6}
            className="text-muted-foreground/40 flex-shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:text-muted-foreground/70"
          />
        </div>
      </div>
    );
  };

  // Layouts B and C: a stamp with the city and its visits written under it. The month
  // and year are on the stamp's postmark, readable at this size, so no third line.
  const renderStampTile = (city: CityCluster, i: number) => {
    return (
      <div
        data-testid="city-stamp-tile"
        onClick={() => openCity(i)}
        role="button"
        tabIndex={0}
        onKeyDown={cityKeyDown(i)}
        {...pressProps(i)}
        aria-label={cityLabel(city)}
        className="block w-full cursor-pointer rounded-md p-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        {stampBox(i, 'mx-auto w-[88%]', city)}
        <p className="mt-2 break-words font-serif text-footnote font-semibold leading-snug text-foreground">{city.cityName}</p>
        <p className="text-caption2 text-muted-foreground/70">
          <span data-testid="city-visit-count" className="tabular-nums">{visitsWord(city.totalVisits)}</span>
        </p>
      </div>
    );
  };

  return (
    <div className="flex-1 flex flex-col pb-6">
      {showDayRoute && <DayRouteSheet moments={moments} onClose={() => setShowDayRoute(false)} />}
      {/* Header */}
      {viewMode === 'city' ? (
        <>
        <PageHeader
          className="px-5 pb-2 pt-2 sm:pb-3 sm:pt-3"
          // Desktop: a breadcrumb instead of a lone back arrow — "Life Map /
          // New York", where the first part goes back.
          title={
            <nav aria-label={lang === 'zh' ? '层级' : 'Breadcrumb'} className="flex min-w-0 max-w-[26rem] items-baseline gap-1.5 text-headline">
              <button
                type="button"
                onClick={() => { setViewMode('world'); }}
                className="shrink-0 font-normal text-muted-foreground transition-colors hover:text-foreground"
              >
                {allCrumb}
              </button>
              {currentCountryLabel && (
                <>
                  <ChevronRight aria-hidden size={14} className="shrink-0 self-center text-muted-foreground/50" />
                  <button
                    type="button"
                    onClick={() => { setViewMode('world'); }}
                    className="shrink-0 font-normal text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {currentCountryLabel}
                  </button>
                </>
              )}
              <ChevronRight aria-hidden size={14} className="shrink-0 self-center text-muted-foreground/50" />
              <span aria-current="page" className="min-w-0 truncate text-foreground">{currentCity?.cityName || t('map.places')}</span>
            </nav>
          }
          // Phones: the place count is already in the "All places (N)" heading below the map.
          right={isPhone ? undefined : (
            <span
              className="inline-flex items-baseline gap-1 rounded-full px-2.5 py-1 text-footnote font-medium"
              style={{ backgroundColor: 'hsl(var(--primary) / 0.12)', color: ACCENT_CSS }}
            >
              <span className="text-footnote font-semibold tabular-nums">{cityPlaces.length}</span>
              <span className="opacity-75">{t('map.places')}</span>
            </span>
          )}
        />
        </>
      ) : (
        <div className="flex-shrink-0 px-5 pb-1 pt-1 sm:pb-3 sm:pt-4">
          {/* Top of the page: find a place, and the Day route beside it. */}
          <div data-testid="map-top-row" className="flex items-center gap-3 lg:mx-auto lg:max-w-xl">
            {cities.length > 0 ? (
              <label className="flex min-w-0 flex-1 items-center gap-2 border-b border-border/50 focus-within:border-primary/60">
                <Search size={15} strokeWidth={2} aria-hidden className="flex-shrink-0 text-muted-foreground/60" />
                <input
                  type="text"
                  data-testid="world-place-search"
                  value={worldQuery}
                  onChange={(e) => setWorldQuery(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Escape') setWorldQuery(''); }}
                  placeholder={lang === 'zh' ? '找地点…' : 'Find a place…'}
                  aria-label={lang === 'zh' ? '找地点' : 'Find a place'}
                  enterKeyHint="search"
                  autoComplete="off"
                  className="min-h-[44px] min-w-0 flex-1 bg-transparent font-handwriting text-callout text-foreground placeholder:text-muted-foreground/55 focus:outline-none"
                />
                {worldQuery && (
                  <button
                    type="button"
                    onClick={() => setWorldQuery('')}
                    aria-label={lang === 'zh' ? '清除' : 'Clear'}
                    className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  >
                    <X size={14} />
                  </button>
                )}
              </label>
            ) : <div className="flex-1" />}
            <Button
              type="button"
              variant="ghost"
              onClick={() => setShowDayRoute(true)}
              className="h-11 min-w-11 flex-shrink-0 gap-1.5 rounded-md px-1 font-handwriting text-footnote font-normal text-muted-foreground hover:bg-transparent hover:text-foreground"
              aria-label={lang === 'zh' ? '一天的路线' : 'Day route'}
              title={lang === 'zh' ? '一天的路线' : 'Day route'}
            >
              {routeIcon(15)}
              {lang === 'zh' ? '一天的路线' : 'Day route'}
            </Button>
          </div>
          {/* Matches open right under the search line, above the globe. */}
          {worldQueryTrimmed && (
            <div className="mt-1 max-h-[45vh] overflow-y-auto lg:mx-auto lg:max-w-xl" data-testid="world-place-results">
              {worldHits.length === 0 ? (
                <p className="py-3 font-handwriting text-callout text-muted-foreground/70">
                  {lang === 'zh' ? `没有找到「${worldQueryTrimmed}」` : `Nothing matched “${worldQueryTrimmed}”.`}
                </p>
              ) : (
                <ul className="space-y-0.5">
                  {worldHits.map((hit) => {
                    const label = displayPlaceName(hit.place.name, lang);
                    return (
                      <li key={`${hit.cityIndex}-${hit.place.id ?? hit.place.name}`}>
                        <button
                          type="button"
                          onClick={() => {
                            setWorldQuery('');
                            openCity(hit.cityIndex);
                            setSelectedPlace(hit.place.name);
                            openPlaceDetail(hit.place);
                          }}
                          className="flex min-h-[44px] w-full items-baseline gap-2 rounded-md py-2 text-left hover:bg-secondary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                        >
                          <span className={cn('min-w-0 break-words font-handwriting text-callout text-foreground', label.unnamed && 'italic text-muted-foreground/60')}>{label.text}</span>
                          <span className="ml-auto flex-shrink-0 text-caption text-muted-foreground/70">
                            {[hit.cityName, hit.country].filter(Boolean).join(' · ')}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* Toolbar — category chips only. Search lives in the "All places" row below the map. */}
      {viewMode === 'city' && (
        <div className="px-5 pb-2">
          <div className="flex items-center gap-2">
            <>
                <div className="-mx-1 flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto px-1 no-scrollbar">
                  {categoryKeys
                    .filter(({ id }) => id === 'all' || (categoryCounts[id] ?? 0) > 0)
                    .map(({ id, labelKey, icon: Icon }) => {
                      const count = id === 'all' ? cityPlaces.length : (categoryCounts[id] ?? 0);
                      const isActive = activeCategory === id;
                      const accent = chipAccents[id] ?? chipAccents.other;
                      return (
                        <Button
                          key={id}
                          variant="ghost"
                          onClick={() => setActiveCategory(id)}
                          aria-pressed={isActive}
                          className={cn(
                            'inline-flex h-auto flex-shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                            !isActive && 'border-border/55 bg-transparent text-muted-foreground hover:text-foreground',
                          )}
                          style={
                            isActive
                              ? {
                                  backgroundColor: withAlpha(accent, 0.12),
                                  borderColor: withAlpha(accent, 0.45),
                                  color: accent,
                                }
                              : undefined
                          }
                        >
                          <Icon
                            size={13}
                            className={isActive ? '' : 'text-muted-foreground/70'}
                            style={isActive ? { color: accent } : undefined}
                          />
                          <span>{t(labelKey)}</span>
                          <span
                            className={cn(
                              'tabular-nums text-caption',
                              !isActive && 'text-muted-foreground/55',
                            )}
                            style={isActive ? { color: accent, opacity: 0.7 } : undefined}
                          >
                            {count}
                          </span>
                        </Button>
                      );
                    })}
                </div>
            </>
          </div>
        </div>
      )}

      {/* Map - hide when detail is open to prevent marker bleed */}
      <div className="relative mx-4 sm:mx-5" style={{ display: showPlaceDetail ? 'none' : undefined }}>
        {MAP_SAFE_MODE || mapPreviewFailed ? (
          <div
            className={cn(
              "rounded-2xl shadow-sm border border-border/40 bg-card/40 flex items-center justify-center text-center px-6",
              viewMode === 'world' ? 'h-[220px] lg:h-[260px]' : 'h-[180px] lg:h-[220px]'
            )}
          >
            <div>
              <p className="text-sm font-medium text-foreground/85">
                {mapPreviewFailed
                  ? (lang === 'zh' ? '地图预览加载失败' : 'Map preview failed to load')
                  : (lang === 'zh' ? '地图预览暂时关闭' : 'Map preview is temporarily off')}
              </p>
              <p className="mt-2 text-footnote leading-6 text-muted-foreground/65">
                {mapPreviewFailed
                  ? (lang === 'zh'
                    ? '地点列表和详情仍可用'
                    : 'The place list and detail view still work.')
                  : (lang === 'zh'
                    ? '地点列表和详情仍可用'
                    : 'The place list and detail view still work.')}
              </p>
            </div>
          </div>
        ) : (
          // The OUTER wrapper carries the view-dependent height. The inner div —
          // the one Leaflet initializes — MUST keep a constant className: Leaflet
          // imperatively adds its own classes (leaflet-container, leaflet-touch,
          // leaflet-grab …) to this node, and if React ever rewrites className
          // (e.g. a height class that differs between world/city view) it wipes
          // those out, stripping `.leaflet-container` styling and blanking the
          // map after switching views. Height now lives on the wrapper, so the
          // ref'd node's className never changes.
          <div
            data-testid="map-frame"
            className={cn(
              "overflow-hidden transition-[height] duration-200",
              // The globe floats on the page on its own; the flat city map keeps its card.
              // On phones the frame bleeds to the screen edges (cancelling the page gutters) so the sphere uses the full width.
              // Desktop: the frame takes the viewport height under the search line (the city list title still peeks in)
              // and is only a little wider than tall, centred, so the replay and credits sit by the sphere, not 600px away.
              viewMode === 'world' ? '-mx-6 h-[min(100vw,64vh)] sm:-mx-8 lg:mx-auto lg:h-[var(--globe-h)] lg:max-w-[calc(var(--globe-h)*1.3)] lg:[--globe-h:clamp(560px,calc(100vh_-_12rem),880px)]' : 'h-[300px] lg:h-96 rounded-2xl shadow-sm'
            )}
            style={viewMode === 'world' ? undefined : { border: '1px solid hsl(var(--border) / 0.4)' }}
          >
            {viewMode === 'world' && (
              <LifeGlobe
                cities={cities}
                boundaries={cityBoundaries}
                maxVisits={maxCityVisits}
                focus={recentFocus}
                lang={lang}
                onEnterCity={openCity}
                onFail={() => setMapPreviewFailed(true)}
                autoSpin={!showDayRoute}
                journey={journey}
              />
            )}
            <div ref={mapContainerRef} className="h-full w-full" style={viewMode === 'world' ? { display: 'none' } : undefined} />
          </div>
        )}
      </div>

      {/* World view: one section under the globe. Every visited city carries its own travel stamp. */}
      {viewMode === 'world' && !worldQueryTrimmed && (
        <section data-testid="map-layout" data-layout={mapLayout} className="mt-3 flex-1 px-5 sm:mt-4">
          <div className="mb-2 flex items-baseline gap-2">
            <h2 className="font-handwriting text-headline font-normal text-foreground">
              {lang === 'zh' ? '到访城市' : 'Visited cities'}
            </h2>
            {countryCount > 0 && (
              <span data-testid="visited-count" className="text-caption text-muted-foreground">{countriesLine}</span>
            )}
            {onOpenPostmarks && cities.length > 0 && (
              <button
                type="button"
                onClick={onOpenPostmarks}
                className="ml-auto min-h-[44px] -my-3 flex-shrink-0 font-handwriting text-footnote text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                {lang === 'zh' ? '集邮册' : 'Stamp album'}
              </button>
            )}
          </div>
          {cities.length === 0 ? (
            <div className="py-6">
              <p className="font-handwriting text-callout text-muted-foreground">{t('map.noPlaces')}</p>
              <p className="mt-1 text-footnote text-muted-foreground/70">{t('map.noPlacesHint')}</p>
            </div>
          ) : mapLayout === 'c' ? (
            <ul data-testid="city-shelf" className="-mx-5 flex items-start gap-4 overflow-x-auto px-5 pb-3 pt-2 no-scrollbar">
              {cities.map((city, i) => <li key={i} className="w-[6.25rem] flex-shrink-0">{renderStampTile(city, i)}</li>)}
            </ul>
          ) : mapLayout === 'b' ? (
            renderCityGroups((city, i) => <div key={i}>{renderStampTile(city, i)}</div>, 'grid grid-cols-3 items-start gap-x-4 gap-y-5 pt-1 sm:grid-cols-4 lg:grid-cols-6')
          ) : (
            <div className="space-y-2">{renderCityGroups(renderStampRow)}</div>
          )}
        </section>
      )}

      {/* City view: places list */}
      {viewMode === 'city' && (
        <div className="px-5 mt-4 flex-1 overflow-y-auto">
          <div className="mb-2.5 flex flex-wrap items-center gap-x-3 gap-y-2" data-testid="places-heading-row">
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="flex-shrink-0 font-handwriting text-headline font-normal text-foreground">
                {activeCategory === 'all'
                  ? t('map.allPlaces')
                  : t(categoryKeys.find(k => k.id === activeCategory)?.labelKey ?? 'map.allPlaces')
                } ({filteredPlaces.length})
              </h2>
              {(searchExpanded || placeQuery) ? (
                <div
                  className={cn(
                    'glass-thin flex h-8 w-44 min-w-0 items-center gap-1.5 rounded-full pl-2.5 pr-1 transition-colors focus-within:ring-2 focus-within:ring-primary/40',
                    placeQuery && 'border-primary/35',
                  )}
                >
                  <Search size={13} strokeWidth={2.1} className={cn('flex-shrink-0', placeQuery ? 'text-primary' : 'text-muted-foreground/70')} />
                  <input
                    value={placeQuery}
                    onChange={(e) => setPlaceQuery(e.target.value)}
                    placeholder={lang === 'zh' ? '搜索地点…' : 'Search places…'}
                    className="min-w-0 flex-1 bg-transparent text-caption text-foreground placeholder:text-muted-foreground/55 focus:outline-none"
                    aria-label={lang === 'zh' ? '搜索地点' : 'Search places'}
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setPlaceQuery('');
                        setSearchExpanded(false);
                      }
                    }}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => {
                      setPlaceQuery('');
                      setSearchExpanded(false);
                    }}
                    className="h-6 w-6 flex-shrink-0 rounded-full text-muted-foreground/70 hover:text-foreground"
                    aria-label={lang === 'zh' ? '关闭搜索' : 'Close search'}
                  >
                    <X size={12} />
                  </Button>
                </div>
              ) : cityPlaces.length > 4 && (
                <button
                  type="button"
                  onClick={() => setSearchExpanded(true)}
                  aria-label={lang === 'zh' ? '搜索地点' : 'Search places'}
                  className="glass-thin inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground/80 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  <Search size={14} strokeWidth={2.1} />
                </button>
              )}
            </div>
            <SlidingSegmented<PlaceSort>
              ariaLabel={lang === 'zh' ? '排序' : 'Sort places'}
              value={placeSort}
              className="ml-auto"
              buttonClassName="px-2.5 py-1 text-caption font-medium"
              options={([
                ['recent', lang === 'zh' ? '最近' : 'Recent'],
                ['visits', lang === 'zh' ? '最多' : 'Most visited'],
                ['name', lang === 'zh' ? '名称' : 'A–Z'],
              ] as Array<[PlaceSort, string]>).map(([mode, label]) => ({ value: mode, label, onSelect: () => setPlaceSort(mode) }))}
            />
          </div>

          {filteredPlaces.length === 0 ? (
            <div className="text-center py-12">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-secondary/60 flex items-center justify-center mb-3">
                <MapPin size={22} className="text-muted-foreground/40" />
              </div>
              <p className="text-muted-foreground/60 text-sm">
                {placeQuery.trim()
                  ? (lang === 'zh' ? '没有匹配的地点' : 'No matching places')
                  : t('map.noPlaces')}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleGroups.groups.map((group) => {
                const key = `venue:${group.key}`;
                const open = !!placeQuery.trim() || !collapsedGroups.has(key);
                return (
                  <section key={key} className="space-y-2">
                    <button
                      type="button"
                      onClick={() => toggleGroup(key)}
                      aria-expanded={open}
                      className="glass-thin flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    >
                      <ChevronRight size={14} className={cn('flex-shrink-0 text-muted-foreground/50 transition-transform', open && 'rotate-90')} />
                      <span className="min-w-0 flex-1 truncate text-footnote font-semibold text-foreground/90">{group.label}</span>
                      <span className="flex-shrink-0 text-caption tabular-nums text-muted-foreground/60">
                        {formatPlaceCount(group.places.length, lang)}
                        {group.lastVisit && <span className="hidden sm:inline">{` · ${formatLastVisited(group.lastVisit, lang)}`}</span>}
                      </span>
                    </button>
                    {open && (
                      <div className="space-y-2 pl-3 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
                        {group.places.map(renderPlaceCard)}
                      </div>
                    )}
                  </section>
                );
              })}
              {visibleGroups.ungrouped.length > 0 && (() => {
                const grouped = visibleGroups.groups.length > 0;
                const key = 'venue:other';
                const open = !grouped || !!placeQuery.trim() || !collapsedGroups.has(key);
                return (
                  <section className="space-y-2">
                    {grouped && (
                      <button
                        type="button"
                        onClick={() => toggleGroup(key)}
                        aria-expanded={open}
                        className="glass-thin flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                      >
                        <ChevronRight size={14} className={cn('flex-shrink-0 text-muted-foreground/50 transition-transform', open && 'rotate-90')} />
                        <span className="min-w-0 flex-1 truncate text-footnote font-semibold text-foreground/90">{lang === 'zh' ? '其他地点' : 'Other places'}</span>
                        <span className="flex-shrink-0 text-caption tabular-nums text-muted-foreground/60">{formatPlaceCount(visibleGroups.ungrouped.length, lang)}</span>
                      </button>
                    )}
                    {open && (
                      <div className={cn('space-y-2 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0', grouped && 'pl-3')}>
                        {visibleGroups.ungrouped.map(renderPlaceCard)}
                      </div>
                    )}
                  </section>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* Place detail overlay */}
      {showPlaceDetail && (
        <MapDetailErrorBoundary onClose={() => { setShowPlaceDetail(null); setSelectedPlace(null); }} lang={lang}>
          {(() => {
            const sortedVisits = [...showPlaceDetail.visitDetails].sort((a, b) => {
              const aTime = new Date(a.date).getTime();
              const bTime = new Date(b.date).getTime();
              return (Number.isNaN(bTime) ? 0 : bTime) - (Number.isNaN(aTime) ? 0 : aTime);
            });
            const allPhotos = Array.from(new Set([
              ...showPlaceDetail.photos,
              ...sortedVisits.flatMap((visit) => visit.photos),
            ]));
            const visitPhotoSet = new Set(sortedVisits.flatMap((visit) => visit.photos));
            const looseVisitPhotos = allPhotos.filter((photo) => !visitPhotoSet.has(photo));

            return (
              <>
                {/* Full-screen sheet: sits above the phone top bar (z-130) and clears the notch. */}
                <div className="fixed inset-0 z-[240] bg-background flex flex-col overflow-hidden pt-[env(safe-area-inset-top)]">
                  <div className="flex items-center gap-2 px-3 py-2.5 border-b border-border/40 flex-shrink-0 bg-background/95 backdrop-blur-sm">
                    <Button variant="ghost" size="icon" onClick={() => { setPhotoViewer(null); setShowPlaceDetail(null); setSelectedPlace(null); }} aria-label={lang === 'zh' ? '返回' : 'Back'} className="h-9 w-9 flex-shrink-0 rounded-full text-primary hover:text-primary">
                      <ChevronLeft size={26} strokeWidth={2.4} />
                    </Button>
                    <div className="flex-1 min-w-0">
                      <h2 className="truncate font-serif text-[17px] font-semibold text-foreground">{showPlaceDetail.name}</h2>
                      <p className="truncate text-footnote text-muted-foreground">
                        {showPlaceDetail.visits} {showPlaceDetail.visits === 1 ? t('map.visit') : t('map.visits')}
                        {showPlaceDetail.lastVisit && <> · {lang === 'zh' ? '最近 ' : 'last '}{formatVisitDateLabel(showPlaceDetail.lastVisit, formatDate)}</>}
                        {allPhotos.length > 0 && <> · {allPhotos.length} {allPhotos.length === 1 ? t('map.photo') : t('map.photos')}</>}
                      </p>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto">
                    <div className="px-4 pt-4 pb-3">
                      {!DETAIL_MAP_ENABLED ? (
                        <div
                          className="h-[220px] rounded-3xl overflow-hidden shadow-sm border border-border/40 bg-secondary/20 flex items-center justify-center px-4"
                        >
                          {getPlaceCoverPhoto(showPlaceDetail) ? (
                            <div className="flex w-full items-center gap-4">
                              <div className="h-24 w-24 overflow-hidden rounded-2xl border border-white/80 shadow-sm">
                                <StorageImage
                                  src={getPlaceCoverPhoto(showPlaceDetail)!}
                                  alt=""
                                  className="h-full w-full object-cover"
                                  loading="lazy"
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-semibold text-foreground">{showPlaceDetail.name}</p>
                                <p className="mt-1 text-footnote leading-5 text-muted-foreground/70">
                                  {showPlaceDetail.visits} {showPlaceDetail.visits === 1 ? t('map.visit') : t('map.visits')}
                                  {' · '}
                                  {showPlaceDetail.photos.length} {showPlaceDetail.photos.length === 1 ? t('map.photo') : t('map.photos')}
                                </p>
                                <p className="mt-2 text-footnote leading-5 text-muted-foreground/65">
                                  {lang === 'zh' ? '地图预览暂时关闭' : 'Map preview unavailable'}
                                </p>
                              </div>
                            </div>
                          ) : (
                            <div className="text-center">
                              <p className="text-sm font-medium text-foreground/85">{showPlaceDetail.name}</p>
                              <p className="mt-2 text-footnote leading-5 text-muted-foreground/65">
                                {lang === 'zh' ? '地图预览暂时关闭' : 'Map preview unavailable'}
                              </p>
                            </div>
                          )}
                        </div>
                      ) : detailMapFailed ? (
                        <div
                          className="h-[220px] rounded-3xl overflow-hidden shadow-sm border border-border/40 bg-secondary/20 flex items-center justify-center text-center px-6"
                        >
                          <div>
                            <p className="text-sm font-medium text-foreground/85">{showPlaceDetail.name}</p>
                            <p className="mt-1 text-footnote text-muted-foreground/65">
                              {lang === 'zh' ? '地图预览暂时不可用' : 'Map preview unavailable'}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div
                          className="h-[220px] rounded-3xl overflow-hidden shadow-sm"
                          style={{ border: '1px solid hsl(var(--border) / 0.3)' }}
                          ref={detailContainerRef}
                        />
                      )}
                    </div>

                    <div className="px-4 pt-1 pb-[max(2rem,env(safe-area-inset-bottom))]">
                      {/* One list, no duplicates: every photo lives under the visit it
                          belongs to. Photos are tap-to-zoom; only "View that day"
                          leaves this sheet. */}
                      <div className="mx-auto max-w-2xl space-y-3">
                        {looseVisitPhotos.length > 0 && (
                          <div className="flex gap-2 overflow-x-auto no-scrollbar">
                            {looseVisitPhotos.map((photo, index) => (
                              <button
                                key={`${photo}-${index}`}
                                type="button"
                                onClick={() => setPhotoViewer(photo)}
                                className="h-24 w-24 flex-shrink-0 overflow-hidden rounded-2xl bg-secondary/30"
                              >
                                <StorageImage src={photo} alt="" className="h-full w-full object-cover" loading="lazy" />
                              </button>
                            ))}
                          </div>
                        )}
                        {sortedVisits.length === 0 ? (
                          <EmptyState
                            variant="inline"
                            icon={<MapPinned size={18} />}
                            title={lang === 'zh' ? '还没有到访记录' : 'No visits yet'}
                            className="py-8"
                          />
                        ) : (
                          sortedVisits.map((visit, index) => {
                            const canOpen = !!onOpenDate && !!visit.date;
                            return (
                              <div
                                key={`${visit.momentId || visit.date || 'visit'}-${index}`}
                                className="rounded-2xl border border-border/40 bg-card/70 px-4 py-3.5"
                              >
                                <div className="flex items-center justify-between gap-3">
                                  <p className="text-footnote font-medium text-foreground/90">
                                    {visit.date ? formatVisitDateLabel(visit.date, formatDate) : (lang === 'zh' ? '未标注日期' : 'Undated')}
                                  </p>
                                  {canOpen && (
                                    <button
                                      type="button"
                                      onClick={() => onOpenDate!(visit.date)}
                                      className="inline-flex flex-shrink-0 items-center gap-0.5 text-footnote text-primary"
                                    >
                                      {lang === 'zh' ? '查看这一天' : 'View that day'}
                                      <ChevronRight size={14} />
                                    </button>
                                  )}
                                </div>
                                {visit.text && (
                                  <p className="mt-1.5 whitespace-pre-wrap text-subhead leading-6 text-foreground/80">
                                    {/* Title, then the note on its own line — never the raw marker. */}
                                    {[momentTitle(visit.text), parseSubtitleDetail(visit.text).detail?.trim()].filter(Boolean).join('\n')}
                                  </p>
                                )}
                                {visit.photos.length > 0 && (
                                  <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                                    {visit.photos.map((photo, photoIndex) => (
                                      <button
                                        key={`${photo}-${photoIndex}`}
                                        type="button"
                                        onClick={() => setPhotoViewer(photo)}
                                        aria-label={lang === 'zh' ? '查看照片' : 'View photo'}
                                        className="aspect-square overflow-hidden rounded-xl bg-secondary/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                                      >
                                        <StorageImage src={photo} alt="" className="h-full w-full object-cover" loading="lazy" />
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>
                </div>
                {photoViewer && (
                  <PhotoLightbox photos={[photoViewer]} onClose={() => setPhotoViewer(null)} closeLabel={lang === 'zh' ? '关闭' : 'Close'} />
                )}
              </>
            );
          })()}
        </MapDetailErrorBoundary>
      )}
    </div>
  );
}
