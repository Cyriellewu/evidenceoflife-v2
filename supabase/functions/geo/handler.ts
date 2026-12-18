// Nominatim proxy (search + reverse + map batches). Pure request handling
// lives here so it can be tested without a network or a Supabase backend;
// index.ts keeps auth and wires the real dependencies.

export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

type Body =
  | { type: 'search'; q: string; limit?: number; lat?: number; lng?: number }
  | { type: 'reverse'; lat: number; lng: number; lang?: string }
  | { type: 'reclassify'; places: Array<{ id: string; name: string; lat: number; lng: number }> }
  | { type: 'boundaries'; cities: Array<{ name: string; lat: number; lng: number }> };

/**
 * Nominatim usage policy: identify the app (User-Agent + Referer), at most
 * 1 request/second, no bulk hammering. The shared Supabase egress IP gets
 * refused quickly if we retry or loop, so failures are reported, not retried.
 */
export const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';
export const NOMINATIM_HEADERS: Record<string, string> = {
  Accept: 'application/json',
  'User-Agent':
    'EvidenceOfLife/1.0 (+https://evidenceoflife-v2.vercel.app; https://github.com/Cyriellewu/evidenceoflife-v2)',
  Referer: 'https://evidenceoflife-v2.vercel.app/',
};
/** One upstream call (connect + body) may not take longer than this. */
export const UPSTREAM_TIMEOUT_MS = 5_000;
/** Spacing between batch upstream calls from one instance (policy: ≤1 req/s). */
export const MIN_UPSTREAM_INTERVAL_MS = 1_100;
/** Wall-clock budget for a whole reclassify/boundaries batch; return partial results after. */
export const BATCH_BUDGET_MS = 15_000;
export const MAX_RECLASSIFY_PLACES = 10;
export const MAX_BOUNDARY_CITIES = 6;

const FALLBACK_PLACE = 'Current location';

function isCoordLikeName(name: string): boolean {
  return /^-?\d{1,3}(?:\.\d+)?\s*,\s*-?\d{1,3}(?:\.\d+)?$/.test(String(name || '').trim());
}

function pickCity(addr: Record<string, unknown>, lang: string): string {
  let cityName =
    (addr.city as string) ||
    (addr.town as string) ||
    (addr.municipality as string) ||
    (addr.county as string) ||
    (addr.state_district as string) ||
    (addr.state as string) ||
    (addr.province as string) ||
    (addr.city_district as string) ||
    (addr.district as string) ||
    (addr.village as string) ||
    '';
  const isDistrict = (v: unknown) => typeof v === 'string' && (/区$/.test(v) || /\bDistrict$/i.test(v));
  if (isDistrict(cityName)) {
    const municipal = [addr.municipality, addr.city, addr.county, addr.state, addr.province]
      .find((v: unknown) => typeof v === 'string' && v.trim() && !isDistrict(v));
    if (municipal) {
      cityName = municipal as string;
    } else {
      const iso = String(addr['ISO3166-2-lvl4'] || '').toUpperCase();
      const isZh = lang.startsWith('zh');
      const MUNICIPALITY_BY_ISO: Record<string, { zh: string; en: string }> = {
        'CN-BJ': { zh: '北京市', en: 'Beijing' },
        'CN-SH': { zh: '上海市', en: 'Shanghai' },
        'CN-TJ': { zh: '天津市', en: 'Tianjin' },
        'CN-CQ': { zh: '重庆市', en: 'Chongqing' },
      };
      const mapped = MUNICIPALITY_BY_ISO[iso];
      if (mapped) cityName = isZh ? mapped.zh : mapped.en;
    }
  }
  return cityName;
}

