/**
 * Week / month / year routes for the Day route sheet. Pure helpers.
 *
 * Egress rule: ranges are built ONLY from moments already in memory (moments
 * with a location). Recorded GPS points are per-day, paginated and kept for 90
 * days, so a range never asks the server for them.
 */
import { parseISO } from 'date-fns';
import { parseSubtitleDetail } from '@/components/views/today/todayHelpers';
import { dayRouteLine, type LatLng } from '@/lib/doodleRoute';
import { distanceM } from '@/lib/routeRecorder';
import { cityFromPlaceNames } from '@/lib/placeGeo';
import type { Moment } from '@/types';

export interface RouteStop {
  id: string;
  t: number;
  lat: number;
  lng: number;
  text: string;
  /** The note under the title, when there is one. */
  detail: string;
  emoji: string;
  place: string;
  photos: string[];
}

/** A moment with a usable location, as a stop. null when it has none. */
export function stopFromMoment(m: Moment): RouteStop | null {
  if (!m.location) return null;
  const lat = m.location.lat;
  const lng = m.location.lng;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const iso = m.timer_started_at || m.createdAt;
  const { subtitle, detail } = parseSubtitleDetail(m.text);
  return {
    id: m.id,
    t: iso ? parseISO(iso).getTime() : 0,
    lat,
    lng,
    text: subtitle.trim() || m.emoji || '',
    detail: detail?.trim() ?? '',
    emoji: subtitle.trim() ? m.emoji ?? '' : '',
    place: m.location.name,
    photos: (m.photos ?? []).filter((p): p is string => typeof p === 'string' && p.length > 0),
  };
}

/** The day's stops, earliest first. Days are the moment's own (local) `date`. */
export function stopsForDay(moments: Moment[], dayKey: string): RouteStop[] {
  const out: RouteStop[] = [];
  for (const m of moments) {
    if (!m.location || m.date?.slice(0, 10) !== dayKey) continue;
    const s = stopFromMoment(m);
    if (s) out.push(s);
  }
  return out.sort((a, b) => a.t - b.t);
}

/**
 * Stops within ~80 m share one pin instead of stacking on top of each other.
 * The label lists every stop number at that spot ("2·3", "1·4"), so a return
 * visit isn't hidden behind a range; long runs collapse to "2–6".
 */
export function groupStops(stops: { lat: number; lng: number }[]): { lat: number; lng: number; label: string; members: number[] }[] {
  const groups: { lat: number; lng: number; nums: number[] }[] = [];
  stops.forEach((s, i) => {
    const near = groups.find(g => distanceM(g, s) < 80);
    if (near) near.nums.push(i + 1);
    else groups.push({ lat: s.lat, lng: s.lng, nums: [i + 1] });
  });
  return groups.map(g => {
    const { nums } = g;
    const consecutive = nums.every((n, k) => k === 0 || n === nums[k - 1] + 1);
    const label = nums.length <= 3 ? nums.join('·') : consecutive ? `${nums[0]}–${nums[nums.length - 1]}` : `${nums.slice(0, 2).join('·')}+${nums.length - 2}`;
    return { lat: g.lat, lng: g.lng, label, members: nums.map(n => n - 1) };
  });
}

export type RangeKind = 'week' | 'month' | 'year';

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const keyOf = (d: Date) => ymd(d.getFullYear(), d.getMonth() + 1, d.getDate());
const dateOf = (key: string) => new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10)));

function splitKey(key: string): { y: number; m: number } {
  return { y: Number(key.slice(0, 4)), m: Number(key.slice(5, 7)) };
}

/** Monday of the week holding `key` (weeks run Monday to Sunday, like the Calendar). */
function weekStart(key: string): Date {
  const d = dateOf(key);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

/** Inclusive first and last day keys (yyyy-MM-dd) of the Monday-Sunday week / calendar month / year holding `anchorKey`. */
export function rangeBounds(kind: RangeKind, anchorKey: string): { start: string; end: string } {
  if (kind === 'week') {
    const start = weekStart(anchorKey);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    return { start: keyOf(start), end: keyOf(end) };
  }
  const { y, m } = splitKey(anchorKey);
  const m0 = kind === 'year' ? 1 : m;
  const m1 = kind === 'year' ? 12 : m;
  return { start: ymd(y, m0, 1), end: ymd(y, m1, new Date(y, m1, 0).getDate()) };
}

/** The first day of the previous (-1) or next (+1) period; feed it back in as the anchor. */
export function shiftRange(kind: RangeKind, anchorKey: string, dir: -1 | 1): string {
  if (kind === 'week') {
    const d = weekStart(anchorKey);
    d.setDate(d.getDate() + dir * 7);
    return keyOf(d);
  }
  const { y, m } = splitKey(anchorKey);
  const idx = y * 12 + (kind === 'year' ? 0 : m - 1) + dir * (kind === 'year' ? 12 : 1);
  return ymd(Math.floor(idx / 12), (idx % 12) + 1, 1);
}

/** "Apr 6 – 12", "April 2026", "2026" (zh: "4月6日–12日", "2026年4月", "2026年"). */
export function rangeLabel(kind: RangeKind, anchorKey: string, zh: boolean, monthName: (y: number, m: number) => string): string {
  const { y, m } = splitKey(anchorKey);
  if (kind === 'year') return zh ? `${y}年` : `${y}`;
  if (kind === 'week') {
    const { start, end } = rangeBounds('week', anchorKey);
    const s = dateOf(start);
    const e = dateOf(end);
    const sm = s.getMonth() + 1;
    const em = e.getMonth() + 1;
    if (zh) return sm === em ? `${sm}月${s.getDate()}日–${e.getDate()}日` : `${sm}月${s.getDate()}日–${em}月${e.getDate()}日`;
    const mon = (n: number) => ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][n - 1];
    return sm === em ? `${mon(sm)} ${s.getDate()} – ${e.getDate()}` : `${mon(sm)} ${s.getDate()} – ${mon(em)} ${e.getDate()}`;
  }
  return monthName(y, m);
}

