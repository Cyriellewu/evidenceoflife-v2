import type { GeoCoords } from '@/lib/geoCoords';
import { gazetteerPlaceName, isGazetteerLoaded, loadGazetteer, parseCoordinateName } from '@/lib/placeGeo';

/** True when a label is just raw coordinates (never show these to users). */
export function isCoordLikeName(name: string): boolean {
  const t = name.trim();
  if (!t) return false;
  return /^-?\d{1,3}(?:\.\d+)?\s*,\s*-?\d{1,3}(?:\.\d+)?$/.test(t);
}

/**
 * Placeholder strings older builds saved as a place name when reverse
 * geocoding found nothing. They are not places: treat them as unnamed.
 */
export function isPlaceholderPlaceName(name?: string | null): boolean {
  const t = (name ?? '').trim();
  return /^(current location|unknown place|当前位置|未知地点)$/i.test(t);
}

/**
 * What to show for a stored place name. Placeholder names fall back to the
 * city when the record has one, else a muted "Unnamed place" the user can
 * rename. Display only: nothing is written back.
 */
export function displayPlaceName(
  name: string | null | undefined,
  lang: 'en' | 'zh' | string = 'en',
  city?: string | null,
): { text: string; unnamed: boolean } {
  const t = (name ?? '').trim();
  if (t && !isPlaceholderPlaceName(t)) {
    // Older saves stored "67.9°N 13.1°E" when reverse lookup found nothing:
    // show the bundled-gazetteer name instead (display only, nothing rewritten).
    const pt = parseCoordinateName(t);
    if (pt) {
      if (!isGazetteerLoaded()) void loadGazetteer();
      const named = gazetteerPlaceName(pt.lat, pt.lng, lang);
      if (named) return { text: named, unnamed: false };
    }
    return { text: t, unnamed: false };
  }
  const c = (city ?? '').trim();
  if (c && !isPlaceholderPlaceName(c)) return { text: c, unnamed: false };
  return { text: lang.startsWith('zh') ? '未命名地点' : 'Unnamed place', unnamed: true };
}

/** Replace empty / "Nearby" / lat,lng labels with `fallback` (default: empty, never a fake place). */
export function sanitizePlaceName(name: string, fallback = ''): string {
  const t = name.trim();
  if (!t || t === 'Nearby' || isCoordLikeName(t) || isPlaceholderPlaceName(t)) return fallback;
  return t;
}

const EARTH_M = 6_371_000;

/** Great-circle distance in meters. */
export function haversineMeters(a: GeoCoords, b: GeoCoords): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Split "Place, City" into title + secondary line for list rows. */
export function splitPlaceLabel(name: string): { title: string; subtitle: string } {
  const t = name.trim();
  if (!t) return { title: '', subtitle: '' };
  const idx = t.indexOf(',');
  if (idx <= 0 || idx >= t.length - 1) return { title: t, subtitle: '' };
  return {
    title: t.slice(0, idx).trim(),
    subtitle: t.slice(idx + 1).trim(),
  };
}

/** Short distance label for nearby search results (maps-style). */
export function formatDistanceLabel(meters: number, lang: 'en' | 'zh' = 'en'): string {
  if (!Number.isFinite(meters) || meters < 0) return '';
  if (meters < 1000) {
    const m = Math.max(1, Math.round(meters));
    return lang === 'zh' ? `${m}米` : `${m} m`;
  }
  const km = meters / 1000;
  const rounded = km < 10 ? km.toFixed(1).replace(/\.0$/, '') : String(Math.round(km));
  return lang === 'zh' ? `${rounded}公里` : `${rounded} km`;
}