/** Prefer a named POI / road / locality — never raw lat,lng. */
function formatPlaceLabel(
  item: { name?: string; display_name?: string; address?: Record<string, unknown> },
  lang: string,
): { name: string; city: string } {
  const addr = item.address || {};
  const city = pickCity(addr, lang);
  const poi =
    (typeof item.name === 'string' && item.name.trim()) ||
    (addr.amenity as string) ||
    (addr.shop as string) ||
    (addr.tourism as string) ||
    (addr.leisure as string) ||
    (addr.building as string) ||
    (addr.office as string) ||
    (addr.railway as string) ||
    (addr.aeroway as string) ||
    '';
  const road = [addr.house_number, addr.road || addr.pedestrian || addr.footway || addr.path]
    .filter((v) => typeof v === 'string' && String(v).trim())
    .join(' ')
    .trim();
  const locality =
    (addr.neighbourhood as string) ||
    (addr.suburb as string) ||
    (addr.quarter as string) ||
    (addr.residential as string) ||
    (addr.hamlet as string) ||
    '';

  let primary = (poi || road || locality || '').trim();
  if (!primary && item.display_name) {
    primary = String(item.display_name).split(',').slice(0, 2).join(', ').trim();
  }
  if (!primary || isCoordLikeName(primary)) {
    primary = city || FALLBACK_PLACE;
  }

  // "Starbucks, Seattle" — skip when primary already embeds the city.
  const withCity =
    city && primary !== city && !primary.includes(city)
      ? `${primary}, ${city}`
      : primary;

  return {
    name: isCoordLikeName(withCity) ? FALLBACK_PLACE : withCity,
    city: city || '',
  };
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(a)));
}

// Map Nominatim class/type + name keywords to our categories
function detectCategory(item: { class?: string; type?: string; display_name?: string; address?: any; extratags?: any; namedetails?: any }): string {
  const cls = (item.class || '').toLowerCase();
  const typ = (item.type || '').toLowerCase();
  const name = (item.display_name || '').toLowerCase();
  const addr = item.address || {};
  const extra = item.extratags || {};
  const cuisine = (extra.cuisine || '').toLowerCase();
  const addrValues = Object.values(addr).map((v: any) => String(v).toLowerCase()).join(' ');
  const all = `${cls} ${typ} ${name} ${addrValues} ${cuisine}`;

  // Restaurant / food keywords (multi-language)
  const restaurantKeywords = ['restaurant', 'fast_food', 'food_court', 'bbq', 'barbeque', 'barbecue', 'dining', 'diner', 'bistro', 'grill', 'pizzeria', 'sushi', 'ramen', 'noodle', 'burger', 'taco', 'kebab', 'steakhouse', 'wing', 'fried chicken', 'seafood', 'buffet', 'brunch', 'dim sum', 'hot pot', 'pho', 'curry',
    '餐', '饭', '面馆', '火锅', '烤', '食堂', '菜馆', '小吃', '饺子', '包子', '串串', '麻辣', '烧烤', '食', '酒楼', '酒家', '饭店', '餐馆', '餐厅', '美食'];
  if (cls === 'amenity' && ['restaurant', 'fast_food', 'food_court', 'bbq'].includes(typ)) return 'restaurant';
  if (restaurantKeywords.some(k => all.includes(k))) return 'restaurant';
  
  // Coffee / cafe / bar / tea keywords
  const coffeeKeywords = ['cafe', 'café', 'coffee', 'bar', 'pub', 'tea', 'boba', 'milk tea', 'juice',
    '咖啡', '茶', '奶茶', '酒吧', '甜品', '蛋糕', '面包', 'bakery', 'dessert', 'ice cream', 'ice_cream', 'biergarten'];
  if (cls === 'amenity' && ['cafe', 'bar', 'pub', 'ice_cream', 'biergarten'].includes(typ)) return 'coffee';
  if (coffeeKeywords.some(k => all.includes(k))) return 'coffee';
  
  // Grocery / shop
  const groceryKeywords = ['shop', 'store', 'market', 'supermarket', 'mall', 'grocery', 'convenience',
    '超市', '商店', '便利店', '商场', '市场', '百货'];
  if (cls === 'shop') return 'grocery';
  if (groceryKeywords.some(k => all.includes(k))) return 'grocery';
  
  // Park / outdoors
  const parkKeywords = ['park', 'garden', 'playground', 'nature', 'forest', 'beach', 'lake', 'mountain', 'trail', 'hiking',
    '公园', '花园', '广场', '湖', '山', '森林', '海滩', '步道'];
  if (cls === 'leisure' && ['park', 'garden', 'playground', 'nature_reserve', 'sports_centre'].includes(typ)) return 'park';
  if (cls === 'natural') return 'park';
  if (parkKeywords.some(k => all.includes(k))) return 'park';
  
  // Museum / culture
  const museumKeywords = ['museum', 'gallery', 'theater', 'theatre', 'cinema', 'library', 'arts', 'exhibition', 'concert', 'opera',
    '博物', '美术', '图书', '剧院', '影院', '展览', '文化'];
  if (cls === 'tourism' && ['museum', 'gallery', 'artwork', 'attraction', 'viewpoint'].includes(typ)) return 'museum';
  if (cls === 'amenity' && ['theatre', 'cinema', 'library', 'arts_centre'].includes(typ)) return 'museum';
  if (museumKeywords.some(k => all.includes(k))) return 'museum';

  return 'other';
}