export interface RouteDay { day: string; stops: RouteStop[] }

/** Located moments between two day keys (inclusive), grouped per day, days ascending, stops in time order. */
export function stopsByDay(moments: Moment[], startKey: string, endKey: string): RouteDay[] {
  const byDay = new Map<string, RouteStop[]>();
  for (const m of moments) {
    const day = m.date?.slice(0, 10);
    if (!m.location || !day || day < startKey || day > endKey) continue;
    const s = stopFromMoment(m);
    if (!s) continue;
    const list = byDay.get(day);
    if (list) list.push(s);
    else byDay.set(day, [s]);
  }
  return [...byDay.keys()].sort().map(day => ({ day, stops: byDay.get(day)!.sort((a, b) => a.t - b.t) }));
}

export interface RangePlace {
  lat: number;
  lng: number;
  /** The name used most often at this spot. */
  name: string;
  /** Distinct days it was visited. */
  days: number;
}

export interface RangeSummary {
  /** Distinct places (stops within ~80 m count as one). */
  places: number;
  /** Days with at least one located moment. */
  days: number;
  /** Most visited place; null unless it was visited on at least two days. */
  top: RangePlace | null;
  /** Farthest place from the most visited one (or from the first place), when it is at least 1 km away. */
  farthest: (RangePlace & { km: number }) | null;
  /** Distinct towns read from place names ("Cafe, Reno"); 0 when the names don't say. */
  cities: number;
  /** Places by visits, most first. */
  ranked: RangePlace[];
}

export function summarizeRange(days: RouteDay[]): RangeSummary {
  const all = days.flatMap(d => d.stops.map(s => ({ ...s, day: d.day })));
  const groups = groupStops(all);
  const ranked: RangePlace[] = groups.map(g => {
    const members = g.members.map(i => all[i]);
    const counts = new Map<string, number>();
    for (const s of members) counts.set(s.place, (counts.get(s.place) ?? 0) + 1);
    let name = members[0].place;
    let best = 0;
    counts.forEach((c, n) => { if (c > best) { best = c; name = n; } });
    return { lat: g.lat, lng: g.lng, name, days: new Set(members.map(s => s.day)).size };
  });
  // Stable: ties keep first-visited order.
  const order = ranked.map((p, i) => ({ p, i })).sort((a, b) => b.p.days - a.p.days || a.i - b.i).map(x => x.p);
  const top = order[0] && order[0].days >= 2 ? order[0] : null;
  const ref = top ?? ranked[0] ?? null;
  let farthest: RangeSummary['farthest'] = null;
  if (ref) {
    for (const p of ranked) {
      const km = distanceM(ref, p) / 1000;
      if (km >= 1 && (!farthest || km > farthest.km)) farthest = { ...p, km };
    }
  }
  const cities = new Set<string>();
  for (const s of all) {
    const c = cityFromPlaceNames([{ name: s.place }]);
    if (c) cities.add(c.toLowerCase());
  }
  return { places: ranked.length, days: days.length, top, farthest, cities: cities.size, ranked: order };
}

export interface RangeLine { day: string; pts: LatLng[]; opacity: number }
export interface RangeDot { lat: number; lng: number; days: number }
export interface RangeMapData { lines: RangeLine[]; dots: RangeDot[] }

/** Most pins ever drawn for a range, so a year of moments stays cheap. */
export const MAX_RANGE_DOTS = 150;

/**
 * What the map draws for a range: one hand-drawn line per day (so days never
 * join up into one false journey), earlier days fainter and later days
 * stronger, plus one dot per distinct place (largest first, capped).
 */
export function rangeMapData(days: RouteDay[], summary: RangeSummary = summarizeRange(days)): RangeMapData {
  const drawn = days
    .map(d => ({ day: d.day, pts: dayRouteLine(d.stops) }))
    .filter(d => d.pts.length > 1);
  const n = drawn.length;
  const lines = drawn.map((d, i) => ({ ...d, opacity: n === 1 ? 0.8 : Math.round((0.3 + 0.55 * (i / (n - 1))) * 100) / 100 }));
  const dots = summary.ranked.slice(0, MAX_RANGE_DOTS).map(p => ({ lat: p.lat, lng: p.lng, days: p.days }));
  return { lines, dots };
}
