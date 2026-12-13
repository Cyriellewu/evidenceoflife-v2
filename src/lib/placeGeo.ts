/**
 * Offline grouping and naming for the Life Map: continent > country > city >
 * places. No network: country comes from the saved city's `country` field, or
 * from a small bundled table of coarse bounding boxes (approximate near
 * borders; the continent is right far more often than the country).
 */

export type Continent = 'africa' | 'asia' | 'europe' | 'north-america' | 'south-america' | 'oceania' | 'other';

interface Country {
  code: string;
  en: string;
  zh: string;
  continent: Continent;
  /** [south, west, north, east] boxes; smallest containing box wins. */
  boxes: Array<[number, number, number, number]>;
  aliases?: string[];
}

const COUNTRIES: Country[] = [
  { code: 'US', en: 'United States', zh: '美国', continent: 'north-america', aliases: ['usa', 'us', 'united states of america'], boxes: [[24.5, -125, 49.4, -66.9], [51, -170, 71.5, -129.9], [18.8, -160.5, 22.4, -154.7]] },
  { code: 'CA', en: 'Canada', zh: '加拿大', continent: 'north-america', boxes: [[41.7, -141, 83.2, -52.6], [43.2, -80.6, 47.0, -71.0]] },
  { code: 'MX', en: 'Mexico', zh: '墨西哥', continent: 'north-america', boxes: [[14.5, -118.4, 32.7, -86.7]] },
  { code: 'BR', en: 'Brazil', zh: '巴西', continent: 'south-america', boxes: [[-33.8, -74, 5.3, -34.8]] },
  { code: 'AR', en: 'Argentina', zh: '阿根廷', continent: 'south-america', boxes: [[-55, -73.6, -21.8, -53.6]] },
  { code: 'CL', en: 'Chile', zh: '智利', continent: 'south-america', boxes: [[-55.9, -75.7, -17.5, -66.4]] },
  { code: 'PE', en: 'Peru', zh: '秘鲁', continent: 'south-america', boxes: [[-18.4, -81.4, -0.04, -68.7]] },
  { code: 'CO', en: 'Colombia', zh: '哥伦比亚', continent: 'south-america', boxes: [[-4.2, -79, 12.5, -66.9]] },
  { code: 'GB', en: 'United Kingdom', zh: '英国', continent: 'europe', aliases: ['uk', 'great britain', 'england', 'scotland', 'wales'], boxes: [[49.9, -8.2, 60.9, 1.8]] },
  { code: 'IE', en: 'Ireland', zh: '爱尔兰', continent: 'europe', boxes: [[51.4, -10.5, 55.4, -6]] },
  { code: 'FR', en: 'France', zh: '法国', continent: 'europe', boxes: [[42.3, -4.8, 51.1, 8.2]] },
  { code: 'ES', en: 'Spain', zh: '西班牙', continent: 'europe', boxes: [[36, -9.4, 43.8, 3.4]] },
  { code: 'PT', en: 'Portugal', zh: '葡萄牙', continent: 'europe', boxes: [[36.9, -9.6, 42.2, -6.2]] },
  { code: 'DE', en: 'Germany', zh: '德国', continent: 'europe', boxes: [[47.3, 5.9, 55.1, 15]] },
  { code: 'IT', en: 'Italy', zh: '意大利', continent: 'europe', boxes: [[36.6, 6.6, 47.1, 18.5]] },
  { code: 'NL', en: 'Netherlands', zh: '荷兰', continent: 'europe', boxes: [[50.7, 3.3, 53.6, 7.2]] },
  { code: 'CH', en: 'Switzerland', zh: '瑞士', continent: 'europe', boxes: [[45.8, 5.9, 47.8, 10.5]] },
  { code: 'AT', en: 'Austria', zh: '奥地利', continent: 'europe', boxes: [[46.4, 9.5, 49, 17.2]] },
  { code: 'SE', en: 'Sweden', zh: '瑞典', continent: 'europe', boxes: [[55.3, 11, 69.1, 24.2]] },
  { code: 'NO', en: 'Norway', zh: '挪威', continent: 'europe', boxes: [[58, 4.5, 71.2, 31]] },
  { code: 'DK', en: 'Denmark', zh: '丹麦', continent: 'europe', boxes: [[54.5, 8, 57.8, 12.7]] },
  { code: 'FI', en: 'Finland', zh: '芬兰', continent: 'europe', boxes: [[59.8, 20.5, 70.1, 31.6]] },
  { code: 'PL', en: 'Poland', zh: '波兰', continent: 'europe', boxes: [[49, 14.1, 54.9, 24.2]] },
  { code: 'GR', en: 'Greece', zh: '希腊', continent: 'europe', boxes: [[34.8, 19.4, 41.8, 28.3]] },
  { code: 'TR', en: 'Turkey', zh: '土耳其', continent: 'asia', aliases: ['türkiye'], boxes: [[36, 26, 42.1, 44.8]] },
  { code: 'RU', en: 'Russia', zh: '俄罗斯', continent: 'europe', boxes: [[41.2, 27, 77.7, 180]] },
  { code: 'CN', en: 'China', zh: '中国', continent: 'asia', aliases: ["people's republic of china", 'prc', 'mainland china'], boxes: [[18.2, 73.5, 53.6, 134.8]] },
  { code: 'HK', en: 'Hong Kong', zh: '香港', continent: 'asia', boxes: [[22.1, 113.8, 22.6, 114.5]] },
  { code: 'TW', en: 'Taiwan', zh: '台湾', continent: 'asia', boxes: [[21.8, 119.9, 25.4, 122.1]] },
  { code: 'JP', en: 'Japan', zh: '日本', continent: 'asia', boxes: [[24, 122.9, 45.6, 145.9]] },
  { code: 'KR', en: 'South Korea', zh: '韩国', continent: 'asia', aliases: ['korea', 'republic of korea'], boxes: [[33.1, 124.6, 38.6, 131.9]] },
  { code: 'IN', en: 'India', zh: '印度', continent: 'asia', boxes: [[6.7, 68.1, 35.5, 97.4]] },
  { code: 'TH', en: 'Thailand', zh: '泰国', continent: 'asia', boxes: [[5.6, 97.3, 20.5, 105.7]] },
  { code: 'VN', en: 'Vietnam', zh: '越南', continent: 'asia', boxes: [[8.4, 102.1, 23.4, 109.5]] },
  { code: 'SG', en: 'Singapore', zh: '新加坡', continent: 'asia', boxes: [[1.15, 103.6, 1.48, 104.1]] },
  { code: 'MY', en: 'Malaysia', zh: '马来西亚', continent: 'asia', boxes: [[0.8, 99.6, 7.4, 119.3]] },
  { code: 'ID', en: 'Indonesia', zh: '印度尼西亚', continent: 'asia', boxes: [[-11, 95, 6, 141]] },
  { code: 'PH', en: 'Philippines', zh: '菲律宾', continent: 'asia', boxes: [[4.6, 116.9, 21.2, 126.6]] },
  { code: 'AE', en: 'United Arab Emirates', zh: '阿联酋', continent: 'asia', aliases: ['uae'], boxes: [[22.6, 51.5, 26.1, 56.4]] },
  { code: 'IL', en: 'Israel', zh: '以色列', continent: 'asia', boxes: [[29.5, 34.2, 33.4, 35.9]] },
  { code: 'EG', en: 'Egypt', zh: '埃及', continent: 'africa', boxes: [[22, 25, 31.7, 36.9]] },
  { code: 'ZA', en: 'South Africa', zh: '南非', continent: 'africa', boxes: [[-34.9, 16.4, -22.1, 32.9]] },
  { code: 'KE', en: 'Kenya', zh: '肯尼亚', continent: 'africa', boxes: [[-4.7, 33.9, 5, 41.9]] },
  { code: 'MA', en: 'Morocco', zh: '摩洛哥', continent: 'africa', boxes: [[27.6, -13.2, 35.9, -1]] },
  { code: 'AU', en: 'Australia', zh: '澳大利亚', continent: 'oceania', boxes: [[-43.7, 113.1, -10.6, 153.7]] },
  { code: 'NZ', en: 'New Zealand', zh: '新西兰', continent: 'oceania', boxes: [[-47.4, 166.4, -34.3, 178.6]] },
];

