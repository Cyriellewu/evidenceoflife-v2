import { countryCodeFromLatLng, countryCodeFromName, countryLabel, gazetteerCityName, cityFromPlaceNames } from '@/lib/placeGeo';
import { isChineseName, isPlaceholderCityName, rollUpCity } from '@/lib/cityRollup';
import type { Moment } from '@/types';

/** One place you have been, in the shape the collector needs. Built from saved cities or, in the demo, from moments. */
export interface TravelSource {
  id: string;
  name: string;
  /** Raw saved country text (a code, English or Chinese name), if any. */
  country?: string | null;
  lat?: number;
  lng?: number;
  /** Dates (YYYY-MM-DD or ISO) you were there. May be empty. */
  visitDates: string[];
}

export interface CountryStamp {
  /** Stable key: the country code when known, else the lowercased saved text. */
  key: string;
  code: string | null;
  /** Saved country text, used when no code is known. */
  country: string;
  firstVisit: string | null;
  cityCount: number;
}

export interface CityStamp {
  /** The first source id that carried this city. */
  id: string;
  city: string;
  country: string | null;
  countryCode: string | null;
  lat: number | null;
  lng: number | null;
  firstVisit: string | null;
  /** Most recent day you were there (null when no dates are known). */
  lastVisit: string | null;
  visitCount: number;
}

export interface TravelStamps {
  countries: CountryStamp[];
  cities: CityStamp[];
}

const day = (d: string) => d.slice(0, 10);
const earlier = (a: string | null, b: string | null) => (a && b ? (a <= b ? a : b) : a ?? b);
const later = (a: string | null, b: string | null) => (a && b ? (a >= b ? a : b) : a ?? b);
const byFirstVisit = <T extends { firstVisit: string | null }>(a: T, b: T) =>
  a.firstVisit && b.firstVisit ? a.firstVisit.localeCompare(b.firstVisit) : a.firstVisit ? -1 : b.firstVisit ? 1 : 0;

/**
 * Collapse everywhere you have been into one stamp per country and one per city,
 * oldest first. The same city saved twice (case, spacing) is one stamp, and so is
 * a city saved by district or borough (海淀区 and 北京市 are one Beijing stamp,
 * Brooklyn and Manhattan one New York stamp); a city with no saved country keeps
 * its stamp but adds to no country.
 */
export function collectTravelStamps(sources: TravelSource[]): TravelStamps {
  const cities = new Map<string, CityStamp>();
  for (const s of sources) {
    const saved = s.name?.trim();
    // Never an "Unknown" stamp (owner, 2026-12-21): the sources name those rows first.
    if (!saved || isPlaceholderCityName(saved)) continue;
    const dates = s.visitDates.filter(Boolean).map(day).sort();
    let code = countryCodeFromName(s.country)
      ?? (s.lat != null && s.lng != null ? countryCodeFromLatLng(s.lat, s.lng) : null);
    const rawCountry = s.country?.trim() || null;
    // One stamp per city: a district or borough (海淀区, Brooklyn) counts as its city.
    const city = rollUpCity(saved, { country: code, lat: s.lat, lng: s.lng });
    const name = city ? (isChineseName(saved) ? city.zh : city.en) : saved;
    if (city) code = city.country;
    const key = city
      ? `@${city.en.toLowerCase()}|${city.country}`
      : `${name.toLowerCase()}|${code ?? rawCountry?.toLowerCase() ?? ''}`;
    const prev = cities.get(key) ?? (city ? undefined : cities.get(`${name.toLowerCase()}|`));
    if (prev) {
      prev.firstVisit = earlier(prev.firstVisit, dates[0] ?? null);
      prev.lastVisit = later(prev.lastVisit, dates[dates.length - 1] ?? null);
      prev.visitCount += dates.length;
      if (!prev.countryCode && code) prev.countryCode = code;
      if (!prev.country && rawCountry) prev.country = rawCountry;
      continue;
    }
    cities.set(key, {
      id: s.id, city: name, country: rawCountry, countryCode: code,
      lat: s.lat ?? null, lng: s.lng ?? null, firstVisit: dates[0] ?? null, lastVisit: dates[dates.length - 1] ?? null, visitCount: dates.length,
    });
  }
  const cityList = [...cities.values()].sort(byFirstVisit);

  const countries = new Map<string, CountryStamp>();
  for (const c of cityList) {
    const key = c.countryCode ?? c.country?.toLowerCase();
    if (!key) continue;
    const prev = countries.get(key);
    if (prev) {
      prev.firstVisit = earlier(prev.firstVisit, c.firstVisit);
      prev.cityCount += 1;
    } else {
      countries.set(key, { key, code: c.countryCode, country: c.country ?? '', firstVisit: c.firstVisit, cityCount: 1 });
    }
  }
  return { countries: [...countries.values()].sort(byFirstVisit), cities: cityList };
}

