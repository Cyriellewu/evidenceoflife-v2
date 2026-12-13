/**
 * Group a city's places under the campus or venue they belong to. Pure and
 * offline: a small built-in campus list, a generic "X University" rule, and
 * proximity clusters whose places share a distinctive word. Anything that
 * does not belong anywhere stays ungrouped.
 */
import { haversineMeters, isValidCoordinate, type LatLng } from '@/lib/mapFit';

export interface VenuePlace extends LatLng {
  name: string;
  visits: number;
  lastVisit: string;
}

export type VenueKind = 'campus' | 'cluster';

export interface VenueGroup<T extends VenuePlace> {
  key: string;
  label: string;
  kind: VenueKind;
  /** Most visited first, then most recent. */
  places: T[];
  visits: number;
  lastVisit: string;
}

export interface VenueGrouping<T extends VenuePlace> {
  groups: VenueGroup<T>[];
  ungrouped: T[];
}

interface Campus {
  label: string;
  /** Lowercase phrases that mark a place as part of the campus. */
  tokens: string[];
  center: LatLng;
  radiusM: number;
}

/** Obvious campuses. A place must also be near the centre, so "Columbia, MO" stays out. */
export const CAMPUSES: Campus[] = [
  {
    label: 'Columbia University',
    tokens: ['columbia university', 'columbia', 'morningside campus', 'butler library', 'lerner hall', 'low library', 'low memorial library',
      'earl hall', 'pupin', 'schermerhorn', 'avery hall', 'uris hall', 'havemeyer', 'kent hall', 'dodge hall', 'alma mater', 'sundial'],
    center: { lat: 40.8075, lng: -73.9626 }, radiusM: 1200,
  },
  { label: 'New York University', tokens: ['new york university', 'nyu', 'bobst library', 'kimmel center'], center: { lat: 40.7295, lng: -73.9965 }, radiusM: 1200 },
  { label: 'Harvard University', tokens: ['harvard', 'widener library', 'harvard yard'], center: { lat: 42.377, lng: -71.1167 }, radiusM: 1500 },
  { label: 'MIT', tokens: ['mit', 'massachusetts institute of technology', 'killian court', 'stata center'], center: { lat: 42.3601, lng: -71.0942 }, radiusM: 1200 },
  { label: 'Stanford University', tokens: ['stanford', 'hoover tower', 'memorial church', 'green library'], center: { lat: 37.4275, lng: -122.1697 }, radiusM: 3000 },
  { label: 'Yale University', tokens: ['yale', 'sterling memorial library', 'beinecke'], center: { lat: 41.3163, lng: -72.9223 }, radiusM: 1200 },
  { label: 'Princeton University', tokens: ['princeton university', 'nassau hall', 'firestone library'], center: { lat: 40.3431, lng: -74.6551 }, radiusM: 1500 },
  { label: 'UC Berkeley', tokens: ['uc berkeley', 'berkeley campus', 'sather tower', 'doe library'], center: { lat: 37.8719, lng: -122.2585 }, radiusM: 1500 },
  { label: 'Tsinghua University', tokens: ['tsinghua', '清华'], center: { lat: 40.0, lng: 116.3266 }, radiusM: 2000 },
  { label: 'Peking University', tokens: ['peking university', '北京大学', '北大'], center: { lat: 39.9928, lng: 116.306 }, radiusM: 2000 },
];

export const CLUSTER_RADIUS_M = 400;
export const CLUSTER_MIN_PLACES = 3;

const STOPWORDS = new Set([
  'the', 'and', 'for', 'new', 'york', 'city', 'street', 'avenue', 'road', 'cafe', 'coffee', 'shop', 'store', 'restaurant', 'park', 'bar', 'pizza',
  'kitchen', 'house', 'market', 'bakery', 'garden', 'gardens', 'center', 'centre', 'building', 'station', 'north', 'south', 'east', 'west',
  'united', 'states', 'usa', 'mart', 'grill', 'diner', 'deli', 'room', 'hall', 'library', 'museum', 'gallery', 'theater', 'theatre', 'place',
]);

