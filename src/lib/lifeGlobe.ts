/** Pure helpers for the Life Map globe (framing and zoom-dependent clustering). */

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export interface GlobeCity {
  centerLat: number;
  centerLng: number;
  totalVisits: number;
  places: { length: number };
}

export interface GlobeGroup<T extends GlobeCity> {
  members: T[];
  centerLat: number;
  centerLng: number;
  totalVisits: number;
  totalPlaces: number;
}

/**
 * Merge nearby cities into one mark. `zoom` is on the Leaflet scale (256px
 * tiles); MapLibre's zoom is one lower, so callers pass `zoom + 1`.
 */
export function clusterCitiesForZoom<T extends GlobeCity>(cities: T[], zoom: number): GlobeGroup<T>[] {
  const radiusKm = zoom <= 3 ? 320 : zoom <= 4 ? 180 : zoom <= 5 ? 110 : zoom <= 6 ? 70 : 40;
  const assigned = new Set<number>();
  const groups: GlobeGroup<T>[] = [];
  for (let i = 0; i < cities.length; i++) {
    if (assigned.has(i)) continue;
    const members: T[] = [cities[i]];
    assigned.add(i);
    for (let j = i + 1; j < cities.length; j++) {
      if (assigned.has(j)) continue;
      if (members.some((m) => haversineKm(m.centerLat, m.centerLng, cities[j].centerLat, cities[j].centerLng) < radiusKm)) {
        members.push(cities[j]);
        assigned.add(j);
      }
    }
    const totalVisits = members.reduce((sum, city) => sum + city.totalVisits, 0);
    const totalPlaces = members.reduce((sum, city) => sum + city.places.length, 0);
    const weight = Math.max(totalVisits, 1);
    groups.push({
      members,
      centerLat: members.reduce((sum, city) => sum + city.centerLat * city.totalVisits, 0) / weight,
      centerLng: members.reduce((sum, city) => sum + city.centerLng * city.totalVisits, 0) / weight,
      totalVisits,
      totalPlaces,
    });
  }
  return groups.sort((a, b) => b.totalVisits - a.totalVisits);
}

/** Smallest arc of longitudes containing all points: [west, east] (east may exceed 180). */
function lngArc(lngs: number[]): [number, number] {
  const sorted = [...lngs].sort((a, b) => a - b);
  let gap = -1;
  let at = 0;
  for (let i = 0; i < sorted.length; i++) {
    const next = i === sorted.length - 1 ? sorted[0] + 360 : sorted[i + 1];
    if (next - sorted[i] > gap) { gap = next - sorted[i]; at = i; }
  }
  const west = sorted[(at + 1) % sorted.length];
  const east = west + (360 - gap);
  return [west, east];
}

export interface GlobeFraming { center: [number, number]; zoom: number; spanDeg: number }

/**
 * Camera for the first view: frame the places, but never zoom in so far that
 * the Earth stops reading as a sphere. Wide spreads (continents apart) stay
 * zoomed out; a single city still shows the planet's curve around it.
 */
/** Share of the frame's short side the whole sphere fills when zoomed out. */
export const GLOBE_SPHERE_FILL = 0.88;
/**
 * A desktop-sized frame (short side at least GLOBE_LARGE_FRAME px) gives the sphere
 * more of itself: 4% of 600px still clears the atmosphere rim, where 12% was a wide
 * empty band (owner: the desktop globe can use more of the frame). Phones keep 0.88.
 */
export const GLOBE_SPHERE_FILL_LARGE = 0.94;
export const GLOBE_LARGE_FRAME = 520;
/** How far below its whole-sphere fit the globe may rest before it eases back (float slack, not a visible shrink). */
export const GLOBE_FLOOR_SLACK = 0.02;

export function globeFraming(points: Array<{ lat: number; lng: number }>, viewport: { width: number; height: number }): GlobeFraming {
  const valid = points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
  if (valid.length === 0) return { center: [0, 20], zoom: 0.9, spanDeg: 360 };
  const lats = valid.map((p) => p.lat);
  const [west, east] = lngArc(valid.map((p) => p.lng));
  const south = Math.min(...lats);
  const north = Math.max(...lats);
  let centerLng = (west + east) / 2;
  if (centerLng > 180) centerLng -= 360;
  const centerLat = (south + north) / 2;
  const spanDeg = Math.max(north - south, (east - west) * Math.max(Math.cos((centerLat * Math.PI) / 180), 0.3));
  const minDim = Math.max(Math.min(viewport.width, viewport.height), 200);
  // Zoom at which the whole sphere just fits the frame (diameter = 512 * 2^z / pi).
  const fill = minDim >= GLOBE_LARGE_FRAME ? GLOBE_SPHERE_FILL_LARGE : GLOBE_SPHERE_FILL;
  const sphereFit = Math.log2((Math.PI * minDim * fill) / 512);
  // The globe floats without a card, so it is never cropped by its frame:
  // it shows the whole sphere, as big as the frame allows.
  const zoom = sphereFit;
  return { center: [centerLng, centerLat], zoom, spanDeg };
}