type SavedPlace = { name?: string | null; lat?: number | null; lng?: number | null; visits: Array<{ date: string }> };
type SavedCity = { id: string; name: string; country: string | null; lat: number; lng: number; places: SavedPlace[] };

/** A real point: a missing coordinate is saved as 0, 0. */
const pointOf = (p: { lat?: number | null; lng?: number | null }): { lat: number; lng: number } | null =>
  p.lat != null && p.lng != null && Number.isFinite(p.lat) && Number.isFinite(p.lng) && !(p.lat === 0 && p.lng === 0)
    ? { lat: p.lat, lng: p.lng } : null;

/**
 * The saved city rows, as sources. Dates come from the visits already loaded.
 *
 * A row saved as "Unknown" / "未知" (a failed reverse geocode) is named the way
 * the Map's city list names it, never stamped as "Unknown": it joins the saved
 * city within 30 km, else takes the town its place names end with, else the
 * bundled gazetteer's city (when loaded). A row nothing can name is left out.
 */
export function travelSourcesFromCities(cities: SavedCity[]): TravelSource[] {
  const named = cities.filter((c) => !isPlaceholderCityName(c.name) && pointOf(c));
  return cities.flatMap((c) => {
    const visitDates = c.places.flatMap((p) => p.visits.map((v) => v.date));
    if (!isPlaceholderCityName(c.name)) {
      return [{ id: c.id, name: c.name, country: c.country, lat: c.lat, lng: c.lng, visitDates }];
    }
    const at = pointOf(c) ?? c.places.map(pointOf).find(Boolean) ?? null;
    if (!at) return [];
    const home = named
      .map((n) => ({ n, d: km(n, at) }))
      .filter(({ d }) => d <= CLUSTER_KM)
      .sort((a, b) => a.d - b.d)[0]?.n;
    if (home) return [{ id: c.id, name: home.name, country: c.country ?? home.country, lat: at.lat, lng: at.lng, visitDates }];
    const places = c.places.filter((p): p is SavedPlace & { name: string } => !!p.name);
    const name = cityFromPlaceNames(places) || gazetteerCityName(at.lat, at.lng);
    return name && !isPlaceholderCityName(name) ? [{ id: c.id, name, country: c.country, lat: at.lat, lng: at.lng, visitDates }] : [];
  });
}

/**
 * Everywhere you have been, as the Map's Visited cities list counts it: the saved
 * city rows, plus the towns of moment locations that no saved row covers (an older
 * moment, or a visit sync that never wrote a row). Owner (2026-12-24): "I've been
 * to many cities, but each country shows only one." The album used to read the
 * saved rows alone, so those towns were on the Map but had no stamp. A moment
 * town within 30 km of a saved city or saved place is already that city (visits
 * are projections of moments), so it adds nothing and is not counted twice.
 */
export function travelSourcesFromCitiesAndMoments(cities: SavedCity[], moments: Moment[]): TravelSource[] {
  const saved = travelSourcesFromCities(cities);
  const covered = cities.flatMap((c) => [pointOf(c), ...c.places.map(pointOf)]).filter((p): p is { lat: number; lng: number } => !!p);
  const gaps = travelSourcesFromMoments(moments)
    .filter((s) => s.lat == null || s.lng == null || !covered.some((p) => km(p, { lat: s.lat!, lng: s.lng! }) <= CLUSTER_KM));
  return [...saved, ...gaps];
}