export type UpstreamResult =
  | { ok: true; json: unknown }
  | { ok: false; status: number | 'timeout' | 'network' | 'bad_json' };

export interface AdminLike {
  from(table: string): {
    update(values: Record<string, unknown>): {
      eq(col: string, v: string): { eq(col: string, v: string): { eq(col: string, v: string): PromiseLike<unknown> } };
    };
  };
}

export interface GeoDeps {
  fetch: (input: string, init?: RequestInit) => Promise<Response>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  /** Must never receive query text, coordinates or tokens. */
  log: (message: string) => void;
  /** Per-instance spacing for batch upstream calls (see createUpstreamGate). */
  gate: () => Promise<void>;
  /** Service-role client, used only by reclassify to write the caller's own rows. */
  admin: () => AdminLike;
}

/**
 * Serialises callers so consecutive upstream calls start at least
 * `minIntervalMs` apart within one function instance.
 */
export function createUpstreamGate(
  minIntervalMs: number,
  now: () => number,
  sleep: (ms: number) => Promise<void>,
): () => Promise<void> {
  let lastStart = -Infinity;
  let chain: Promise<void> = Promise.resolve();
  return () => {
    chain = chain.then(async () => {
      const wait = lastStart + minIntervalMs - now();
      if (wait > 0) await sleep(wait);
      lastStart = now();
    });
    return chain;
  };
}

/**
 * GET a Nominatim path with the policy headers and a hard timeout. Never
 * throws and never retries: a non-OK reply is logged by status only.
 */
export async function fetchNominatim(
  pathAndQuery: string,
  kind: string,
  deps: Pick<GeoDeps, 'fetch' | 'log'>,
  timeoutMs = UPSTREAM_TIMEOUT_MS,
): Promise<UpstreamResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    let res: Response;
    try {
      res = await deps.fetch(`${NOMINATIM_BASE}${pathAndQuery}`, {
        headers: NOMINATIM_HEADERS,
        signal: ctrl.signal,
      });
    } catch {
      const status = ctrl.signal.aborted ? 'timeout' : 'network';
      deps.log(`geo upstream ${kind} failed: ${status}`);
      return { ok: false, status };
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      deps.log(`geo upstream ${kind} failed: HTTP ${res.status}`);
      return { ok: false, status: res.status };
    }
    try {
      return { ok: true, json: await res.json() };
    } catch {
      const status = ctrl.signal.aborted ? 'timeout' : 'bad_json';
      deps.log(`geo upstream ${kind} failed: ${status}`);
      return { ok: false, status };
    }
  } finally {
    clearTimeout(timer);
  }
}

const REVERSE_FALLBACK = { name: FALLBACK_PLACE, city: '', category: 'other' };

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { ...corsHeaders } });
}

function finiteCoords(v: { lat?: unknown; lng?: unknown } | null | undefined): v is { lat: number; lng: number } {
  return !!v && Number.isFinite(Number(v.lat)) && Number.isFinite(Number(v.lng));
}

