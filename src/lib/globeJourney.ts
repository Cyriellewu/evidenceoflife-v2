/**
 * Pure helpers for the Life globe "journey": a paper plane that flies, in the
 * order the owner went, from each city to the next. Everything here derives
 * from visits already in memory; there is no I/O.
 */
import { format } from 'date-fns';
import { zhCN } from 'date-fns/locale/zh-CN';
import { haversineKm } from '@/lib/lifeGlobe';

export interface JourneyStop {
  cityName: string;
  lat: number;
  lng: number;
  /** Date of the first visit in this stretch (YYYY-MM-DD or ISO). */
  firstAt: string;
}

export interface JourneyVisit {
  cityName: string;
  lat: number;
  lng: number;
  /** YYYY-MM-DD or ISO. */
  date: string;
}

/** At most this many flights (so at most MAX_JOURNEY_LEGS + 1 stops). */
export const MAX_JOURNEY_LEGS = 12;

const sameCity = (a: { cityName: string }, b: { cityName: string }) =>
  a.cityName.trim().toLowerCase() === b.cityName.trim().toLowerCase();

const validDate = (s: string) => /^\d{4}-\d{2}/.test(s) && Number.isFinite(Date.parse(s.length === 7 ? `${s}-01` : s));

function collapse(stops: JourneyStop[]): JourneyStop[] {
  const out: JourneyStop[] = [];
  for (const s of stops) {
    const last = out[out.length - 1];
    if (last && sameCity(last, s)) continue;
    out.push(s);
  }
  return out;
}

/**
 * Chronological city sequence. Consecutive visits to the same city collapse
 * into one stop (keeping its earliest date). More than `maxLegs` flights are
 * thinned by even sampling that always keeps the first and last stop.
 */
export function buildJourney(visits: JourneyVisit[], maxLegs = MAX_JOURNEY_LEGS): JourneyStop[] {
  const sorted = visits
    .filter((v) => v.cityName.trim() && Number.isFinite(v.lat) && Number.isFinite(v.lng) && validDate(v.date))
    .map((v, i) => ({ v, i }))
    .sort((a, b) => (a.v.date < b.v.date ? -1 : a.v.date > b.v.date ? 1 : a.i - b.i))
    .map(({ v }) => ({ cityName: v.cityName, lat: v.lat, lng: v.lng, firstAt: v.date }));
  let stops = collapse(sorted);
  const maxStops = Math.max(2, maxLegs + 1);
  if (stops.length > maxStops) {
    const pick: JourneyStop[] = [];
    for (let i = 0; i < maxStops; i++) pick.push(stops[Math.round((i * (stops.length - 1)) / (maxStops - 1))]);
    stops = collapse(pick);
  }
  return stops;
}

/** Flatten city clusters (as MapView holds them) into dated visits, under the name the globe already shows for each city. */
export function journeyVisitsFromCities(cities: Array<{
  cityName: string; centerLat: number; centerLng: number;
  places: Array<{ visitDetails: Array<{ date: string }> }>;
}>): JourneyVisit[] {
  const out: JourneyVisit[] = [];
  for (const c of cities) {
    for (const p of c.places) for (const v of p.visitDetails) out.push({ cityName: c.cityName, lat: c.centerLat, lng: c.centerLng, date: v.date });
  }
  return out;
}

/** "Mar 2026 · Seattle" / "2026年3月 · 西雅图". Parses the year-month text directly so time zones can't shift the month. */
export function journeyLabel(firstAt: string, cityName: string, lang: string): string {
  const m = /^(\d{4})-(\d{2})/.exec(firstAt);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, 1) : new Date(firstAt);
  if (Number.isNaN(d.getTime())) return cityName;
  const zh = lang.startsWith('zh');
  const month = zh ? format(d, 'yyyy年M月', { locale: zhCN }) : format(d, 'MMM yyyy');
  return `${month} · ${cityName}`;
}

type LL = { lat: number; lng: number };
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** Initial compass bearing (degrees, 0 = north) from a to b. Works on unwrapped longitudes. */
export function bearingDeg(a: LL, b: LL): number {
  const dLng = rad(b.lng - a.lng);
  const y = Math.sin(dLng) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(dLng);
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Points along the great circle a to b, [lng, lat], `steps + 1` of them,
 * evenly spaced by angle. Longitudes are unwrapped (may leave -180..180) so
 * the line never jumps across the antimeridian.
 */
export function greatCirclePoints(a: LL, b: LL, steps = 48): Array<[number, number]> {
  const n = Math.max(1, Math.floor(steps));
  const toVec = (p: LL) => [Math.cos(rad(p.lat)) * Math.cos(rad(p.lng)), Math.cos(rad(p.lat)) * Math.sin(rad(p.lng)), Math.sin(rad(p.lat))];
  const va = toVec(a);
  const vb = toVec(b);
  const dot = Math.min(1, Math.max(-1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2]));
  const omega = Math.acos(dot);
  const out: Array<[number, number]> = [];
  let prevLng = a.lng;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    let lat: number;
    let lng: number;
    if (omega < 1e-9 || Math.abs(Math.PI - omega) < 1e-6) {
      lat = a.lat + (b.lat - a.lat) * t;
      lng = a.lng + (b.lng - a.lng) * t;
    } else {
      const s = Math.sin(omega);
      const ka = Math.sin((1 - t) * omega) / s;
      const kb = Math.sin(t * omega) / s;
      const x = ka * va[0] + kb * vb[0];
      const y = ka * va[1] + kb * vb[1];
      const z = ka * va[2] + kb * vb[2];
      lat = deg(Math.atan2(z, Math.hypot(x, y)));
      lng = deg(Math.atan2(y, x));
    }
    // Unwrap relative to the previous point.
    while (lng - prevLng > 180) lng -= 360;
    while (lng - prevLng < -180) lng += 360;
    prevLng = lng;
    out.push([lng, lat]);
  }
  return out;
}

