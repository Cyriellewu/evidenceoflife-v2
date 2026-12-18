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
  // Italy in pieces: one box would swallow Nice, Ljubljana and Sarajevo.
  { code: 'IT', en: 'Italy', zh: '意大利', continent: 'europe', boxes: [[44.1, 6.6, 47.1, 13.9], [43.5, 7.6, 44.1, 13.9], [42, 9.5, 43.5, 16], [40, 9.5, 42, 18.5], [36.6, 12.3, 40, 18.6], [38.8, 8, 41.3, 9.9]] },
  { code: 'NL', en: 'Netherlands', zh: '荷兰', continent: 'europe', boxes: [[51.3, 3.3, 53.6, 6.2], [52, 6.2, 53.6, 7.2], [50.7, 5.6, 51.3, 6]] },
  { code: 'CH', en: 'Switzerland', zh: '瑞士', continent: 'europe', boxes: [[45.8, 5.9, 47.8, 10.5]] },
  // Austria split so Munich and Bolzano stay out of its box.
  { code: 'AT', en: 'Austria', zh: '奥地利', continent: 'europe', boxes: [[46.4, 12.9, 49, 17.2], [46.85, 9.5, 47.8, 12.9]] },
  { code: 'SE', en: 'Sweden', zh: '瑞典', continent: 'europe', boxes: [[55.3, 11, 69.1, 24.2]] },
  { code: 'NO', en: 'Norway', zh: '挪威', continent: 'europe', boxes: [[57.9, 4.5, 64, 12.5], [64, 10, 68.4, 17.5], [68.4, 14, 71.2, 31.2]] },
  { code: 'DK', en: 'Denmark', zh: '丹麦', continent: 'europe', boxes: [[54.5, 8, 57.8, 11.3], [54.5, 11.3, 56.15, 12.7]] },
  // Finland split so Saint Petersburg stays out of its box.
  { code: 'FI', en: 'Finland', zh: '芬兰', continent: 'europe', boxes: [[59.8, 20.5, 70.1, 29], [61, 29, 70.1, 31.6]] },
  { code: 'PL', en: 'Poland', zh: '波兰', continent: 'europe', boxes: [[49, 14.1, 54.9, 23.5]] },
  { code: 'GR', en: 'Greece', zh: '希腊', continent: 'europe', boxes: [[34.8, 19.4, 41.8, 28.3]] },
  { code: 'HU', en: 'Hungary', zh: '匈牙利', continent: 'europe', boxes: [[46.1, 17, 48.6, 22.9], [45.7, 17, 46.1, 20.5], [46.6, 16.1, 47.8, 17]] },
  { code: 'CZ', en: 'Czechia', zh: '捷克', continent: 'europe', aliases: ['czech republic', 'czech'], boxes: [[48.55, 12.1, 50.95, 18.86]] },
  { code: 'SK', en: 'Slovakia', zh: '斯洛伐克', continent: 'europe', boxes: [[47.73, 16.83, 49.6, 22.57]] },
  { code: 'BE', en: 'Belgium', zh: '比利时', continent: 'europe', boxes: [[50.7, 2.5, 51.5, 5.95], [49.5, 4.1, 50.7, 6.4]] },
  { code: 'LU', en: 'Luxembourg', zh: '卢森堡', continent: 'europe', boxes: [[49.45, 5.73, 50.18, 6.53]] },
  { code: 'HR', en: 'Croatia', zh: '克罗地亚', continent: 'europe', boxes: [[45.1, 15.3, 46.55, 19.45], [44.3, 13.5, 45.5, 15.3], [43, 15, 44.3, 16.6], [42.4, 16.6, 43.6, 18.5]] },
  { code: 'SI', en: 'Slovenia', zh: '斯洛文尼亚', continent: 'europe', boxes: [[45.42, 13.85, 46.88, 15.7], [46.2, 15.7, 46.88, 16.6]] },
  { code: 'RS', en: 'Serbia', zh: '塞尔维亚', continent: 'europe', boxes: [[42.23, 18.82, 46.19, 21], [42.23, 21, 44.8, 23]] },
  { code: 'RO', en: 'Romania', zh: '罗马尼亚', continent: 'europe', boxes: [[43.62, 20.26, 48.27, 29.7]] },
  { code: 'MD', en: 'Moldova', zh: '摩尔多瓦', continent: 'europe', boxes: [[45.47, 27.8, 48.5, 30.15]] },
  { code: 'BG', en: 'Bulgaria', zh: '保加利亚', continent: 'europe', boxes: [[41.24, 22.36, 44.22, 28.6]] },
  { code: 'UA', en: 'Ukraine', zh: '乌克兰', continent: 'europe', boxes: [[44.39, 22.14, 52.38, 40.23]] },
  { code: 'BY', en: 'Belarus', zh: '白俄罗斯', continent: 'europe', boxes: [[51.26, 23.18, 56.17, 32.78]] },
  { code: 'EE', en: 'Estonia', zh: '爱沙尼亚', continent: 'europe', boxes: [[57.5, 21.8, 59.7, 28.2]] },
  { code: 'LV', en: 'Latvia', zh: '拉脱维亚', continent: 'europe', boxes: [[55.67, 20.97, 58.09, 28.24]] },
  { code: 'LT', en: 'Lithuania', zh: '立陶宛', continent: 'europe', boxes: [[53.9, 20.95, 56.45, 26.84]] },
  { code: 'IS', en: 'Iceland', zh: '冰岛', continent: 'europe', boxes: [[63.3, -24.5, 66.6, -13.5]] },
  { code: 'MT', en: 'Malta', zh: '马耳他', continent: 'europe', boxes: [[35.8, 14.18, 36.08, 14.58]] },
  { code: 'CY', en: 'Cyprus', zh: '塞浦路斯', continent: 'europe', boxes: [[34.56, 32.27, 35.7, 34.6]] },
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
  { code: 'MO', en: 'Macau', zh: '澳门', continent: 'asia', aliases: ['macao'], boxes: [[22.1, 113.5, 22.22, 113.6]] },
  { code: 'KH', en: 'Cambodia', zh: '柬埔寨', continent: 'asia', boxes: [[10.4, 102.3, 14.7, 106]] },
  { code: 'NP', en: 'Nepal', zh: '尼泊尔', continent: 'asia', boxes: [[26.35, 80.06, 30.45, 88.2]] },
  { code: 'LK', en: 'Sri Lanka', zh: '斯里兰卡', continent: 'asia', boxes: [[5.9, 79.5, 9.9, 81.9]] },
  { code: 'SA', en: 'Saudi Arabia', zh: '沙特阿拉伯', continent: 'asia', boxes: [[16.3, 34.5, 32.2, 55.7]] },
  { code: 'QA', en: 'Qatar', zh: '卡塔尔', continent: 'asia', boxes: [[24.5, 50.7, 26.2, 51.7]] },
  { code: 'KW', en: 'Kuwait', zh: '科威特', continent: 'asia', boxes: [[28.5, 46.55, 30.1, 48.45]] },
  { code: 'BH', en: 'Bahrain', zh: '巴林', continent: 'asia', boxes: [[25.8, 50.35, 26.35, 50.85]] },
  { code: 'JO', en: 'Jordan', zh: '约旦', continent: 'asia', boxes: [[29.2, 34.9, 33.4, 39.3]] },
  { code: 'NG', en: 'Nigeria', zh: '尼日利亚', continent: 'africa', boxes: [[4.2, 2.7, 13.9, 14.7]] },
  { code: 'GH', en: 'Ghana', zh: '加纳', continent: 'africa', boxes: [[4.7, -3.3, 11.2, 1.2]] },
  { code: 'TN', en: 'Tunisia', zh: '突尼斯', continent: 'africa', boxes: [[30.2, 7.5, 37.6, 11.6]] },
  { code: 'ET', en: 'Ethiopia', zh: '埃塞俄比亚', continent: 'africa', boxes: [[3.4, 33, 14.9, 42.5]] },
  { code: 'TZ', en: 'Tanzania', zh: '坦桑尼亚', continent: 'africa', boxes: [[-11.75, 29.3, -4, 40.45], [-4, 30.8, -0.98, 34], [-4, 34, -2.9, 38]] },
  { code: 'CR', en: 'Costa Rica', zh: '哥斯达黎加', continent: 'north-america', boxes: [[8, -86, 11.2, -82.5]] },
  { code: 'PA', en: 'Panama', zh: '巴拿马', continent: 'north-america', boxes: [[7.2, -83.05, 9.65, -77.15]] },
  { code: 'CU', en: 'Cuba', zh: '古巴', continent: 'north-america', boxes: [[19.8, -85, 23.3, -74.1]] },
  { code: 'DO', en: 'Dominican Republic', zh: '多米尼加', continent: 'north-america', boxes: [[17.5, -72, 19.95, -68.3]] },
  { code: 'PR', en: 'Puerto Rico', zh: '波多黎各', continent: 'north-america', boxes: [[17.9, -67.3, 18.55, -65.2]] },
  { code: 'EC', en: 'Ecuador', zh: '厄瓜多尔', continent: 'south-america', boxes: [[-5, -81.1, 1.5, -75.2]] },
  { code: 'BO', en: 'Bolivia', zh: '玻利维亚', continent: 'south-america', boxes: [[-22.9, -69.65, -9.67, -57.45]] },
  { code: 'PY', en: 'Paraguay', zh: '巴拉圭', continent: 'south-america', boxes: [[-27.35, -58, -22, -54.6]] },
  { code: 'UY', en: 'Uruguay', zh: '乌拉圭', continent: 'south-america', boxes: [[-35, -58.3, -30.1, -53.1]] },
  { code: 'VE', en: 'Venezuela', zh: '委内瑞拉', continent: 'south-america', boxes: [[0.6, -73.4, 12.2, -59.8]] },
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

