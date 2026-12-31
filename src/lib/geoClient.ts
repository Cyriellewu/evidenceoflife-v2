import { supabase } from '@/integrations/supabase/client';
import { haversineMeters, sanitizePlaceName } from '@/lib/geoPlaceName';
import type { GeoCoords } from '@/lib/geoCoords';
import { CJK_RE, fuzzyWordMatch, textWords } from '@/lib/placeFuzzy';

export type GeoPlaceResult = {
  name: string;
  lat: number;
  lng: number;
  category: string;
  distance_m?: number;
  city?: string;
  /** Other names the place goes by: brand, operator, alternative names. */
  alias?: string;
  /** Names in other languages (OSM name:zh …): matched, never displayed. */
  otherNames?: string;
  /** Reverse lookups: how specific the name is (a venue, a street address, or only an area / city). */
  precision?: 'poi' | 'street' | 'area';
};

type SearchOpts = {
  q: string;
  limit?: number;
  coords?: GeoCoords | null;
  /** Photon only: restrict to this box [minLon, minLat, maxLon, maxLat]. */
  bbox?: [number, number, number, number];
  /** Photon only: restrict to an OSM tag, e.g. "amenity:cafe". */
  osmTag?: string;
};

/** "Near me" for search: about 60 km around the person. */
export const LOCAL_SEARCH_RADIUS_M = 60_000;

export function bboxAround(c: GeoCoords, radiusM = LOCAL_SEARCH_RADIUS_M): [number, number, number, number] {
  const dLat = radiusM / 111_320;
  const dLng = radiusM / (111_320 * Math.max(0.2, Math.cos((c.lat * Math.PI) / 180)));
  return [c.lng - dLng, c.lat - dLat, c.lng + dLng, c.lat + dLat];
}

const fold = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const compactFold = (v: string) => fold(v).replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * Does a place name actually match what was typed? Free geocoders answer any
 * query with *something* nearby ("ha noi pho" → "Lake Tahoe Vacation Resort"),
 * so results that share no real word with the query are dropped. Accents are
 * ignored ("Phở" matches "pho"); words of 1–2 Latin letters ("ha") are too
 * common to count on their own.
 */
/** Query words that count on their own: 3+ Latin letters, or any non-Latin text. */
function queryWords(q: string): string[] {
  return fold(q).split(/[^\p{L}\p{N}]+/u).filter(w => w && (/[^\p{ASCII}]/u.test(w) || w.length >= 3));
}

/**
 * How well a place matches what was typed: one point per query word found in
 * its name or alias (brand / operator / other names), plus two when the whole
 * query appears. 0 = unrelated.
 */
/** Initials of a name's words: "New York Sports Club" → "nysc". */
function initials(name: string): string {
  return fold(name.split(',')[0]).split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(w => w[0]).join('');
}

export function placeMatchScore(place: { name: string; alias?: string; otherNames?: string }, q: string): number {
  const raw = `${place.name} ${place.alias ?? ''} ${place.otherNames ?? ''}`;
  const text = compactFold(raw);
  const qC = compactFold(q);
  if (!text || !qC) return 0;
  const qWords = queryWords(q);
  const matched = qWords.filter(w => text.includes(compactFold(w)));
  const words = matched.length;
  // "Columbia University" itself beats "Columbia University Bookstore".
  const exact = compactFold(place.name.split(',')[0]) === qC ? 1 : 0;
  // "nysc" for New York Sports Club.
  const acronym = /^[a-z]{2,6}$/.test(qC) && (initials(place.name) === qC || initials(place.alias ?? '') === qC) ? 3 : 0;
  const nameWords = textWords(raw);
  // "Ro" / "Rock": a word that starts with what was typed beats one that merely contains it (Broadway).
  const firstTyped = textWords(q)[0] ?? '';
  const prefix = firstTyped && nameWords.some(w => w.startsWith(firstTyped)) ? 1 : 0;
  const base = words + (text.includes(qC) ? 2 : 0) + exact + acronym;
  if (base > 0) return base + prefix;
  // Typos: "rockerfeler" / "rockerfe" for Rockefeller. Every unmatched
  // long-enough word must be close to a name word; worth less than a real match.
  const typoWords = qWords.filter(w => !matched.includes(w) && w.length >= 5 && !CJK_RE.test(w));
  if (typoWords.length > 0 && typoWords.length === qWords.length && typoWords.every(w => fuzzyWordMatch(w, nameWords))) return 1;
  // Typed in Chinese, place known only by a Latin-script name: the geocoder
  // matched it on a name we don't have (name:zh), so we can't judge — keep it, ranked low.
  if (CJK_RE.test(q) && !CJK_RE.test(raw)) return 0.5;
  return 0;
}

export function placeMatchesQuery(name: string, q: string, alias?: string): boolean {
  return placeMatchScore({ name, alias }, q) > 0;
}

/**
 * Merge result lists: places near the person first (closest first), then the
 * rest (closest first), without duplicates. A famous Hilton 4,000 km away
 * never outranks the one down the road.
 */
