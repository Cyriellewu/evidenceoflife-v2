/**
 * A city's place list as the Map shows it (display only; nothing is written
 * back). Saved names are tidied, the same place saved under two spellings is
 * merged, and names that are only the city ("New York", from photo GPS) are
 * folded into the named place they sit on, or into one "Elsewhere" entry.
 *
 * Owner (2026-12-28): "1200 Amsterdam Avenue" and "1200 Amsterdam Avenue, New York" were two
 * rows, "New York" showed up as a place six times, and names like
 * "Lantern Tea House,  418" or "52,  Orchard Street" were shown as saved.
 */
import { rollUpCity } from '@/lib/cityRollup';
import { haversineMeters, type LatLng } from '@/lib/mapFit';
import { normalizePlaceName, type DedupablePlace } from '@/lib/placeDedupe';

/** Same normalised name this close = one place (photo GPS drifts a block or two). */
export const SAME_KEY_METERS = 300;
/** One name a word-prefix of the other ("Blue Bottle" / "Blue Bottle Coffee") this close = one place. */
export const PREFIX_METERS = 60;
/** A city-only name joins the nearest named place within this distance. */
export const CITY_ONLY_ATTACH_METERS = 50;

const BARE_NUMBER = /^\d+[a-z]?$/i;
const STATE_OR_ZIP = /^([A-Z]{2}(\s+\d{5}(-\d{4})?)?|\d{5}(-\d{4})?)$/;
const COUNTRY = /^(usa|us|u\.s\.a?\.?|united states( of america)?|china|中国|japan|日本|uk|united kingdom|canada|france|germany|hungary)$/i;

const lower = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/** A segment that only says which city (or borough / district of it) this is. */
function isCityLevelSegment(segment: string, cityName?: string, point?: LatLng): boolean {
  const s = lower(segment);
  if (!s) return true;
  if (cityName && s === lower(cityName)) return true;
  return rollUpCity(segment, point ? { lat: point.lat, lng: point.lng } : {}) !== null;
}

const isAddressTail = (segment: string) => STATE_OR_ZIP.test(segment.trim()) || COUNTRY.test(segment.trim());

/**
 * "1200 Amsterdam Avenue, New York" → "1200 Amsterdam Avenue" (on the New York page),
 * "52,  Orchard Street" → "52 Orchard Street",
 * "Lantern Tea House,  418" → "Lantern Tea House",
 * "Riverside Park,  Manhattan" → "Riverside Park".
 * A name that is only the city is returned as the city ("New York, NY" → "New York").
 */
export function tidyPlaceName(name: string, cityName?: string, point?: LatLng): string {
  const parts = (name ?? '')
    .replace(/\s+/g, ' ')
    .split(/\s*[,，]\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return (name ?? '').trim();
  // "52, Orchard Street": a house number saved as its own segment.
  if (parts.length > 1 && BARE_NUMBER.test(parts[0]) && !BARE_NUMBER.test(parts[1])) {
    parts.splice(0, 2, `${parts[0]} ${parts[1]}`);
  }
  // Later segments that are only a house number, the state, zip, country, or the city itself.
  const kept = [parts[0], ...parts.slice(1).filter((p) => !BARE_NUMBER.test(p) && !isAddressTail(p) && !isCityLevelSegment(p, cityName, point))];
  return kept.join(', ');
}

/** True when the (tidied) name says nothing more than the city: "New York", "Manhattan", "Reno, NV". */
export function isCityOnlyName(name: string, cityName?: string, point?: LatLng): boolean {
  const tidy = tidyPlaceName(name, cityName, point);
  return tidy.split(', ').every((p) => isCityLevelSegment(p, cityName, point) || isAddressTail(p));
}

/** Key used to decide that two tidied names are the same place. */
export function placeKey(tidyName: string): string {
  return normalizePlaceName(tidyName);
}

const isWordPrefix = (short: string, long: string) => short.length >= 3 && long.startsWith(`${short} `);

/** Same place under two names (both already tidied). */
export function sameCityPlace(a: DedupablePlace, b: DedupablePlace): boolean {
  // Different names a few metres apart (Butler Library / Lerner Hall) stay apart here;
  // the Map's earlier pass (placeDedupe) already folds anything within 25 m.
  const distance = haversineMeters(a, b);
  const ka = placeKey(a.name);
  const kb = placeKey(b.name);
  if (!ka || !kb) return false;
  if (ka === kb) return distance <= SAME_KEY_METERS;
  return distance <= PREFIX_METERS && (isWordPrefix(ka, kb) || isWordPrefix(kb, ka));
}

const outranks = (a: DedupablePlace, b: DedupablePlace) =>
  a.visits !== b.visits ? a.visits > b.visits : (a.lastVisit || '') > (b.lastVisit || '');

export interface CityPlaceList<T> {
  /** Named places, merged, in the input order of each group's best record. */
  places: T[];
  /** Visits saved under the city's name only and not on a named place; null when none. */
  elsewhere: T | null;
}

/**
 * Tidy, merge and split one city's places. `merge(primary, others)` folds
 * duplicates into the primary (most visited, then most recent) record, whose
 * tidied name is kept.
 */
export function buildCityPlaceList<T extends DedupablePlace>(
  input: readonly T[],
  cityName: string | undefined,
  merge: (primary: T, others: T[]) => T,
): CityPlaceList<T> {
  const tidied = input.map((p) => ({ ...p, name: tidyPlaceName(p.name, cityName, p) }));
  const cityOnly = tidied.filter((p) => isCityOnlyName(p.name, cityName, p));
  const named = tidied.filter((p) => !cityOnly.includes(p));

  // Anchor-only grouping (no chaining), best record first.
  const order = named.map((_, i) => i).sort((a, b) => (outranks(named[a], named[b]) ? -1 : outranks(named[b], named[a]) ? 1 : a - b));
  const groups: { anchor: number; members: T[] }[] = [];
  for (const index of order) {
    const home = groups.find((g) => sameCityPlace(named[g.anchor], named[index]));
    if (home) home.members.push(named[index]); else groups.push({ anchor: index, members: [] });
  }

  // City-only names join the nearest named place they sit on.
  const leftover: T[] = [];
  for (const p of cityOnly) {
    let best: (typeof groups)[number] | null = null;
    let bestDistance = Infinity;
    for (const g of groups) {
      const d = haversineMeters(named[g.anchor], p);
      if (d < bestDistance) { best = g; bestDistance = d; }
    }
    if (best && bestDistance <= CITY_ONLY_ATTACH_METERS) best.members.push(p); else leftover.push(p);
  }

  const places = groups
    .sort((a, b) => a.anchor - b.anchor)
    .map(({ anchor, members }) => (members.length === 0 ? named[anchor] : merge(named[anchor], members)));
  const sortedLeftover = [...leftover].sort((a, b) => (outranks(a, b) ? -1 : outranks(b, a) ? 1 : 0));
  const elsewhere = sortedLeftover.length === 0
    ? null
    : sortedLeftover.length === 1 ? sortedLeftover[0] : merge(sortedLeftover[0], sortedLeftover.slice(1));
  return { places, elsewhere };
}