/** Handles an already-authenticated request body. */
export async function handleGeo(rawBody: unknown, userId: string, deps: GeoDeps): Promise<Response> {
  if (!rawBody || typeof rawBody !== 'object') {
    return json({ error: 'Invalid request' }, 400);
  }
  const body = rawBody as Body;

  if (body.type === 'search') {
    const q = String(body.q ?? '').trim();
    if (q.length < 2) {
      return json({ results: [] });
    }

    const limit = Math.max(1, Math.min(Number(body.limit ?? 8), 15));
    const userLat = Number(body.lat);
    const userLng = Number(body.lng);
    const hasOrigin =
      Number.isFinite(userLat) &&
      Number.isFinite(userLng) &&
      !(userLat === 0 && userLng === 0);

    // ~12km viewbox when we know where the user is — maps-style nearby bias.
    // bounded=0 still allows distant hits when the query is uniquely far away;
    // we re-rank by distance afterward so closest recommendations surface first.
    let locationParams = '';
    if (hasOrigin) {
      const delta = 0.11;
      locationParams =
        `&viewbox=${userLng - delta},${userLat + delta},${userLng + delta},${userLat - delta}&bounded=0`;
    }

    // Pull extra candidates when biasing so distance sort has room to work.
    const fetchLimit = hasOrigin ? Math.min(Math.max(limit * 2, 12), 20) : limit;
    const upstream = await fetchNominatim(
      `/search?format=json&accept-language=en&limit=${fetchLimit}` +
        `&addressdetails=1&extratags=1${locationParams}&q=${encodeURIComponent(q)}`,
      'search',
      deps,
    );
    // Upstream refused / slow / down: an empty list lets the client fall back
    // to its other geocoders instead of surfacing a 500.
    if (!upstream.ok || !Array.isArray(upstream.json)) {
      return json({ results: [] });
    }
    const rows = upstream.json as Array<{
      display_name: string;
      lat: string;
      lon: string;
      name?: string;
      class?: string;
      type?: string;
      address?: Record<string, unknown>;
      extratags?: Record<string, unknown>;
    }>;

    let results = rows.map((r) => {
      const { name } = formatPlaceLabel(
        { name: r.name, display_name: r.display_name, address: r.address },
        'en',
      );
      const lat = Number(r.lat);
      const lng = Number(r.lon);
      const distance_m = hasOrigin ? Math.round(haversineMeters(userLat, userLng, lat, lng)) : undefined;
      return {
        name,
        lat,
        lng,
        category: detectCategory({
          class: r.class,
          type: r.type,
          display_name: r.display_name,
          address: r.address,
          extratags: r.extratags,
        }),
        ...(distance_m !== undefined ? { distance_m } : {}),
      };
    }).filter((r) => r.name && !isCoordLikeName(r.name));

    if (hasOrigin) {
      results = results.sort((a, b) => (a.distance_m ?? 0) - (b.distance_m ?? 0));
      // Soft nearby preference: keep everything within ~40km first; if that
      // leaves too few hits, fall back to the full distance-sorted list.
      const nearby = results.filter((r) => (r.distance_m ?? Infinity) <= 40_000);
      if (nearby.length >= Math.min(3, limit)) {
        results = nearby;
      }
      results = results.slice(0, limit);
    }

    return json({ results });
  }

  if (body.type === 'reverse') {
    const lat = Number(body.lat);
    const lng = Number(body.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return json(REVERSE_FALLBACK);
    }
    // Localize names when requested (e.g. zh → "北京市" instead of "Beijing").
    const rawLang = String(body.lang ?? 'en').toLowerCase();
    const lang = /^[a-z]{2}(-[a-z]{2})?$/.test(rawLang) ? rawLang : 'en';

    // zoom=18 prefers building/POI-level names over coarse admin areas.
    const upstream = await fetchNominatim(
      `/reverse?format=json&accept-language=${lang}&lat=${lat}&lon=${lng}&addressdetails=1&zoom=18`,
      'reverse',
      deps,
    );
    if (!upstream.ok || !upstream.json || typeof upstream.json !== 'object') {
      return json(REVERSE_FALLBACK);
    }
    const place = upstream.json as {
      display_name?: string;
      name?: string;
      class?: string;
      type?: string;
      address?: Record<string, unknown>;
      error?: string;
    };
    if (place.error) {
      return json(REVERSE_FALLBACK);
    }

    const labeled = formatPlaceLabel(place, lang);
    const category = detectCategory({
      class: place.class,
      type: place.type,
      display_name: place.display_name,
      address: place.address,
    });
    return json({ name: labeled.name, city: labeled.city, category });
  }

  if (body.type === 'reclassify') {
    const places = (Array.isArray(body.places) ? body.places : [])
      .filter((p) => p && typeof p.id === 'string' && finiteCoords(p))
      .slice(0, MAX_RECLASSIFY_PLACES);
    const results: Array<{ id: string; category: string }> = [];
    const started = deps.now();

    for (const place of places) {
      if (deps.now() - started > BATCH_BUDGET_MS) break;
      await deps.gate();
      const upstream = await fetchNominatim(
        `/reverse?format=json&lat=${Number(place.lat)}&lon=${Number(place.lng)}&addressdetails=1`,
        'reclassify',
        deps,
      );
      // Refused or down: stop instead of hammering; the client retries another day.
      if (!upstream.ok) break;
      const item = (upstream.json ?? {}) as { class?: string; type?: string; display_name?: string; address?: unknown };
      const category = detectCategory({ class: item.class, type: item.type, display_name: item.display_name, address: item.address });
      // `other` is already the caller's current value. Do not issue a
      // no-op UPDATE every time the map mounts.
      if (category !== 'other') results.push({ id: place.id, category });
    }

    if (results.length > 0) {
      // Update categories in DB
      const supabaseAdmin = deps.admin();
      for (const r of results) {
        await supabaseAdmin
          .from('moments')
          .update({ location_category: r.category })
          .eq('id', r.id)
          .eq('user_id', userId)
          // If another request/user edit already classified it, leave it alone.
          .eq('location_category', 'other');
      }
    }

    return json({ updated: results });
  }

  if (body.type === 'boundaries') {
    const citiesInput = (Array.isArray(body.cities) ? body.cities : [])
      .filter((c) => c && typeof c.name === 'string' && c.name.trim() && finiteCoords(c))
      .slice(0, MAX_BOUNDARY_CITIES);
    // deno-lint-ignore no-explicit-any
    const boundaries: Array<{ name: string; geojson: any }> = [];
    const started = deps.now();

    for (const city of citiesInput) {
      if (deps.now() - started > BATCH_BUDGET_MS) break;
      // Search with geo-hint (center coordinates) and polygon geometry, then choose best city-level match
      const q = encodeURIComponent(city.name.trim());
      const near = `&lat=${Number(city.lat)}&lon=${Number(city.lng)}`;
      await deps.gate();
      const upstream = await fetchNominatim(
        `/search?format=json&limit=6&polygon_geojson=1&addressdetails=1&featuretype=city${near}&q=${q}`,
        'boundaries',
        deps,
      );
      // Refused or down: stop instead of hammering.
      if (!upstream.ok) break;
      const best = pickBestBoundary(upstream.json);
      if (best?.geojson) {
        boundaries.push({ name: city.name, geojson: best.geojson });
      }
    }

    return json({ boundaries });
  }

  return json({ error: 'Invalid request' }, 400);
}

