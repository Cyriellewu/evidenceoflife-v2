/**
 * Display-time duplicate merging for saved places ("1200 Example Avenue" and
 * "120 Example Avenue, Springfield" are one building). Pure; nothing is written back.
 *
 * Two places are the same when either
 *  - they are within ~25 m of each other, whatever they are called, or
 *  - they are within ~60 m and their normalised names match, where a house
 *    number may differ by one typo (Levenshtein <= 1) if the street matches.
 */
import { haversineMeters, type LatLng } from '@/lib/mapFit';

export const SAME_SPOT_METERS = 25;
export const SAME_NAME_METERS = 60;

export interface DedupablePlace extends LatLng {
  name: string;
  visits: number;
  lastVisit: string;
}

const STREET_ABBREVIATIONS: Record<string, string> = {
  st: 'street', ave: 'avenue', av: 'avenue', blvd: 'boulevard', rd: 'road', dr: 'drive', ln: 'lane', pl: 'place', hwy: 'highway',
};
const CITY_TAIL = /\b(new york city|new york|nyc|ny|manhattan|brooklyn|queens|bronx)(\s+\d{5}(-\d{4})?)?$/;

/** "333 Broadway, New York, NY 10013" -> "333 broadway". */
export function normalizePlaceName(name: string): string {
  // "2150, Amsterdam Avenue": a house number saved as its own segment stays with its street.
  let head = (name ?? '').replace(/^\s*(\d+[a-z]?)\s*,\s*/i, '$1 ').split(',')[0].toLowerCase();
  head = head.replace(/[.'’"]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  head = head.replace(CITY_TAIL, '').trim();
  return head.split(' ').map((w) => STREET_ABBREVIATIONS[w] ?? w).join(' ');
}

/** Split "333 broadway" into its house number and street. */
export function parseAddress(normalized: string): { number: string; street: string } | null {
  const match = /^(\d+[a-z]?)\s+(\D.*)$/.exec(normalized);
  return match ? { number: match[1], street: match[2].trim() } : null;
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

/** True when two normalised names point at the same thing. */
export function namesMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const pa = parseAddress(a);
  const pb = parseAddress(b);
  if (!pa || !pb || pa.street !== pb.street) return false;
  // One-digit slips only on real house numbers: "1 Broadway" and "2 Broadway" are different doors.
  return Math.min(pa.number.length, pb.number.length) >= 3 && levenshtein(pa.number, pb.number) <= 1;
}

export function arePlacesDuplicates(a: DedupablePlace, b: DedupablePlace): boolean {
  const distance = haversineMeters(a, b);
  if (distance <= SAME_SPOT_METERS) return true;
  return distance <= SAME_NAME_METERS && namesMatch(normalizePlaceName(a.name), normalizePlaceName(b.name));
}

/** A real name beats a weak one (only the city); then most visits; the more recent visit breaks a tie. */
const ranker = <T extends DedupablePlace>(weak: (p: T) => boolean) => (a: T, b: T) => {
  const wa = weak(a);
  const wb = weak(b);
  if (wa !== wb) return wb;
  return a.visits !== b.visits ? a.visits > b.visits : (a.lastVisit || '') > (b.lastVisit || '');
};

function mergeBasics<T extends DedupablePlace>(primary: T, others: T[]): T {
  const lastVisit = [primary, ...others].map((p) => p.lastVisit || '').sort().pop() ?? '';
  return { ...primary, visits: primary.visits + others.reduce((s, p) => s + p.visits, 0), lastVisit };
}

/**
 * Merge duplicates. The label (and everything else) comes from the most
 * visited, then most recent, place; visits are summed. `merge` may fold extra
 * fields (photos, visit details) in. Input order of the survivors is kept.
 */
export function dedupePlaces<T extends DedupablePlace>(
  places: readonly T[],
  merge: (primary: T, others: T[]) => T = mergeBasics,
  /** Names that must never label a merged place ("New York" from photo GPS). */
  weakName: (place: T) => boolean = () => false,
): T[] {
  const outranks = ranker(weakName);
  const order = places.map((_, i) => i).sort((a, b) => (outranks(places[a], places[b]) ? -1 : outranks(places[b], places[a]) ? 1 : a - b));
  const groups: { anchor: number; members: number[] }[] = [];
  for (const index of order) {
    // Compare with each group's anchor only (no chaining), so a row of shops cannot snowball.
    const home = groups.find((g) => arePlacesDuplicates(places[g.anchor], places[index]));
    if (home) home.members.push(index); else groups.push({ anchor: index, members: [] });
  }
  return groups
    .sort((a, b) => a.anchor - b.anchor)
    .map(({ anchor, members }) => (members.length === 0
      ? places[anchor]
      : merge(places[anchor], members.map((m) => places[m]))));
}
