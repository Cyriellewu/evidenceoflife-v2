/**
 * The person's own places (saved places, most visited first, then places of
 * recent moments), already loaded by the app shell. The place picker matches
 * these before asking any geocoder, and uses them to know which part of the
 * world to search when there is no GPS fix. In memory only: nothing is
 * fetched or written here.
 */
import type { GeoCoords } from '@/lib/geoCoords';
import { haversineMeters } from '@/lib/geoPlaceName';
import { CJK_RE, compactText, fuzzyWordMatch, textWords } from '@/lib/placeFuzzy';

export type KnownPlace = {
  name: string;
  lat: number;
  lng: number;
  category: 'restaurant' | 'coffee' | 'grocery' | 'park' | 'museum' | 'other';
};

let known: KnownPlace[] = [];

/** Called by the app shell whenever saved places or moments change. */
export function setKnownPlaces(list: KnownPlace[]) {
  known = list;
}

export function getKnownPlaces(): KnownPlace[] {
  return known;
}

/** How many of the top (most visited / most recent) places describe "home turf". */
const ANCHOR_SAMPLE = 30;

/**
 * The middle of the person's usual places: per-axis median of the top ones,
 * so one trip abroad doesn't drag the anchor into the ocean.
 */
export function knownPlacesAnchor(list: KnownPlace[]): GeoCoords | null {
  const pts = list.slice(0, ANCHOR_SAMPLE).filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng));
  if (pts.length === 0) return null;
  const median = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  return { lat: median(pts.map(p => p.lat)), lng: median(pts.map(p => p.lng)) };
}

function knownScore(name: string, q: string): number {
  const nameC = compactText(name);
  const qC = compactText(q);
  if (!nameC || qC.length < 2) return 0;
  // Whole query, spaces ignored: "butlerlibrary", "BUTLER LIB".
  if (nameC.startsWith(qC)) return 4;
  if (nameC.includes(qC)) return 3;
  const typed = textWords(q);
  const words = textWords(name);
  if (typed.length === 0) return 0;
  // Every typed word is in the name, exactly or with a typo.
  const hits = typed.filter(t =>
    words.some(w => w.startsWith(t)) || (CJK_RE.test(t) && compactText(name).includes(t)) || fuzzyWordMatch(t, words));
  return hits.length === typed.length ? 2 : 0;
}

/** Saved places matching what was typed, best match first. */
export function matchKnownPlaces(list: KnownPlace[], q: string, limit = 4): KnownPlace[] {
  return list
    .map((p, i) => ({ p, i, s: knownScore(p.name, q) }))
    .filter(x => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, limit)
    .map(x => x.p);
}

/** Same place (name, spaces/case ignored, within ~150 m)? Used to hide a geocoder's copy of a saved place. */
export function isSamePlace(a: { name: string; lat: number; lng: number }, b: { name: string; lat: number; lng: number }): boolean {
  const first = (n: string) => compactText(n.split(',')[0]);
  return first(a.name) === first(b.name) && haversineMeters(a, b) < 150;
}