const BY_CODE = new Map(COUNTRIES.map((c) => [c.code, c]));

/** Coarse boxes used only when no country matched: continent, not country. */
const CONTINENT_BOXES: Array<[Continent, number, number, number, number]> = [
  ['oceania', -50, 110, 0, 180],
  ['south-america', -56, -82, 13, -34],
  ['north-america', 7, -170, 84, -50],
  ['africa', -35, -18, 37, 52],
  ['europe', 35, -25, 72, 40],
  ['asia', -11, 26, 78, 180],
];

const area = (b: [number, number, number, number]) => (b[2] - b[0]) * (b[3] - b[1]);

/** Country code for a point, from the bundled boxes; null when none match. */
export function countryCodeFromLatLng(lat: number, lng: number): string | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  let best: { code: string; size: number } | null = null;
  for (const country of COUNTRIES) {
    for (const box of country.boxes) {
      if (lat >= box[0] && lat <= box[2] && lng >= box[1] && lng <= box[3]) {
        const size = area(box);
        if (!best || size < best.size) best = { code: country.code, size };
      }
    }
  }
  return best?.code ?? null;
}

/** Match a stored country string (code, English or Chinese name) to a code. */
export function countryCodeFromName(name?: string | null): string | null {
  const raw = (name ?? '').trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  for (const country of COUNTRIES) {
    if (country.code.toLowerCase() === lower || country.en.toLowerCase() === lower || country.zh === raw
      || country.aliases?.includes(lower)) return country.code;
  }
  return null;
}

export function continentForPoint(lat: number, lng: number): Continent {
  for (const [continent, s, w, n, e] of CONTINENT_BOXES) {
    if (lat >= s && lat <= n && lng >= w && lng <= e) return continent;
  }
  return 'other';
}

export function continentOfCountry(code: string | null, lat: number, lng: number): Continent {
  const country = code ? BY_CODE.get(code) : undefined;
  return country ? country.continent : continentForPoint(lat, lng);
}