// deno-lint-ignore no-explicit-any
export function pickBestBoundary(items: unknown): any | null {
  // deno-lint-ignore no-explicit-any
  const valid = (Array.isArray(items) ? items : []).filter((it: any) =>
    it?.geojson && (it.geojson.type === 'Polygon' || it.geojson.type === 'MultiPolygon')
  );
  if (valid.length === 0) return null;

  // deno-lint-ignore no-explicit-any
  const score = (it: any) => {
    const cls = String(it.class || '').toLowerCase();
    const typ = String(it.type || '').toLowerCase();
    const placeRank = Number(it.place_rank || 0);
    const importance = Number(it.importance || 0);
    const bb = Array.isArray(it.boundingbox) ? it.boundingbox.map(Number) : [];
    const area = bb.length === 4 ? Math.abs((bb[1] - bb[0]) * (bb[3] - bb[2])) : 0;

    let rank = 0;
    if (cls === 'boundary' && typ === 'administrative') rank += 5;
    if (cls === 'place' && ['city', 'town', 'municipality'].includes(typ)) rank += 4;
    if (placeRank >= 12 && placeRank <= 18) rank += 3;
    if (it?.addresstype === 'city') rank += 2;

    return rank * 100 + importance * 10 + area;
  };

  return valid.sort((a, b) => score(b) - score(a))[0];
}