/** A great-circle arc with a small hand-drawn wobble (zero at both ends). Deterministic per `seed`. */
export function handDrawnArc(a: LL, b: LL, seed = 0, steps = 48): Array<[number, number]> {
  const pts = greatCirclePoints(a, b, steps);
  const km = haversineKm(a.lat, a.lng, b.lat, b.lng);
  const amp = Math.min(1.1, (km / 111) * 0.01);
  return pts.map(([lng, lat], i) => {
    if (i === 0 || i === pts.length - 1 || amp === 0) return [lng, lat];
    const t = i / (pts.length - 1);
    const off = amp * Math.sin(Math.PI * t) * Math.sin(t * Math.PI * 5 + seed * 1.7);
    const next = pts[i + 1];
    const prev = pts[i - 1];
    const brg = rad(bearingDeg({ lat: prev[1], lng: prev[0] }, { lat: next[1], lng: next[0] }) + 90);
    return [lng + (Math.sin(brg) * off) / Math.max(Math.cos(rad(lat)), 0.2), lat + Math.cos(brg) * off];
  });
}

/** The first `t` (0..1) of a polyline, ending exactly at its interpolated point. */
export function partialPath(coords: Array<[number, number]>, t: number): Array<[number, number]> {
  if (coords.length < 2) return coords.slice();
  const f = Math.min(Math.max(t, 0), 1) * (coords.length - 1);
  const i = Math.min(Math.floor(f), coords.length - 2);
  const k = f - i;
  const [x0, y0] = coords[i];
  const [x1, y1] = coords[i + 1];
  return [...coords.slice(0, i + 1), [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k]];
}

/** Where the plane is at `t` along the polyline, and which way it points. */
export function pathPosition(coords: Array<[number, number]>, t: number): { lng: number; lat: number; bearing: number } {
  const part = partialPath(coords, t);
  const [lng, lat] = part[part.length - 1];
  const i = Math.min(Math.max(Math.floor(Math.min(Math.max(t, 0), 1) * (coords.length - 1)), 0), coords.length - 2);
  // Average heading over a few segments so the hand-drawn wobble doesn't make the nose twitch.
  const [x0, y0] = coords[Math.max(i - 2, 0)];
  const [x1, y1] = coords[Math.min(i + 3, coords.length - 1)];
  return { lng, lat, bearing: bearingDeg({ lat: y0, lng: x0 }, { lat: y1, lng: x1 }) };
}

export const JOURNEY_START_MS = 900;
export const JOURNEY_DWELL_MS = 350;
/** Flight time grows with distance but stays inside 1.0-1.5 s (plus a short dwell). */
export function legDurationMs(km: number): number {
  return 1000 + Math.min(Math.max(km, 0), 10000) / 10000 * 500;
}

export const easeInOutSine = (t: number) => -(Math.cos(Math.PI * Math.min(Math.max(t, 0), 1)) - 1) / 2;

export interface JourneyFrame {
  done: boolean;
  /** Leg being flown (-1 while still at the first city). */
  leg: number;
  /** Flight progress 0..1 (eased); 0 on the ground. */
  t: number;
  /** Stop whose label is showing, or null. */
  labelStop: number | null;
  /** Stop the plane sits at while on the ground. */
  atStop: number | null;
}

/** Timeline: start dwell, then fly leg 0, dwell, fly leg 1, dwell ... Labels linger 35% into the next flight. */
export function journeyFrame(durations: number[], elapsed: number): JourneyFrame {
  if (elapsed < JOURNEY_START_MS) return { done: false, leg: -1, t: 0, labelStop: 0, atStop: 0 };
  let at = JOURNEY_START_MS;
  for (let i = 0; i < durations.length; i++) {
    const d = durations[i];
    if (elapsed < at + d) {
      const raw = (elapsed - at) / d;
      return { done: false, leg: i, t: easeInOutSine(raw), labelStop: raw < 0.35 ? i : null, atStop: null };
    }
    at += d;
    if (elapsed < at + JOURNEY_DWELL_MS) return { done: false, leg: i, t: 1, labelStop: i + 1, atStop: i + 1 };
    at += JOURNEY_DWELL_MS;
  }
  return { done: true, leg: durations.length - 1, t: 1, labelStop: null, atStop: durations.length };
}

export function journeyTotalMs(durations: number[]): number {
  return JOURNEY_START_MS + durations.reduce((s, d) => s + d + JOURNEY_DWELL_MS, 0);
}

/** Local calendar day, YYYY-MM-DD (for the once-a-day auto-play). */
export function localDayKey(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export const JOURNEY_DAY_KEY = 'eol:globe-journey-day';

/** True when auto-play already happened today. Storage failures count as "not yet". */
export function journeyPlayedToday(now = new Date()): boolean {
  try { return localStorage.getItem(JOURNEY_DAY_KEY) === localDayKey(now); } catch { return false; }
}
export function markJourneyPlayed(now = new Date()): void {
  try { localStorage.setItem(JOURNEY_DAY_KEY, localDayKey(now)); } catch { /* storage unavailable */ }
}