const CONTINENT_LABELS: Record<Continent, { en: string; zh: string }> = {
  africa: { en: 'Africa', zh: '非洲' },
  asia: { en: 'Asia', zh: '亚洲' },
  europe: { en: 'Europe', zh: '欧洲' },
  'north-america': { en: 'North America', zh: '北美洲' },
  'south-america': { en: 'South America', zh: '南美洲' },
  oceania: { en: 'Oceania', zh: '大洋洲' },
  other: { en: 'Elsewhere', zh: '其他地区' },
};

export function continentLabel(continent: Continent, lang: string): string {
  return lang.startsWith('zh') ? CONTINENT_LABELS[continent].zh : CONTINENT_LABELS[continent].en;
}

export function countryLabel(code: string | null, lang: string): string {
  const country = code ? BY_CODE.get(code) : undefined;
  if (!country) return lang.startsWith('zh') ? '其他' : 'Other';
  return lang.startsWith('zh') ? country.zh : country.en;
}

export interface GeoItem {
  /** Caller's key (e.g. index into its own list). */
  key: number;
  lat: number;
  lng: number;
  /** Raw saved country text, if any. */
  country?: string | null;
  /** Weight shown in group counts (places in a city, or 1). */
  count: number;
  visits: number;
}

export interface CountryGroup { code: string | null; label: string; items: GeoItem[]; count: number }
export interface ContinentGroup { continent: Continent; label: string; countries: CountryGroup[]; count: number; itemCount: number }

/** continent > country > items. Biggest groups first; "Elsewhere" last. */
export function groupByContinentCountry(items: GeoItem[], lang: string): ContinentGroup[] {
  const continents = new Map<Continent, Map<string, GeoItem[]>>();
  for (const item of items) {
    const code = countryCodeFromName(item.country) ?? countryCodeFromLatLng(item.lat, item.lng);
    const continent = continentOfCountry(code, item.lat, item.lng);
    const countries = continents.get(continent) ?? new Map<string, GeoItem[]>();
    const list = countries.get(code ?? '') ?? [];
    list.push(item);
    countries.set(code ?? '', list);
    continents.set(continent, countries);
  }
  const sum = (list: GeoItem[]) => list.reduce((s, i) => s + i.count, 0);
  const groups: ContinentGroup[] = [...continents.entries()].map(([continent, countries]) => {
    const list: CountryGroup[] = [...countries.entries()].map(([code, its]) => ({
      code: code || null,
      label: countryLabel(code || null, lang),
      items: [...its].sort((a, b) => b.visits - a.visits),
      count: sum(its),
    })).sort((a, b) => (a.code === null ? 1 : 0) - (b.code === null ? 1 : 0) || b.count - a.count);
    return { continent, label: continentLabel(continent, lang), countries: list, count: sum(list.flatMap((c) => c.items)), itemCount: list.reduce((s, c) => s + c.items.length, 0) };
  });
  return groups.sort((a, b) => (a.continent === 'other' ? 1 : 0) - (b.continent === 'other' ? 1 : 0) || b.count - a.count);
}

export type PlaceSort = 'recent' | 'visits' | 'name';

export function sortPlaces<T extends { name: string; visits: number; lastVisit: string }>(places: T[], mode: PlaceSort): T[] {
  const list = [...places];
  if (mode === 'name') return list.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  if (mode === 'visits') return list.sort((a, b) => b.visits - a.visits || b.lastVisit.localeCompare(a.lastVisit));
  return list.sort((a, b) => b.lastVisit.localeCompare(a.lastVisit) || b.visits - a.visits);
}

/** "39.5°N 119.8°W". */
export function formatCoordinates(lat: number, lng: number): string {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(1)}°${ns} ${Math.abs(lng).toFixed(1)}°${ew}`;
}

const GENERIC_NAME = /^(unknown|未知|untitled place|current location|当前位置|area \d+)$/i;

/**
 * Name for a cluster nobody has named yet. Never "Area N".
 * 1. nearest properly named place to the cluster centre ("Near Blue Bottle")
 * 2. nearest known city name from saved data ("Near Reno")
 * 3. coordinates ("Near 39.5°N 119.8°W")
 */
export function fallbackClusterName(
  places: Array<{ name: string; lat: number; lng: number }>,
  center: { lat: number; lng: number },
  lang: string,
  knownCities: Array<{ name: string; lat: number; lng: number }> = [],
): string {
  const zh = lang.startsWith('zh');
  const near = (name: string) => (zh ? `${name}附近` : `Near ${name}`);
  const dist = (a: { lat: number; lng: number }) => (a.lat - center.lat) ** 2 + (a.lng - center.lng) ** 2;
  const nearest = <T extends { name: string; lat: number; lng: number }>(list: T[]) =>
    list.filter((p) => p.name?.trim() && !GENERIC_NAME.test(p.name.trim())).sort((a, b) => dist(a) - dist(b))[0];
  const place = nearest(places);
  if (place) return near(place.name.trim());
  const city = nearest(knownCities);
  if (city) return near(city.name.trim());
  return near(formatCoordinates(center.lat, center.lng));
}
