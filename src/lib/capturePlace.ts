/**
 * Choosing the place for a quick capture.
 *
 * GPS fixes on a phone are often 20–60 m off and reverse geocoding returns an
 * address ("1200 Example Avenue") rather than the café you're in. When you're close
 * to a place you've already logged, reuse it: the name stays consistent and
 * the visit lands on the same pin. Otherwise fall back to the reverse result.
 */
import { isPlaceholderPlaceName } from '@/lib/geoPlaceName';
import { placeNameFromCoords } from '@/lib/placeGeo';

export type CapturePlaceCategory = 'restaurant' | 'coffee' | 'grocery' | 'park' | 'museum' | 'other';
export interface CapturePlace { name: string; lat: number; lng: number; category: CapturePlaceCategory }
export interface KnownPlace { name: string; lat: number; lng: number; category?: string; visits?: number }

/** Snap to a known place within this distance (metres). */
export const SNAP_METERS = 60;
/** Offer known places within this distance as alternatives. */
export const NEARBY_METERS = 200;

export function metersBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

const CATEGORIES = new Set(['restaurant', 'coffee', 'grocery', 'park', 'museum', 'other']);
const asCategory = (c?: string): CapturePlaceCategory => (c && CATEGORIES.has(c) ? c : 'other') as CapturePlaceCategory;

/**
 * The default place plus up to `limit` one-tap alternatives. Known places
 * close by rank first (nearest, then most visited); the reverse-geocoded
 * address is always offered unless it duplicates a known name.
 */
export function capturePlaceOptions(
  here: { lat: number; lng: number },
  known: KnownPlace[],
  reverse: CapturePlace | null,
  limit = 4,
): { chosen: CapturePlace | null; options: CapturePlace[] } {
  const nearby = known
    .filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng))
    .map(p => ({ p, d: metersBetween(here, p) }))
    .filter(x => x.d <= NEARBY_METERS)
    .sort((a, b) => a.d - b.d || (b.p.visits ?? 0) - (a.p.visits ?? 0));

  const seen = new Set<string>();
  const options: CapturePlace[] = [];
  const push = (place: CapturePlace) => {
    const key = place.name.trim().toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    options.push(place);
  };
  for (const { p } of nearby) push({ name: p.name, lat: p.lat, lng: p.lng, category: asCategory(p.category) });
  if (reverse) push(reverse);

  // Within snapping range, prefer the place you go to most, not the nearest
  // pin: a one-off place saved "here" (say, a restaurant typed in at home)
  // would otherwise take over every later capture at home.
  const snapTarget = nearby
    .filter(x => x.d <= SNAP_METERS)
    .sort((a, b) => (b.p.visits ?? 0) - (a.p.visits ?? 0) || a.d - b.d)[0];
  const snapKey = snapTarget?.p.name.trim().toLowerCase();
  const snapped = snapKey ? options.find(o => o.name.trim().toLowerCase() === snapKey) ?? null : null;
  const chosen = snapped ?? reverse ?? options[0] ?? null;
  // Keep the chosen place first so the chip row reads "current choice, then others".
  const ordered = chosen ? [chosen, ...options.filter(o => o !== chosen)] : options;
  return { chosen, options: ordered.slice(0, limit) };
}

/**
 * Name for a detected position: the reverse result's real name, else its city,
 * else the gazetteer fallback ("Near Svolvær") when `loadGazetteer()` has
 * resolved, else formatted coordinates. Never a placeholder, never empty.
 */
export function detectedPlaceName(
  here: { lat: number; lng: number },
  reverse?: { name?: string | null; city?: string | null } | null,
  lang = 'en',
): string {
  const real = (v?: string | null) => (v && !isPlaceholderPlaceName(v) ? v.trim() : '');
  return real(reverse?.name) || real(reverse?.city) || placeNameFromCoords(here.lat, here.lng, lang);
}

/**
 * Place to auto-attach to a new capture. A saved place within range wins;
 * otherwise the detected position, named from reverse geocoding (POI / street,
 * else neighbourhood / city) or, while that is unavailable, formatted
 * coordinates. Known places with placeholder names are ignored. Null only when
 * `here` is not a usable position.
 */
export function autoFillCapturePlace(
  here: { lat: number; lng: number },
  known: KnownPlace[],
  reverse: { name?: string | null; city?: string | null; lat: number; lng: number; category?: string } | null,
  lang = 'en',
): CapturePlace | null {
  if (!Number.isFinite(here.lat) || !Number.isFinite(here.lng)) return null;
  const rev: CapturePlace = {
    name: detectedPlaceName(here, reverse, lang),
    lat: reverse && Number.isFinite(reverse.lat) ? reverse.lat : here.lat,
    lng: reverse && Number.isFinite(reverse.lng) ? reverse.lng : here.lng,
    category: asCategory(reverse?.category),
  };
  // A saved "place" that is only the city ("New York", from an older lookup
  // that found nothing better) is not a venue: never snap a better name to it.
  const cityOnly = (reverse?.city ?? '').trim().toLowerCase();
  const real = known.filter(p =>
    !isPlaceholderPlaceName(p.name) && p.name.trim() && !(cityOnly && p.name.trim().toLowerCase() === cityOnly));
  return capturePlaceOptions(here, real, rev).chosen;
}