/**
 * `code` is null for places with no recognisable country. `key` is unique per
 * group: the code, `name:<saved text>` for a saved country we have no entry
 * for (shown under its own name, not lumped into "Other"), or '' for unknown.
 * `known` is true for every group that names a real country.
 */
export interface CountryGroup { key: string; code: string | null; label: string; known: boolean; items: GeoItem[]; count: number }
export interface ContinentGroup { continent: Continent; label: string; countries: CountryGroup[]; count: number; itemCount: number }

/** continent > country > items. Biggest groups first; "Elsewhere" last. */
export function groupByContinentCountry(items: GeoItem[], lang: string): ContinentGroup[] {
  const continents = new Map<Continent, Map<string, GeoItem[]>>();
  for (const item of items) {
    const saved = (item.country ?? '').trim();
    const named = countryCodeFromName(saved);
    // A saved country name we have no entry for still names the country; trust it over the coarse boxes.
    const code = named ?? (saved ? null : countryCodeFromLatLng(item.lat, item.lng));
    const key = code ?? (saved ? `name:${saved}` : '');
    const continent = continentOfCountry(code, item.lat, item.lng);
    const countries = continents.get(continent) ?? new Map<string, GeoItem[]>();
    const list = countries.get(key) ?? [];
    list.push(item);
    countries.set(key, list);
    continents.set(continent, countries);
  }
  const sum = (list: GeoItem[]) => list.reduce((s, i) => s + i.count, 0);
  const groups: ContinentGroup[] = [...continents.entries()].map(([continent, countries]) => {
    const list: CountryGroup[] = [...countries.entries()].map(([key, its]) => {
      const savedName = key.startsWith('name:') ? key.slice(5) : null;
      const code = key && !savedName ? key : null;
      return {
        key,
        code,
        label: savedName ?? countryLabel(code, lang),
        known: key !== '',
        items: [...its].sort((a, b) => b.visits - a.visits),
        count: sum(its),
      };
    }).sort((a, b) => (a.known ? 0 : 1) - (b.known ? 0 : 1) || b.count - a.count);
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

const COORD_NAME = /^(\d{1,3}(?:\.\d+)?)°([NS]) (\d{1,3}(?:\.\d+)?)°([EW])$/;

/** Parse a `formatCoordinates` string back to a point (null when it is anything else). */
export function parseCoordinateName(name: string | null | undefined): { lat: number; lng: number } | null {
  const m = COORD_NAME.exec((name ?? '').trim());
  if (!m) return null;
  const lat = Number(m[1]) * (m[2] === 'S' ? -1 : 1);
  const lng = Number(m[3]) * (m[4] === 'W' ? -1 : 1);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

const GENERIC_NAME = /^(unknown|未知|untitled place|current location|当前位置|area \d+)$/i;

/**
 * Name for a cluster nobody has named yet. A city card only ever carries a
 * city name: never "Area N" and never "Near <some place>".
 * 1. nearest known city name from saved data ("Reno")
 * 2. the bundled world-city gazetteer (loaded lazily via `loadGazetteer`)
 * 3. the nearest gazetteer city up to 600 km, else the coordinates
 */
/** How far a saved city may be from a cluster's centre and still name it. */
export const FALLBACK_CITY_RADIUS_KM = 40;

/** Gazetteer cities this close to a point may name it; farther is "unnamed". */
export const GAZETTEER_RADIUS_KM = 50;
/** Within this distance the largest city wins, so suburbs roll up to the metro. */
export const GAZETTEER_ROLLUP_KM = 30;
/** Last resort for a cluster with no city in range: the nearest gazetteer city up to this far. */
export const GAZETTEER_NEAREST_KM = 600;

type GazetteerRow = readonly [string, number, number];
let gazetteer: ReadonlyArray<GazetteerRow> | null = null;
const gazetteerListeners = new Set<() => void>();

/** Subscribe to "the gazetteer finished loading" (for useSyncExternalStore). */
export function subscribeGazetteer(cb: () => void): () => void {
  gazetteerListeners.add(cb);
  return () => { gazetteerListeners.delete(cb); };
}
export function isGazetteerLoaded(): boolean { return gazetteer !== null; }

/** Load the bundled gazetteer (a separate chunk; only map code calls this). */
export async function loadGazetteer(): Promise<void> {
  if (gazetteer) return;
  try {
    gazetteer = (await import('./worldCities')).WORLD_CITIES;
    gazetteerListeners.forEach((cb) => cb());
  } catch {
    /* offline chunk fetch failed: names fall back to the placeholder */
  }
}

function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const r = Math.PI / 180;
  const h = Math.sin(((bLat - aLat) * r) / 2) ** 2
    + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(((bLng - aLng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Real city name for a point from the bundled gazetteer, '' when none within
 * range or it is not loaded yet. Rows are ordered by population, so the first
 * row within the roll-up radius is the biggest nearby city (Brooklyn -> New
 * York); otherwise the nearest city within the wider radius.
 */
export function gazetteerCityName(lat: number, lng: number, maxKm: number = GAZETTEER_RADIUS_KM): string {
  if (!gazetteer) return '';
  let nearest = '';
  let nearestKm = maxKm + 1;
  const latWindow = maxKm / 111 + 0.01; // degrees of latitude: cheap prefilter
  for (const [name, cLat, cLng] of gazetteer) {
    if (Math.abs(cLat - lat) > latWindow) continue;
    const d = distanceKm(lat, lng, cLat, cLng);
    if (d <= Math.min(GAZETTEER_ROLLUP_KM, maxKm)) return name;
    if (d < nearestKm) { nearest = name; nearestKm = d; }
  }
  return nearest;
}

/**
 * Saved place names usually end with their town ("999 Pho, Reno",
 * "Lake Tahoe Vacation Resort, South Lake Tahoe"). When most of a cluster's
 * places agree on that suffix it names the cluster better than the nearest
 * big gazetteer city, which labelled South Lake Tahoe as a second "Reno".
 */
export function cityFromPlaceNames(places: Array<{ name: string }>): string {
  const votes = new Map<string, { label: string; count: number }>();
  let suffixed = 0;
  for (const p of places) {
    const parts = (p.name ?? '').split(/[,，]/).map((x) => x.trim());
    if (parts.length < 2) continue;
    // Walk back past a trailing country ("…, Seattle, USA") or state/ZIP
    // ("…, Fremont, CA 94538"); the first segment is the place itself.
    let i = parts.length - 1;
    while (i > 1 && (countryCodeFromName(parts[i]) || /^[A-Z]{2}(\s+\d{5})?$/.test(parts[i]) || /\d/.test(parts[i]))) i -= 1;
    const label = parts[i];
    if (label.length < 2 || label.length > 40 || /\d/.test(label) || GENERIC_NAME.test(label) || countryCodeFromName(label)) continue;
    suffixed += 1;
    const key = label.toLowerCase();
    const entry = votes.get(key) ?? { label, count: 0 };
    entry.count += 1;
    votes.set(key, entry);
  }
  let best: { label: string; count: number } | undefined;
  votes.forEach((v) => { if (!best || v.count > best.count) best = v; });
  return best && best.count * 2 > suffixed ? best.label : '';
}

/**
 * Name for a point nothing else could name: the gazetteer city within 50 km,
 * else "Near X" / "X附近" for the nearest one up to 600 km, else ''. Needs
 * `loadGazetteer()` to have resolved.
 */
export function gazetteerPlaceName(lat: number, lng: number, lang: string): string {
  const city = gazetteerCityName(lat, lng);
  if (city) return city;
  // Nothing within 50 km (rural or coastal): the nearest gazetteer city still
  // beats a placeholder, but say "near" so a lake 60 km out is not labelled
  // as if it were in that city (two "Reno" cards).
  const nearest = gazetteerCityName(lat, lng, GAZETTEER_NEAREST_KM);
  if (!nearest) return '';
  return lang.startsWith('zh') ? `${nearest}附近` : `Near ${nearest}`;
}

/** A place name for a point: the gazetteer fallback, else formatted coordinates. */
export function placeNameFromCoords(lat: number, lng: number, lang: string): string {
  return gazetteerPlaceName(lat, lng, lang) || formatCoordinates(lat, lng);
}

export function fallbackClusterName(
  _places: Array<{ name: string; lat: number; lng: number }>,
  center: { lat: number; lng: number },
  lang: string,
  knownCities: Array<{ name: string; lat: number; lng: number }> = [],
): string {
  // Borrow a saved city's name only when it really is this place. Without a
  // distance cap the nearest saved city won from anywhere, so every unnamed US
  // cluster (Seattle, LA, ...) was labelled with the one saved "New York".
  const km = (a: { lat: number; lng: number }) => {
    const r = Math.PI / 180;
    const dLat = (a.lat - center.lat) * r;
    const dLng = (a.lng - center.lng) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(center.lat * r) * Math.cos(a.lat * r) * Math.sin(dLng / 2) ** 2;
    return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  const city = knownCities
    .filter((p) => p.name?.trim() && !GENERIC_NAME.test(p.name.trim()) && km(p) <= FALLBACK_CITY_RADIUS_KM)
    .sort((a, b) => km(a) - km(b))[0];
  if (city) return city.name.trim();
  const named = gazetteerPlaceName(center.lat, center.lng, lang);
  if (named) return named;
  // Gazetteer unavailable or open ocean: coordinates, never "Unnamed city".
  return formatCoordinates(center.lat, center.lng);
}
