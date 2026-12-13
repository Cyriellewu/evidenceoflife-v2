/**
 * Pure helpers for placing the city map. Leaflet must never be asked to fit
 * bounds while its container has no size, or while the bounds contain a point
 * that is not a real location (null / NaN coordinates become (0, 0), which
 * drags the view out into the Atlantic).
 */

/** Max zoom when fitting a city, so a small cluster never zooms to building level. */
export const CITY_FIT_MAX_ZOOM = 16;

export interface LatLng { lat: number; lng: number }

/** A real, mappable coordinate: finite, in range, and not the (0, 0) placeholder. */
export function isValidCoordinate(lat: unknown, lng: unknown): lat is number {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return false;
  // Missing coordinates are stored as 0 or null; nobody logs "Null Island".
  if (Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6) return false;
  return true;
}

/** Keep only items with a real coordinate. */
export function filterValidCoordinates<T extends LatLng>(items: readonly T[]): T[] {
  return items.filter((item) => isValidCoordinate(item.lat, item.lng));
}

export type FitPlan =
  /** The container has no size yet: try again once it does. */
  | { kind: 'wait' }
  /** Nothing to show. */
  | { kind: 'none' }
  | { kind: 'center'; lat: number; lng: number; zoom: number }
  | { kind: 'bounds'; south: number; west: number; north: number; east: number };

/** Smallest container edge (px) worth fitting into. */
const MIN_EDGE = 8;

/**
 * Decide how to frame the given points. `fallbackCenter` is used when no point
 * is valid (for example an empty filter result). Invalid points are ignored.
 */
export function planCityFit(
  points: readonly LatLng[],
  size: { width: number; height: number },
  fallbackCenter?: LatLng | null,
  opts: { singleZoom?: number; emptyZoom?: number } = {},
): FitPlan {
  const { singleZoom = 15, emptyZoom = 13 } = opts;
  if (!(size.width >= MIN_EDGE) || !(size.height >= MIN_EDGE)) return { kind: 'wait' };
  const valid = filterValidCoordinates(points);
  if (valid.length === 0) {
    if (fallbackCenter && isValidCoordinate(fallbackCenter.lat, fallbackCenter.lng)) {
      return { kind: 'center', lat: fallbackCenter.lat, lng: fallbackCenter.lng, zoom: emptyZoom };
    }
    return { kind: 'none' };
  }
  const south = Math.min(...valid.map((p) => p.lat));
  const north = Math.max(...valid.map((p) => p.lat));
  const west = Math.min(...valid.map((p) => p.lng));
  const east = Math.max(...valid.map((p) => p.lng));
  if (south === north && west === east) return { kind: 'center', lat: south, lng: west, zoom: singleZoom };
  return { kind: 'bounds', south, west, north, east };
}

/** Great-circle distance in metres. */
export function haversineMeters(a: LatLng, b: LatLng): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