const norm = (text: string) => (text ?? '').toLowerCase().replace(/[.'’"]/g, '').replace(/\s+/g, ' ').trim();

function hasPhrase(haystack: string, phrase: string): boolean {
  if (/[^\x20-\x7e]/.test(phrase)) return haystack.includes(phrase); // CJK has no word boundaries
  return new RegExp(`(^|[^\\p{L}\\p{N}])${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'u').test(haystack);
}

/** Generic "<Name> University / College / Campus" found in a name or its address part. */
const GENERIC_PARENT = /(?:^|,\s*)((?:[\p{L}.'-]+\s){0,2}[\p{L}.'-]+)\s+(university|college|campus)\b/iu;

function genericParent(name: string): string | null {
  const match = GENERIC_PARENT.exec(name ?? '');
  if (!match) return null;
  const head = match[1].trim();
  if (/^(the|a|an|my|our|near|at|in)$/i.test(head)) return null;
  const title = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
  return `${head.split(' ').map(title).join(' ')} ${title(match[2].toLowerCase())}`;
}

function campusFor(place: VenuePlace): Campus | null {
  const text = norm(place.name);
  for (const campus of CAMPUSES) {
    if (haversineMeters(place, campus.center) > campus.radiusM) continue;
    if (campus.tokens.some((token) => hasPhrase(text, token))) return campus;
  }
  return null;
}

function distinctiveTokens(name: string): string[] {
  const words = norm(name).split(/[\s,/&-]+/).map((w) => w.replace(/[^\p{L}]/gu, ''));
  return [...new Set(words.filter((w) => w.length >= 4 && !STOPWORDS.has(w)))];
}

const rank = <T extends VenuePlace>(places: T[]) =>
  [...places].sort((a, b) => b.visits - a.visits || (b.lastVisit || '').localeCompare(a.lastVisit || '') || a.name.localeCompare(b.name));

function makeGroup<T extends VenuePlace>(key: string, label: string, kind: VenueKind, places: T[]): VenueGroup<T> {
  return {
    key, label, kind, places: rank(places),
    visits: places.reduce((s, p) => s + p.visits, 0),
    lastVisit: places.map((p) => p.lastVisit || '').sort().pop() ?? '',
  };
}

export function groupPlacesByVenue<T extends VenuePlace>(input: readonly T[]): VenueGrouping<T> {
  // Places without a real coordinate cannot join a campus or cluster; they stay ungrouped.
  const places = input.filter((p) => isValidCoordinate(p.lat, p.lng));
  const taken = new Set<T>();
  const groups: VenueGroup<T>[] = [];

  // 1) Known campuses (a lone Butler Library still belongs to Columbia).
  const byCampus = new Map<string, T[]>();
  for (const place of places) {
    const campus = campusFor(place);
    if (!campus) continue;
    byCampus.set(campus.label, [...(byCampus.get(campus.label) ?? []), place]);
    taken.add(place);
  }
  byCampus.forEach((list, label) => groups.push(makeGroup(`campus:${label.toLowerCase()}`, label, 'campus', list)));

  // 2) Generic "X University" in the name or address, two or more places.
  const byParent = new Map<string, T[]>();
  for (const place of places) {
    if (taken.has(place)) continue;
    const parent = genericParent(place.name);
    if (parent) byParent.set(parent, [...(byParent.get(parent) ?? []), place]);
  }
  byParent.forEach((list, label) => {
    if (list.length < 2) return;
    list.forEach((p) => taken.add(p));
    groups.push(makeGroup(`campus:${label.toLowerCase()}`, label, 'campus', list));
  });

  // 3) Proximity clusters sharing a distinctive word (a name, a building, a street).
  for (;;) {
    const candidates = new Map<string, T[]>();
    for (const place of places) {
      if (taken.has(place)) continue;
      for (const token of distinctiveTokens(place.name)) candidates.set(token, [...(candidates.get(token) ?? []), place]);
    }
    let best: { token: string; members: T[] } | null = null;
    candidates.forEach((list, token) => {
      if (list.length < CLUSTER_MIN_PLACES) return;
      for (const anchor of list) {
        const members = list.filter((p) => haversineMeters(anchor, p) <= CLUSTER_RADIUS_M);
        if (members.length >= CLUSTER_MIN_PLACES
          && (!best || members.length > best.members.length || (members.length === best.members.length && token.length > best.token.length))) {
          best = { token, members };
        }
      }
    });
    if (!best) break;
    const { token, members } = best as { token: string; members: T[] };
    members.forEach((p) => taken.add(p));
    groups.push(makeGroup(`cluster:${token}`, token.charAt(0).toUpperCase() + token.slice(1), 'cluster', members));
  }

  groups.sort((a, b) => b.visits - a.visits || a.label.localeCompare(b.label));
  return { groups, ungrouped: rank(input.filter((p) => !taken.has(p))) };
}