export function mergeSearchResults(
  lists: GeoPlaceResult[][],
  origin: GeoCoords | null,
  limit: number,
  nearM = LOCAL_SEARCH_RADIUS_M,
  /** When given, better matches come first within "near" and within "far". */
  q?: string,
): GeoPlaceResult[] {
  const seen = new Set<string>();
  const all: GeoPlaceResult[] = [];
  for (const list of lists) {
    for (const r of list) {
      const key = `${r.name.toLowerCase()}|${r.lat.toFixed(3)}|${r.lng.toFixed(3)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const distance_m = origin ? Math.round(haversineMeters(origin, { lat: r.lat, lng: r.lng })) : r.distance_m;
      all.push(distance_m === undefined ? r : { ...r, distance_m });
    }
  }
  if (!origin) return all.slice(0, limit);
  const score = (r: GeoPlaceResult) => (q ? placeMatchScore(r, q) : 0);
  const order = (a: GeoPlaceResult, b: GeoPlaceResult) =>
    score(b) - score(a) || (a.distance_m ?? 0) - (b.distance_m ?? 0);
  const near = all.filter(r => (r.distance_m ?? Infinity) <= nearM).sort(order);
  const far = all.filter(r => (r.distance_m ?? Infinity) > nearM).sort(order);
  return [...near, ...far].slice(0, limit);
}

type ReverseOpts = {
  lat: number;
  lng: number;
  lang?: string;
};

type PhotonProps = {
  name?: string;
  street?: string;
  housenumber?: string;
  city?: string;
  town?: string;
  village?: string;
  suburb?: string;
  district?: string;
  locality?: string;
  county?: string;
  postcode?: string;
  state?: string;
  country?: string;
  osm_value?: string;
  osm_key?: string;
  type?: string;
};

/** Public Overpass mirrors — free, no API key. Prefer CORS-friendly hosts. */
const OVERPASS_ENDPOINTS = [
  'https://overpass.kumi.systems/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
  'https://overpass-api.de/api/interpreter',
] as const;

/** Nearby search: walking distance first, widen once if the first pass is thin. */
const NEARBY_RADIUS_M = 150;
const NEARBY_WIDE_RADIUS_M = 600;
const NEARBY_MIN_NAMED = 5;
const NEARBY_MIRROR_MS = 2_500;
const NEARBY_BUDGET_MS = 6_000;
const NAME_SEARCH_RADIUS_M = 4_000;
/** Per-mirror wait for a by-name lookup, and when to also ask the next mirror. */
const NAME_SEARCH_MIRROR_MS = 4_000;
const NAME_SEARCH_HEDGE_MS = 1_200;

/**
 * Photon only accepts lang = default | en | de | fr; anything else (zh) is an
 * HTTP 400. Chinese falls back to "default" (the place's local-language name).
 */
export function photonLang(lang?: string): 'default' | 'en' | 'de' | 'fr' {
  const l = (lang ?? '').slice(0, 2).toLowerCase();
  if (l === 'de' || l === 'fr') return l;
  if (l === 'zh' || l === 'ja' || l === 'ko') return 'default';
  return 'en';
}

const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;

/** Street / neighbourhood / postcode text of a Photon hit, so "1200 Example Avenue" matches a building named otherwise. */
function photonAddressAlias(props: PhotonProps, label: string): string {
  const street = [props.housenumber, props.street].filter(Boolean).join(' ').trim();
  return [...new Set([street, props.suburb, props.district, props.postcode].map(v => (v ?? '').trim()).filter(v => v && !label.toLowerCase().includes(v.toLowerCase())))].join(' · ');
}

function photonLabel(props: PhotonProps): string {
  const primary =
    props.name ||
    [props.housenumber, props.street].filter(Boolean).join(' ').trim() ||
    props.city ||
    props.town ||
    props.village ||
    '';
  const city = props.city || props.town || props.village || props.state || '';
  if (primary && city && primary !== city && !primary.includes(city)) {
    return sanitizePlaceName(`${primary}, ${city}`, primary);
  }
  return sanitizePlaceName(primary || city, '');
}

function photonCategory(props: PhotonProps): string {
  const key = `${props.osm_key || ''} ${props.osm_value || ''} ${props.type || ''}`.toLowerCase();
  if (/restaurant|fast_food|food/.test(key)) return 'restaurant';
  if (/cafe|coffee|bar|pub|tea/.test(key)) return 'coffee';
  if (/shop|convenience|supermarket|mall/.test(key)) return 'grocery';
  if (/park|garden|nature|forest/.test(key)) return 'park';
  if (/museum|gallery|theatre|cinema|library/.test(key)) return 'museum';
  return 'other';
}

/** Map Overpass amenity/leisure/shop tags → app categories. */
export function overpassCategory(tags: Record<string, string | undefined>): string {
  const amenity = (tags.amenity || '').toLowerCase();
  const leisure = (tags.leisure || '').toLowerCase();
  const shop = (tags.shop || '').toLowerCase();
  const tourism = (tags.tourism || '').toLowerCase();
  if (/restaurant|fast_food|food_court|ice_cream/.test(amenity)) return 'restaurant';
  if (/cafe|coffee|bar|pub|biergarten/.test(amenity)) return 'coffee';
  if (/bakery|pastry|ice_cream|confectionery/.test(shop)) return 'restaurant';
  if (/supermarket|convenience|mall|grocery|greengrocer|department_store/.test(shop)) return 'grocery';
  if (/park|garden|nature_reserve/.test(leisure)) return 'park';
  if (/museum|gallery/.test(tourism) || amenity === 'library' || amenity === 'theatre' || amenity === 'cinema') {
    return 'museum';
  }
  return 'other';
}

export type OverpassElement = {
  type?: string;
  lat?: number;
  lon?: number;
  center?: { lat?: number; lon?: number };
  tags?: Record<string, string>;
};

/** Pure mapper — unit-tested without hitting Overpass. */
export function mapOverpassElements(
  elements: OverpassElement[],
  origin: GeoCoords,
  limit = 8,
): GeoPlaceResult[] {
  const mapped: GeoPlaceResult[] = [];
  for (const el of elements) {
    const tags = el.tags ?? {};
    const rawName = (tags.name || tags['name:en'] || tags['name:zh'] || '').trim();
    if (!rawName) continue;
    const lat = Number(el.lat ?? el.center?.lat);
    const lng = Number(el.lon ?? el.center?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const city = (tags['addr:city'] || tags['addr:town'] || '').trim();
    const name = city && !rawName.includes(city)
      ? sanitizePlaceName(`${rawName}, ${city}`, rawName)
      : sanitizePlaceName(rawName, rawName);
    if (!name) continue;
    // Brand / operator / other names: "Lake Tahoe Vacation Resort" is a Hilton
    // property, and people search for it as "hilton".
    // Street address too, so a row can say where it is ("889 Broadway").
    const street = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ').trim();
    const alias = [...new Set(
      [tags.brand, tags.operator, tags.alt_name, tags.official_name, tags.short_name, tags.old_name, street]
        .map(v => (v ?? '').trim())
        .filter(v => v && !rawName.toLowerCase().includes(v.toLowerCase())),
    )].join(' · ');
    const otherNames = [tags['name:zh'], tags['name:zh-Hans'], tags['name:zh-Hant']]
      .map(v => (v ?? '').trim()).filter(v => v && v !== rawName).join(' ');
    mapped.push({
      name,
      lat,
      lng,
      category: overpassCategory(tags),
      distance_m: Math.round(haversineMeters(origin, { lat, lng })),
      ...(city ? { city } : {}),
      ...(alias ? { alias } : {}),
      ...(otherNames ? { otherNames } : {}),
    });
  }
  mapped.sort((a, b) => (a.distance_m ?? 0) - (b.distance_m ?? 0));
  return mapped.slice(0, limit);
}

const FETCH_MS = 10_000;

async function fetchJson(url: string, init?: RequestInit, timeoutMs = FETCH_MS): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/** Public Photon API — free, no key, CORS-friendly (Komoot fair-use). */
async function photonSearch(opts: SearchOpts): Promise<GeoPlaceResult[]> {
  const limit = Math.max(1, Math.min(opts.limit ?? 8, 12));
  const params = new URLSearchParams({
    q: opts.q,
    limit: String(limit),
    lang: CJK.test(opts.q) ? 'default' : 'en',
  });
  if (opts.coords) {
    params.set('lat', String(opts.coords.lat));
    params.set('lon', String(opts.coords.lng));
    // Lean harder on "near me" than Photon's default.
    params.set('location_bias_scale', '0.1');
  }
  if (opts.bbox) params.set('bbox', opts.bbox.map(n => n.toFixed(5)).join(','));
  if (opts.osmTag) params.set('osm_tag', opts.osmTag);
  const json = (await fetchJson(`https://photon.komoot.io/api/?${params.toString()}`)) as {
    features?: Array<{
      geometry?: { coordinates?: [number, number] };
      properties?: PhotonProps;
    }>;
  };

  const origin = opts.coords ?? null;
  const mapped: GeoPlaceResult[] = (json.features ?? [])
    .map((f) => {
      const [lng, lat] = f.geometry?.coordinates ?? [];
      const props = f.properties ?? {};
      const name = photonLabel(props);
      if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      const distance_m = origin
        ? Math.round(haversineMeters(origin, { lat, lng }))
        : undefined;
      const alias = photonAddressAlias(props, name);
      return {
        name,
        lat,
        lng,
        category: photonCategory(props),
        ...(distance_m !== undefined ? { distance_m } : {}),
        ...(alias ? { alias } : {}),
        city: props.city || props.town || props.village || '',
      } as GeoPlaceResult;
    })
    .filter((r): r is GeoPlaceResult => r !== null);

  if (origin) {
    mapped.sort((a, b) => (a.distance_m ?? 0) - (b.distance_m ?? 0));
  }
  return mapped.slice(0, limit);
}

/** Neighbourhood / city-level name from Photon props; '' when none. */
function photonArea(props: PhotonProps): string {
  return [props.suburb, props.district, props.locality, props.city, props.town, props.village, props.county]
    .map(v => sanitizePlaceName((v ?? '').trim(), ''))
    .find(Boolean) ?? '';
}

/** City-level name only (for the `city` field). */
function photonCity(props: PhotonProps): string {
  return [props.city, props.town, props.village, props.county]
    .map(v => sanitizePlaceName((v ?? '').trim(), ''))
    .find(Boolean) ?? '';
}

/** Reverse-geocode name: POI/street label, else neighbourhood/city, else ''. Never a placeholder. */
export function photonReverseName(props: PhotonProps): string {
  const hasPoiOrStreet = Boolean(props.name || props.street);
  return (hasPoiOrStreet ? photonLabel(props) : '') || photonArea(props) || photonLabel(props);
}

async function photonReverse(opts: ReverseOpts): Promise<GeoPlaceResult> {
  const params = new URLSearchParams({
    lat: String(opts.lat),
    lon: String(opts.lng),
    lang: photonLang(opts.lang),
  });
  const json = (await fetchJson(`https://photon.komoot.io/reverse?${params.toString()}`)) as {
    features?: Array<{
      geometry?: { coordinates?: [number, number] };
      properties?: PhotonProps;
    }>;
  };
  const feature = json.features?.[0];
  const props = feature?.properties ?? {};
  const [lng, lat] = feature?.geometry?.coordinates ?? [opts.lng, opts.lat];
  return {
    name: photonReverseName(props),
    lat: Number.isFinite(lat) ? lat : opts.lat,
    lng: Number.isFinite(lng) ? lng : opts.lng,
    category: photonCategory(props),
    city: photonCity(props),
    distance_m: 0,
    precision: photonReversePrecision(props),
  };
}

/** A venue, a street address, or only a neighbourhood / city. */
export function photonReversePrecision(props: PhotonProps): 'poi' | 'street' | 'area' {
  const key = (props.osm_key ?? '').toLowerCase();
  if (props.name && !/^(place|boundary|highway|landuse)$/.test(key)) return 'poi';
  if (props.street || (props.name && key === 'highway')) return 'street';
  return 'area';
}

export async function edgeSearch(opts: SearchOpts): Promise<GeoPlaceResult[]> {
  const body: Record<string, unknown> = {
    type: 'search',
    q: opts.q,
    limit: opts.limit ?? 8,
  };
  if (opts.coords) {
    body.lat = opts.coords.lat;
    body.lng = opts.coords.lng;
  }
  const { data, error } = await supabase.functions.invoke('geo', { body });
  if (error) throw error;
  return (data?.results ?? [])
    .map((r: Record<string, unknown>) => ({
      name: sanitizePlaceName(String(r.name ?? ''), ''),
      lat: Number(r.lat),
      lng: Number(r.lng),
      category: String(r.category || 'other'),
      distance_m: typeof r.distance_m === 'number' ? r.distance_m : undefined,
    }))
    .filter((r: GeoPlaceResult) => r.name && Number.isFinite(r.lat) && Number.isFinite(r.lng));
}

async function edgeReverse(opts: ReverseOpts): Promise<GeoPlaceResult> {
  const { data, error } = await supabase.functions.invoke('geo', {
    body: { type: 'reverse', lat: opts.lat, lng: opts.lng, lang: opts.lang },
  });
  if (error) throw error;
  const name = sanitizePlaceName(String(data?.name ?? ''), '');
  const city = sanitizePlaceName(String(data?.city ?? ''), '');
  return {
    name: name || city,
    lat: opts.lat,
    lng: opts.lng,
    category: String(data?.category || 'other'),
    city: city || undefined,
    distance_m: 0,
    precision: name && name !== city ? 'street' : 'area',
  };
}

export function buildNearbyOverpassQuery(coords: GeoCoords, radiusM = NEARBY_RADIUS_M): string {
  const { lat, lng } = coords;
  const r = Math.min(Math.max(1, Math.round(radiusM)), NEARBY_WIDE_RADIUS_M);
  // One clause: any named amenity / shop / tourism / leisure feature (node,
  // way or relation) around the person.
  return `
[out:json][timeout:6];
nwr["name"][~"^(amenity|shop|tourism|leisure)$"~"."](around:${r},${lat},${lng});
out center 80;
`.trim();
}

async function overpassQuery(query: string, coords: GeoCoords, limit: number): Promise<GeoPlaceResult[]> {
  // Simple urlencoded POST (no custom headers) so browsers skip CORS preflight.
  const body = new URLSearchParams({ data: query });
  let lastErr: unknown;
  // ~2.5 s per mirror so two mirrors fit inside the caller's 6 s budget.
  for (const endpoint of OVERPASS_ENDPOINTS.slice(0, 2)) {
    try {
      const json = (await fetchJson(endpoint, { method: 'POST', body }, NEARBY_MIRROR_MS)) as {
        elements?: OverpassElement[];
      };
      return mapOverpassElements(json.elements ?? [], coords, limit);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Overpass nearby failed');
}

async function overpassNearby(coords: GeoCoords, limit = 12): Promise<GeoPlaceResult[]> {
  const near = await overpassQuery(buildNearbyOverpassQuery(coords, NEARBY_RADIUS_M), coords, limit);
  if (near.length >= NEARBY_MIN_NAMED) return near;
  // Thin area: widen once. Keep what we had if the retry fails.
  try {
    return await overpassQuery(buildNearbyOverpassQuery(coords, NEARBY_WIDE_RADIUS_M), coords, limit);
  } catch {
    return near;
  }
}

async function photonNearby(coords: GeoCoords, lang?: string): Promise<GeoPlaceResult[]> {
  const queries = lang?.startsWith('zh')
    ? ['咖啡', '餐厅', '公园']
    : ['cafe', 'restaurant', 'park'];
  const batches = await Promise.all(
    queries.map((q) =>
      // Category words ("cafe") stay a plain Photon call in a small box — the
      // full near-first search (with OSM name lookups) is for typed queries.
      photonSearch({ q, limit: 4, coords, bbox: bboxAround(coords, 3_000) }).catch(() => [] as GeoPlaceResult[]),
    ),
  );
  return batches.flat();
}

/**
 * Prefer free no-key Photon; fall back to the Nominatim edge proxy.
 * Neither path requires a paid API key.
 */
/**
 * Words that say what kind of place it is rather than which one ("center" in
 * "new york sport center" for New York Sports Club). Left out of the by-name
 * lookup so a wrong guess at them doesn't hide the place.
 */
const GENERIC_PLACE_WORDS = new Set([
  'the', 'and', 'center', 'centre', 'club', 'gym', 'fitness', 'studio', 'place', 'shop', 'store',
]);

/**
 * Overpass by-name query around the person. Every distinctive word must match
 * (in any of the name / brand / operator tags): ORing them pulled in every
 * "New …" and "York …" around Manhattan, and the 60-element cap then dropped
 * the place actually asked for. A short all-letter query also matches as
 * initials ("nysc" → New York Sports Club).
 */
export function overpassNameQuery(safe: string, coords: GeoCoords): string {
  const around = `(around:${NAME_SEARCH_RADIUS_M},${coords.lat},${coords.lng})`;
  const keys = '^(name|name:en|name:zh|alt_name|official_name|short_name|old_name|brand|operator)$';
  const all = queryWords(safe);
  const specific = all.filter(w => !GENERIC_PLACE_WORDS.has(w));
  const terms = (specific.length > 0 ? specific : all.length > 0 ? all : [safe.toLowerCase()]).slice(0, 4);
  const best = [`nwr${terms.map(t => `[~"${keys}"~"${t}",i]`).join('')}${around};`];
  const compact = safe.replace(/\s+/g, '');
  if (/^[a-z]{2,6}$/i.test(compact) && all.length <= 1) {
    const pattern = compact.toLowerCase().split('').map(c => `${c}[^ ]*`).join(' ');
    best.push(`nwr[~"^(name|brand)$"~"^${pattern}",i]${around};`);
  }
  let query = `[out:json][timeout:6];(${best.join('')})->.best;.best out center tags 40;`;
  // A typo in one word shouldn't lose everything: also the longest word
  // alone, output separately so it can't crowd out the all-words matches.
  if (terms.length > 1) {
    const longest = [...terms].sort((a, b) => b.length - a.length)[0];
    query += `(nwr[~"${keys}"~"${longest}",i]${around}; - .best;);out center tags 20;`;
  }
  return query;
}

/** Named places matching the query within ~4 km, from OSM directly (catches hotels/clubs Photon misses). */
async function overpassNameSearch(q: string, coords: GeoCoords, limit = 10): Promise<GeoPlaceResult[]> {
  // Only letters, digits, spaces, ' and - reach the Overpass query: nothing
  // that could end the string or act as a regex operator, so no escaping needed.
  const safe = q.replace(/[^\p{L}\p{N}\s'-]+/gu, ' ').replace(/\s+/g, ' ').trim();
  if (safe.length < 2) return [];
  const query = overpassNameQuery(safe, coords);
  const body = new URLSearchParams({ data: query });
  // Hedged mirrors: the caller gives this ~4.5 s, so waiting 6 s on the first
  // mirror (as before) meant a slow mirror always won and the others were
  // never asked. Start the next mirror when the previous one is slow or fails;
  // the first good answer wins.
  const elements = await new Promise<OverpassElement[] | null>((resolve) => {
    let next = 0;
    let pending = 0;
    let done = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const launch = () => {
      if (done || next >= OVERPASS_ENDPOINTS.length) return;
      const endpoint = OVERPASS_ENDPOINTS[next++];
      pending += 1;
      timers.push(setTimeout(launch, NAME_SEARCH_HEDGE_MS));
      fetchJson(endpoint, { method: 'POST', body }, NAME_SEARCH_MIRROR_MS)
        .then((json) => {
          if (done) return;
          done = true;
          timers.forEach(clearTimeout);
          resolve((json as { elements?: OverpassElement[] }).elements ?? []);
        })
        .catch(() => {
          pending -= 1;
          if (done) return;
          if (next < OVERPASS_ENDPOINTS.length) launch();
          else if (pending === 0) { done = true; resolve(null); }
        });
    };
    launch();
  });
  if (!elements) return [];
  return mapOverpassElements(elements, coords, 60)
    .filter(p => placeMatchScore(p, q) > 0)
    .sort((a, b) => placeMatchScore(b, q) - placeMatchScore(a, q) || (a.distance_m ?? 0) - (b.distance_m ?? 0))
    .slice(0, limit);
}

type NominatimHit = {
  lat?: string;
  lon?: string;
  name?: string;
  display_name?: string;
  category?: string;
  type?: string;
  address?: Record<string, string | undefined>;
};

/** Pure mapper for Nominatim jsonv2 search hits. */
export function mapNominatimHits(hits: NominatimHit[], origin: GeoCoords | null): GeoPlaceResult[] {
  const out: GeoPlaceResult[] = [];
  for (const h of hits) {
    const lat = Number(h.lat);
    const lng = Number(h.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const a = h.address ?? {};
    const street = [a.house_number, a.road].filter(Boolean).join(' ').trim();
    const primary = (h.name || '').trim() || street || (h.display_name || '').split(',')[0].trim();
    const city = (a.city || a.town || a.village || '').trim();
    const name = city && primary && !primary.includes(city)
      ? sanitizePlaceName(`${primary}, ${city}`, primary)
      : sanitizePlaceName(primary, '');
    if (!name) continue;
    const alias = [...new Set([street, a.neighbourhood || a.suburb].map(v => (v ?? '').trim()))]
      .filter(v => v && !name.toLowerCase().includes(v.toLowerCase()))
      .join(' · ');
    out.push({
      name,
      lat,
      lng,
      category: overpassCategory({ [h.category ?? '']: h.type }),
      ...(origin ? { distance_m: Math.round(haversineMeters(origin, { lat, lng })) } : {}),
      ...(city ? { city } : {}),
      ...(alias ? { alias } : {}),
    });
  }
  return out;
}

let nominatimNextAt = 0;

/**
 * OSM Nominatim straight from the browser — a second free, keyless geocoder
 * for when Photon (a best-effort demo server) is down or throttling, and the
 * edge proxy's shared server IP is refused. Only used as a fallback, at most
 * one request a second, per Nominatim's usage policy.
 */
export async function nominatimSearch(opts: SearchOpts): Promise<GeoPlaceResult[]> {
  const wait = nominatimNextAt - Date.now();
  nominatimNextAt = Math.max(Date.now(), nominatimNextAt) + 1_000;
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  const params = new URLSearchParams({
    q: opts.q,
    format: 'jsonv2',
    addressdetails: '1',
    limit: String(Math.max(1, Math.min(opts.limit ?? 8, 10))),
  });
  if (!CJK.test(opts.q)) params.set('accept-language', 'en');
  if (opts.coords) {
    const [minLon, minLat, maxLon, maxLat] = bboxAround(opts.coords);
    params.set('viewbox', [minLon, maxLat, maxLon, minLat].map(n => n.toFixed(5)).join(','));
  }
  const json = await fetchJson(`https://nominatim.openstreetmap.org/search?${params.toString()}`, undefined, 6_000);
  return mapNominatimHits(Array.isArray(json) ? (json as NominatimHit[]) : [], opts.coords ?? null);
}

const within = <T,>(p: Promise<T>, ms: number, fallback: T): Promise<T> =>
  Promise.race([p.catch(() => fallback), new Promise<T>(resolve => setTimeout(() => resolve(fallback), ms))]);

/**
 * A few everyday category words (English / Chinese) → the OSM tag Photon can
 * filter on, so "cafe" or "图书馆" lists cafes / libraries near the person
 * even when their names don't say so.
 */
const CATEGORY_TAGS: Array<[RegExp, string, string]> = [
  [/^(cafes?|coffee( shop)?|咖啡(店|馆|厅)?)$/, 'amenity:cafe', 'cafe'],
  [/^(restaurants?|food|餐厅|餐馆|饭店|饭馆)$/, 'amenity:restaurant', 'restaurant'],
  [/^(bars?|pubs?|酒吧)$/, 'amenity:bar', 'bar'],
  [/^(librar(y|ies)|图书馆)$/, 'amenity:library', 'library'],
  [/^(museums?|博物馆|美术馆)$/, 'tourism:museum', 'museum'],
  [/^(parks?|公园)$/, 'leisure:park', 'park'],
  [/^(supermarkets?|grocery|groceries|超市)$/, 'shop:supermarket', 'supermarket'],
];

export function categoryQuery(q: string): { osmTag: string; word: string } | null {
  const v = q.trim().toLowerCase().replace(/\s+/g, ' ');
  const hit = CATEGORY_TAGS.find(([re]) => re.test(v));
  return hit ? { osmTag: hit[1], word: hit[2] } : null;
}

/** With something nearby, results this far away are noise (FAO in Italy for FAO Schwarz in Manhattan). */
const FAR_DROP_M = 1_500_000;

/**
 * A misspelt word ("rockerfeler") finds nothing; its first letters usually
 * do. Only for one longish Latin word, so at most one extra request.
 */
function typoPrefix(q: string): string | null {
  if (CJK.test(q) || !/^[\p{L}'-]{7,}$/u.test(q)) return null;
  return q.slice(0, 5);
}

export async function searchPlaces(opts: SearchOpts): Promise<GeoPlaceResult[]> {
  const q = opts.q.trim();
  if (q.length < 2) return [];
  const limit = opts.limit ?? 8;
  // Knowing where the person is (a GPS fix, or the area of their saved
  // places): ask for places around them first (Photon in a box around them +
  // OSM by name nearby), then the wider world, and rank near-first. Without
  // coords, behave as before.
  if (opts.coords) {
    const coords = opts.coords;
    const category = categoryQuery(q);
    const [local, nameNear, global, ofKind] = await Promise.all([
      within(photonSearch({ ...opts, q, limit: 12, bbox: bboxAround(coords) }), 5_000, [] as GeoPlaceResult[]),
      within(overpassNameSearch(q, coords), 4_500, [] as GeoPlaceResult[]),
      within(photonSearch({ ...opts, q, limit: 8 }), 5_000, [] as GeoPlaceResult[]),
      category
        ? within(photonSearch({ ...opts, q: category.word, limit: 12, bbox: bboxAround(coords, 5_000), osmTag: category.osmTag }), 5_000, [] as GeoPlaceResult[])
        : Promise.resolve([] as GeoPlaceResult[]),
    ]);
    // Photon hits carry their street / neighbourhood in `alias`, so an address
    // query ("1200 Example Avenue") still matches a building named something else.
    const relevant = (list: GeoPlaceResult[]) => list.filter(r => placeMatchScore(r, q) > 0);
    // With something near, drop what is thousands of km away.
    const trimFar = (list: GeoPlaceResult[]) =>
      list.some(r => (r.distance_m ?? Infinity) <= LOCAL_SEARCH_RADIUS_M)
        ? list.filter(r => (r.distance_m ?? 0) <= FAR_DROP_M)
        : list;
    // Category hits are the right kind of place by tag; nearest first, not by name.
    if (ofKind.length > 0) {
      return trimFar(mergeSearchResults([ofKind, relevant(nameNear), relevant(local)], coords, limit));
    }
    // OSM-by-name first so its brand/operator alias survives de-duplication.
    let merged = mergeSearchResults([relevant(nameNear), relevant(local), relevant(global)], coords, limit, LOCAL_SEARCH_RADIUS_M, q);
    const prefix = merged.length === 0 ? typoPrefix(q) : null;
    if (prefix) {
      // Keep only what still resembles the whole word typed.
      const retry = await within(photonSearch({ ...opts, q: prefix, limit: 12 }), 5_000, [] as GeoPlaceResult[]);
      merged = mergeSearchResults([relevant(retry)], coords, limit, LOCAL_SEARCH_RADIUS_M, q);
    }
    // Nothing near the anchor (Photon and Overpass found nothing here, or are
    // down): also ask Nominatim around it, then the edge proxy.
    if (!merged.some(r => (r.distance_m ?? Infinity) <= LOCAL_SEARCH_RADIUS_M)) {
      const nomi = relevant(await within(nominatimSearch({ ...opts, q }), 6_500, [] as GeoPlaceResult[]));
      if (nomi.length > 0) return trimFar(mergeSearchResults([nomi, merged], coords, limit, LOCAL_SEARCH_RADIUS_M, q));
    }
    if (merged.length > 0) return trimFar(merged);
    return relevant(await edgeSearch(opts).catch(() => [] as GeoPlaceResult[]));
  }
  try {
    const photon = await photonSearch(opts);
    if (photon.length > 0) return photon;
  } catch {
    /* fall through */
  }
  const nomi = await within(nominatimSearch({ ...opts, q }), 6_500, [] as GeoPlaceResult[]);
  if (nomi.length > 0) return [...nomi].sort((a, b) => placeMatchScore(b, q) - placeMatchScore(a, q)).slice(0, limit);
  return edgeSearch(opts);
}

export async function reversePlace(opts: ReverseOpts): Promise<GeoPlaceResult> {
  try {
    const r = await photonReverse(opts);
    if (r.name || r.city) return r;
  } catch {
    /* fall through to the edge proxy */
  }
  return edgeReverse(opts);
}

/** A photo's GPS names the venue it was taken in when one is this close. */
export const PHOTO_POI_RADIUS_M = 40;

/** Named venues around a point, minus street furniture that is not a place to have been. */
export function buildPhotoPoiQuery(coords: GeoCoords, radiusM = PHOTO_POI_RADIUS_M): string {
  const r = Math.max(1, Math.round(radiusM));
  const furniture = '^(bicycle_rental|bicycle_parking|parking|parking_entrance|parking_space|atm|bench|post_box|telephone|charging_station|vending_machine|taxi|waste_basket|drinking_water|toilets|recycling|fountain|bus_station)$';
  return `[out:json][timeout:6];nwr["name"][~"^(amenity|shop|tourism|leisure)$"~"."]["amenity"!~"${furniture}"](around:${r},${coords.lat},${coords.lng});out center 20;`;
}

type NominatimReverseHit = NominatimHit & { error?: string };

/** OSM Nominatim reverse from the browser (free, keyless, ≤1 request/s): a venue or "house number + street". */
export async function nominatimReverse(opts: ReverseOpts): Promise<GeoPlaceResult | null> {
  const wait = nominatimNextAt - Date.now();
  nominatimNextAt = Math.max(Date.now(), nominatimNextAt) + 1_000;
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  const params = new URLSearchParams({
    lat: String(opts.lat),
    lon: String(opts.lng),
    format: 'jsonv2',
    zoom: '18',
    addressdetails: '1',
  });
  if (!(opts.lang ?? '').startsWith('zh')) params.set('accept-language', 'en');
  const h = (await fetchJson(`https://nominatim.openstreetmap.org/reverse?${params.toString()}`, undefined, 6_000)) as NominatimReverseHit;
  if (!h || h.error) return null;
  const lat = Number(h.lat);
  const lng = Number(h.lon);
  const a = h.address ?? {};
  const venue = /^(amenity|shop|tourism|leisure|craft|office)$/.test(h.category ?? '') ? (h.name ?? '').trim() : '';
  const street = [a.house_number, a.road].filter(Boolean).join(' ').trim();
  const primary = sanitizePlaceName(venue || street, '');
  if (!primary) return null;
  const city = (a.city || a.town || a.village || '').trim();
  return {
    name: city && !primary.includes(city) ? `${primary}, ${city}` : primary,
    lat: Number.isFinite(lat) ? lat : opts.lat,
    lng: Number.isFinite(lng) ? lng : opts.lng,
    category: venue ? overpassCategory({ [h.category ?? '']: h.type }) : 'other',
    ...(city ? { city } : {}),
    distance_m: 0,
    precision: venue ? 'poi' : 'street',
  };
}

/**
 * Name the place a photo was taken from its GPS: the nearest named venue
 * within ~40 m, else a street address ("889 Broadway"), and only then the
 * neighbourhood / city. Plain reverse geocoding often stopped at the city
 * ("New York") for every photo of a day out.
 */
export async function namePhotoPlace(opts: ReverseOpts): Promise<GeoPlaceResult | null> {
  const here = { lat: opts.lat, lng: opts.lng };
  const [pois, rev] = await Promise.all([
    within(overpassQuery(buildPhotoPoiQuery(here), here, 5), NEARBY_BUDGET_MS, [] as GeoPlaceResult[]),
    reversePlace(opts).catch(() => null),
  ]);
  const city = rev?.city || '';
  const poi = pois.find(p => (p.distance_m ?? Infinity) <= PHOTO_POI_RADIUS_M);
  if (poi) {
    const name = city && !poi.name.includes(',') && !poi.name.includes(city) ? `${poi.name}, ${city}` : poi.name;
    return { ...poi, name, ...(city ? { city } : {}), distance_m: 0, precision: 'poi' };
  }
  if (rev?.name && rev.precision && rev.precision !== 'area') return rev;
  const street = await within(nominatimReverse(opts), 6_500, null);
  if (street) return { ...street, city: street.city || city || undefined };
  return rev;
}

/**
 * Map-style “near me” recommendations:
 * reverse for the place underfoot, then Photon keyword hits (fast), with
 * Overpass OSM POIs as a parallel enrichment when it responds in time.
 */
export async function nearbyRecommendations(
  coords: GeoCoords,
  lang?: string,
): Promise<GeoPlaceResult[]> {
  // Reverse and the nearby lookups run in parallel; a failing reverse must not
  // hide the places around the person.
  const herePromise = reversePlace({ ...coords, lang });
  const photonPromise = photonNearby(coords, lang);
  const overpassPromise = within(
    overpassNearby(coords, 12),
    NEARBY_BUDGET_MS,
    [] as GeoPlaceResult[],
  );

  const [hereRes, photonRes, overpassRes] = await Promise.allSettled([
    herePromise,
    photonPromise,
    overpassPromise,
  ]);
  const here = hereRes.status === 'fulfilled' ? hereRes.value : null;
  const photonHits = photonRes.status === 'fulfilled' ? photonRes.value : [];
  const overpassHits = overpassRes.status === 'fulfilled' ? overpassRes.value : [];
  if (!here && photonHits.length === 0 && overpassHits.length === 0) {
    if (hereRes.status === 'rejected') throw hereRes.reason;
    throw new Error('Nearby lookup failed');
  }

  const seen = new Set<string>();
  const out: GeoPlaceResult[] = [];
  const push = (r: GeoPlaceResult) => {
    const key = `${r.name}|${r.lat.toFixed(4)}|${r.lng.toFixed(4)}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(r);
  };

  // A reverse result with no real name is not a place to offer.
  if (here && (here.name || here.city)) push({ ...here, name: here.name || here.city || '', distance_m: 0 });
  for (const r of [...overpassHits, ...photonHits]) push(r);

  return out
    .sort((a, b) => (a.distance_m ?? 0) - (b.distance_m ?? 0))
    .slice(0, 12);
}