const CLUSTER_KM = 30;
const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
};

/**
 * Where there is no saved city list (the public demo, or before anything is saved),
 * group the moments' locations into towns: nearby points are one city, named from
 * the place names or the bundled gazetteer (which must be loaded by the caller).
 */
export function travelSourcesFromMoments(moments: Moment[]): TravelSource[] {
  const clusters: Array<{ lat: number; lng: number; n: number; places: Array<{ name: string }>; dates: string[] }> = [];
  for (const m of moments) {
    const loc = m.location;
    if (!loc || !Number.isFinite(loc.lat) || !Number.isFinite(loc.lng)) continue;
    let c = clusters.find((x) => km(x, loc) <= CLUSTER_KM);
    if (!c) { c = { lat: loc.lat, lng: loc.lng, n: 0, places: [], dates: [] }; clusters.push(c); }
    c.lat = (c.lat * c.n + loc.lat) / (c.n + 1);
    c.lng = (c.lng * c.n + loc.lng) / (c.n + 1);
    c.n += 1;
    c.places.push({ name: loc.name });
    c.dates.push(m.date);
  }
  return clusters.flatMap((c, i) => {
    const name = cityFromPlaceNames(c.places) || gazetteerCityName(c.lat, c.lng);
    return name ? [{ id: `moment-city-${i}`, name, lat: c.lat, lng: c.lng, visitDates: c.dates }] : [];
  });
}

/** What a country stamp reads: the UI language's name when we know the country, else the saved text. */
export function countryStampName(c: { code: string | null; country: string }, lang: string): string {
  return c.code ? countryLabel(c.code, lang) : c.country;
}

/** The country printed on a city's stamp, in the UI language when the country is known (never "Japan" on a Chinese page). */
export function cityStampCountry(c: { countryCode: string | null; country: string | null }, lang: string): string | undefined {
  return c.countryCode ? countryLabel(c.countryCode, lang) : c.country ?? undefined;
}

// ---- Stamp look: one family, muted inks, kept in one place -------------------

/** Paper and the small fixed set of inks every travel stamp is printed in. */
export const STAMP_PAPER = '#F3F0E8';
export const STAMP_INKS = ['#3F5A73', '#A5513F', '#5F7A4F', '#7B5470', '#9A7430', '#3E7573'] as const;

function hash(s: string, seed = 5381): number {
  let h = seed;
  for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) >>> 0;
  return h;
}

/** Same ink for the same name, every time. */
export function stampInkFor(name: string): string {
  return STAMP_INKS[hash(name.toLowerCase(), 7) % STAMP_INKS.length];
}

/** Same crooked angle for the same name: -6 .. 6 degrees, never flat. */
export function stampTiltFor(name: string): number {
  const steps = (hash(name.toLowerCase(), 31) % 9) - 4; // -4..4
  return (steps === 0 ? 1 : steps) * 1.5;
}

/** Stamps from newest to oldest, for the Map strip. */
export function latestStamps(stamps: TravelStamps, n: number): CityStamp[] {
  return [...stamps.cities].reverse().slice(0, n);
}

/** Accessible name of a stamp: the place and when you first went. */
export const stampLabel = (name: string, month?: string, year?: string, lang = 'en') =>
  month && year ? `${name}, ${lang === 'zh' ? `${year}年${month}` : `${month} ${year}`}` : name;

// ---- Album page ---------------------------------------------------------------

/** The city stamps under each country, countries in first-visit order; cities with no country go last. */
export function citiesByCountry(stamps: TravelStamps): Array<{ country: CountryStamp | null; cities: CityStamp[] }> {
  const out = stamps.countries.map((country) => ({
    country: country as CountryStamp | null,
    cities: stamps.cities.filter((c) => (c.countryCode ?? c.country?.toLowerCase()) === country.key),
  }));
  const loose = stamps.cities.filter((c) => !(c.countryCode ?? c.country));
  if (loose.length) out.push({ country: null, cities: loose });
  return out.filter((g) => g.cities.length > 0);
}
