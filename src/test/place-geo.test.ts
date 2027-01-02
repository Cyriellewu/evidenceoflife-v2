import { beforeAll, describe, expect, it } from 'vitest';
import {
  countryCodeFromLatLng, countryCodeFromName, fallbackClusterName, formatCoordinates,
  gazetteerCityName, groupByContinentCountry, loadGazetteer, sortPlaces,
} from '@/lib/placeGeo';
import { clusterCitiesForZoom, GLOBE_FLOOR_SLACK, globeFraming } from '@/lib/lifeGlobe';

const item = (key: number, lat: number, lng: number, country?: string, count = 1, visits = 1) => ({ key, lat, lng, country, count, visits });

describe('country and continent grouping', () => {
  it('matches saved country text by code, name and zh name', () => {
    expect(countryCodeFromName('US')).toBe('US');
    expect(countryCodeFromName('United Kingdom')).toBe('GB');
    expect(countryCodeFromName('中国')).toBe('CN');
    expect(countryCodeFromName('Atlantis')).toBeNull();
  });

  it('derives a country from coordinates offline', () => {
    expect(countryCodeFromLatLng(39.53, -119.81)).toBe('US'); // Reno
    expect(countryCodeFromLatLng(35.68, 139.69)).toBe('JP');
    expect(countryCodeFromLatLng(39.9, 116.4)).toBe('CN');
    expect(countryCodeFromLatLng(-0.5, -140)).toBeNull(); // open ocean
  });

  it('groups continent > country, biggest first, with counts', () => {
    const groups = groupByContinentCountry([
      item(0, 40.7, -74, 'US', 5), item(1, 39.5, -119.8, undefined, 2),
      item(2, 35.7, 139.7, undefined, 3), item(3, 31.2, 121.5, 'China', 1),
      item(4, 0, -140, undefined, 1),
    ], 'en');
    expect(groups.map((g) => g.label)).toEqual(['North America', 'Asia', 'Elsewhere']);
    expect(groups[0].count).toBe(7);
    expect(groups[0].countries.map((c) => [c.label, c.count])).toEqual([['United States', 7]]);
    expect(groups[1].countries.map((c) => c.label)).toEqual(['Japan', 'China']);
    expect(groupByContinentCountry([item(0, 35.7, 139.7)], 'zh')[0].label).toBe('亚洲');
  });
});

describe('place sorting', () => {
  const places = [
    { name: 'b cafe', visits: 2, lastVisit: '2026-01-01' },
    { name: 'A park', visits: 9, lastVisit: '2025-01-01' },
    { name: 'Zoo', visits: 2, lastVisit: '2026-05-01' },
  ];
  it('sorts by recency, visits and name', () => {
    expect(sortPlaces(places, 'recent').map((p) => p.name)).toEqual(['Zoo', 'b cafe', 'A park']);
    expect(sortPlaces(places, 'visits').map((p) => p.name)).toEqual(['A park', 'Zoo', 'b cafe']);
    expect(sortPlaces(places, 'name').map((p) => p.name)).toEqual(['A park', 'b cafe', 'Zoo']);
  });
});

describe('cluster fallback naming', () => {
  beforeAll(async () => { await loadGazetteer(); });
  const center = { lat: 39.53, lng: -119.81 };
  it('never names a city after a nearby place', () => {
    const name = fallbackClusterName(
      [{ name: 'Espresso Cafe Vivis', lat: 39.531, lng: -119.81 }],
      center, 'en',
    );
    expect(name).toBe('Reno');
    expect(name).not.toMatch(/Near|Espresso/);
  });
  it('uses a known city when one is saved nearby', () => {
    expect(fallbackClusterName([{ name: 'Unknown', lat: 39.5, lng: -119.8 }], center, 'en', [{ name: 'Reno', lat: 39.52, lng: -119.8 }])).toBe('Reno');
    expect(fallbackClusterName([], center, 'zh', [{ name: '里诺', lat: 39.52, lng: -119.8 }])).toBe('里诺');
  });
  it('says "near" for a cluster with no city within 50 km, so it never doubles a real city name', () => {
    // South Lake Tahoe is ~65 km from Reno and is not in the gazetteer.
    const tahoe = { lat: 38.947, lng: -119.96 };
    expect(fallbackClusterName([], tahoe, 'en')).toBe('Near Reno');
    expect(fallbackClusterName([], tahoe, 'zh')).toBe('Reno附近');
    expect(fallbackClusterName([], center, 'en')).toBe('Reno');
  });
  it('never borrows a far-away city name (US clusters were all called New York)', () => {
    const known = [{ name: 'New York', lat: 40.71, lng: -74.0 }];
    const seattle = fallbackClusterName([], { lat: 47.61, lng: -122.33 }, 'en', known);
    const la = fallbackClusterName([], { lat: 34.05, lng: -118.24 }, 'en', known);
    const portland = fallbackClusterName([], { lat: 45.52, lng: -122.68 }, 'zh', known);
    expect([seattle, la]).toEqual(['Seattle', 'Los Angeles']);
    expect(portland).toBe('Portland');
    // Brooklyn is inside the radius, so it still gets the saved name.
    expect(fallbackClusterName([], { lat: 40.68, lng: -73.94 }, 'en', known)).toBe('New York');
  });
  it('names real cities from the bundled gazetteer', () => {
    expect(fallbackClusterName([], { lat: 47.61, lng: -122.33 }, 'en')).toBe('Seattle');
    expect(fallbackClusterName([], { lat: 34.05, lng: -118.24 }, 'en')).toBe('Los Angeles');
    expect(fallbackClusterName([], { lat: 40.68, lng: -73.94 }, 'en')).toBe('New York'); // Brooklyn
    expect(fallbackClusterName([], { lat: 47.5, lng: 19.04 }, 'en')).toBe('Budapest');
    expect(fallbackClusterName([], { lat: 34.02, lng: -118.49 }, 'en')).toMatch(/^(Santa Monica|Los Angeles)$/);
    // zh falls back to the English name rather than the placeholder
    expect(fallbackClusterName([], { lat: 47.61, lng: -122.33 }, 'zh-CN')).toBe('Seattle');
  });
  it('a saved city within the radius still wins over the gazetteer', () => {
    const known = [{ name: 'Emerald Town', lat: 47.62, lng: -122.34 }];
    expect(fallbackClusterName([], { lat: 47.61, lng: -122.33 }, 'en', known)).toBe('Emerald Town');
  });
  it('names a rural cluster beyond 50 km by the nearest gazetteer city', () => {
    // ~100 km east of Reno on empty desert: no city in range, nearest still names it
    const name = fallbackClusterName([], { lat: 39.5, lng: -118.6 }, 'en');
    expect(name).not.toMatch(/Unnamed|未命名/);
    expect(name.length).toBeGreaterThan(0);
    expect(gazetteerCityName(39.5, -118.6)).toBe('');
    expect(gazetteerCityName(39.5, -118.6, 600)).not.toBe('');
  });
  it('shows coordinates, never "Unnamed city", in the middle of the ocean', () => {
    expect(fallbackClusterName([], { lat: 30, lng: -150 }, 'en')).toBe('30.0°N 150.0°W');
  });
  it('picks the closest saved city within the radius', () => {
    const known = [{ name: 'New York', lat: 40.71, lng: -74.0 }, { name: 'Jersey City', lat: 40.72, lng: -74.08 }];
    expect(fallbackClusterName([], { lat: 40.72, lng: -74.07 }, 'en', known)).toBe('Jersey City');
  });
  it('falls back to a neutral placeholder and never says "Area N"', () => {
    const ocean = { lat: 30, lng: -150 };
    const name = fallbackClusterName([{ name: 'Area 8', lat: 30, lng: -150 }], ocean, 'en');
    expect(name).toBe('30.0°N 150.0°W');
    expect(fallbackClusterName([], ocean, 'zh')).toBe('30.0°N 150.0°W');
    expect(name).not.toMatch(/Area \d/);
    expect(formatCoordinates(-33.9, 151.2)).toBe('33.9°S 151.2°E');
  });
});

describe('globe framing and clustering', () => {
  const vp = { width: 800, height: 400 };
  it('keeps far-apart places zoomed out as a sphere', () => {
    const wide = globeFraming([{ lat: 40.7, lng: -74 }, { lat: 35.7, lng: 139.7 }], vp);
    expect(wide.zoom).toBeLessThanOrEqual(1.4);
  });
  it('lets the zoomed-out sphere fill most of the frame', () => {
    const wide = globeFraming([{ lat: 40.7, lng: -74 }, { lat: 35.7, lng: 139.7 }], vp);
    // Sphere diameter in px = 512 * 2^zoom / pi; compare with the short side.
    const diameter = (512 * 2 ** wide.zoom) / Math.PI;
    expect(diameter / Math.min(vp.width, vp.height)).toBeGreaterThanOrEqual(0.85);
    expect(diameter).toBeLessThanOrEqual(Math.min(vp.width, vp.height));
  });
  it('never crops the sphere, even for a single city', () => {
    const one = globeFraming([{ lat: 40.7, lng: -74 }], vp);
    expect((512 * 2 ** one.zoom) / Math.PI).toBeLessThanOrEqual(Math.min(vp.width, vp.height));
  });
  it('fills 92-96% of a wide desktop frame height and never crops it (owner: the desktop globe can use more of the frame)', () => {
    // 1280x800 and 1440x900 frames (100vh - 11rem), plus the 560px floor and the 900px cap.
    for (const desk of [{ width: 1147, height: 560 }, { width: 800, height: 624 }, { width: 941, height: 724 }, { width: 1170, height: 900 }]) {
      const f = globeFraming([{ lat: 40.7, lng: -74 }], desk);
      const ratio = (512 * 2 ** f.zoom) / Math.PI / desk.height;
      expect(ratio).toBeGreaterThanOrEqual(0.92);
      expect(ratio).toBeLessThanOrEqual(0.96);
    }
  });
  it('keeps the phone globe at 88% of its frame', () => {
    const f = globeFraming([{ lat: 40.7, lng: -74 }], { width: 390, height: 390 });
    expect((512 * 2 ** f.zoom) / Math.PI / 390).toBeCloseTo(0.88, 5);
  });
  it('the zoom-out floor sits just under the fit, so the resting globe never shrinks visibly', () => {
    const f = globeFraming([{ lat: 40.7, lng: -74 }], { width: 1307, height: 724 });
    const atFloor = (512 * 2 ** (f.zoom - GLOBE_FLOOR_SLACK)) / Math.PI;
    expect(atFloor / ((512 * 2 ** f.zoom) / Math.PI)).toBeGreaterThan(0.98);
    // The old fixed floor (minZoom 0.5) was a ~230px ball whatever the frame.
    expect(atFloor).toBeGreaterThan(2 * (512 * 2 ** 0.5) / Math.PI);
  });
  it('frames one region closer but still shows the curve', () => {
    const one = globeFraming([{ lat: 40.7, lng: -74 }], vp);
    expect(one.zoom).toBeLessThanOrEqual(2.2);
    const west = globeFraming([{ lat: 40, lng: 179 }, { lat: 40, lng: -179 }], vp);
    expect(Math.abs(west.center[0])).toBeGreaterThan(170); // crosses the antimeridian
  });
  it('merges nearby cities when zoomed out and splits them when zoomed in', () => {
    const c = (lat: number, lng: number) => ({ centerLat: lat, centerLng: lng, totalVisits: 2, places: [1] });
    const cities = [c(40.7, -74), c(40.0, -75.2), c(35.7, 139.7)];
    expect(clusterCitiesForZoom(cities, 3)).toHaveLength(2);
    expect(clusterCitiesForZoom(cities, 8)).toHaveLength(3);
  });
});

describe('bundled country boxes', () => {
  // One capital or major city per country, plus the border cities that the
  // overlapping boxes used to get wrong.
  const CITIES: Array<[string, number, number, string]> = [
    ['Budapest', 47.5, 19.04, 'HU'], ['Debrecen', 47.53, 21.63, 'HU'], ['Pécs', 46.07, 18.23, 'HU'], ['Sopron', 47.68, 16.59, 'HU'],
    ['Vienna', 48.21, 16.37, 'AT'], ['Salzburg', 47.8, 13.04, 'AT'], ['Innsbruck', 47.26, 11.39, 'AT'], ['Graz', 47.07, 15.44, 'AT'],
    ['Munich', 48.14, 11.58, 'DE'], ['Dresden', 51.05, 13.74, 'DE'], ['Berlin', 52.52, 13.4, 'DE'], ['Aachen', 50.78, 6.08, 'DE'],
    ['Bolzano', 46.5, 11.35, 'IT'], ['Trieste', 45.65, 13.78, 'IT'], ['Rome', 41.9, 12.5, 'IT'],
    ['Prague', 50.08, 14.44, 'CZ'], ['Brno', 49.19, 16.61, 'CZ'], ['Bratislava', 48.15, 17.11, 'SK'], ['Košice', 48.72, 21.26, 'SK'],
    ['Brussels', 50.85, 4.35, 'BE'], ['Liège', 50.63, 5.57, 'BE'], ['Lille', 50.63, 3.06, 'FR'], ['Paris', 48.86, 2.35, 'FR'],
    ['Luxembourg', 49.61, 6.13, 'LU'], ['Amsterdam', 52.37, 4.9, 'NL'], ['Bern', 46.95, 7.45, 'CH'],
    ['Zagreb', 45.81, 15.98, 'HR'], ['Split', 43.51, 16.44, 'HR'], ['Dubrovnik', 42.65, 18.09, 'HR'], ['Ljubljana', 46.06, 14.51, 'SI'],
    ['Belgrade', 44.79, 20.45, 'RS'], ['Novi Sad', 45.25, 19.84, 'RS'], ['Niš', 43.32, 21.9, 'RS'],
    ['Bucharest', 44.43, 26.1, 'RO'], ['Timișoara', 45.75, 21.23, 'RO'], ['Iași', 47.16, 27.59, 'RO'], ['Chișinău', 47.01, 28.86, 'MD'],
    ['Sofia', 42.7, 23.32, 'BG'], ['Kyiv', 50.45, 30.52, 'UA'], ['Lviv', 49.84, 24.03, 'UA'], ['Odesa', 46.48, 30.73, 'UA'],
    ['Minsk', 53.9, 27.57, 'BY'], ['Warsaw', 52.23, 21.01, 'PL'], ['Kraków', 50.06, 19.94, 'PL'],
    ['Tallinn', 59.44, 24.75, 'EE'], ['Riga', 56.95, 24.11, 'LV'], ['Vilnius', 54.69, 25.28, 'LT'], ['Helsinki', 60.17, 24.94, 'FI'],
    ['Saint Petersburg', 59.94, 30.31, 'RU'], ['Copenhagen', 55.68, 12.57, 'DK'], ['Oslo', 59.91, 10.75, 'NO'],
    ['Reykjavík', 64.15, -21.94, 'IS'], ['Valletta', 35.9, 14.51, 'MT'], ['Nicosia', 35.17, 33.36, 'CY'], ['Istanbul', 41.01, 28.98, 'TR'],
    ['Macau', 22.19, 113.54, 'MO'], ['Hong Kong', 22.3, 114.17, 'HK'], ['Phnom Penh', 11.56, 104.92, 'KH'], ['Ho Chi Minh City', 10.82, 106.63, 'VN'],
    ['Bangkok', 13.75, 100.5, 'TH'], ['Kathmandu', 27.72, 85.32, 'NP'], ['Colombo', 6.93, 79.86, 'LK'], ['Chennai', 13.08, 80.27, 'IN'],
    ['Riyadh', 24.71, 46.68, 'SA'], ['Doha', 25.29, 51.53, 'QA'], ['Kuwait City', 29.37, 47.98, 'KW'], ['Manama', 26.2, 50.58, 'BH'],
    ['Dubai', 25.2, 55.27, 'AE'], ['Amman', 31.95, 35.93, 'JO'], ['Jerusalem', 31.77, 35.21, 'IL'], ['Cairo', 30.04, 31.24, 'EG'],
    ['Lagos', 6.52, 3.38, 'NG'], ['Accra', 5.6, -0.19, 'GH'], ['Tunis', 36.8, 10.18, 'TN'], ['Addis Ababa', 9.03, 38.74, 'ET'],
    ['Dar es Salaam', -6.79, 39.21, 'TZ'], ['Nairobi', -1.29, 36.82, 'KE'], ['Mombasa', -4.04, 39.67, 'KE'],
    ['San José', 9.93, -84.08, 'CR'], ['Panama City', 8.98, -79.52, 'PA'], ['Havana', 23.11, -82.37, 'CU'], ['Santo Domingo', 18.49, -69.93, 'DO'],
    ['San Juan', 18.47, -66.11, 'PR'], ['Quito', -0.18, -78.47, 'EC'], ['Bogotá', 4.71, -74.07, 'CO'], ['Lima', -12.05, -77.04, 'PE'],
    ['La Paz', -16.5, -68.15, 'BO'], ['Asunción', -25.26, -57.58, 'PY'], ['Montevideo', -34.9, -56.16, 'UY'], ['Buenos Aires', -34.6, -58.38, 'AR'],
    ['Arusha', -3.37, 36.68, 'TZ'], ['Mwanza', -2.52, 32.9, 'TZ'], ['Duisburg', 51.43, 6.76, 'DE'], ['Rotterdam', 51.92, 4.48, 'NL'], ['Maastricht', 50.85, 5.69, 'NL'],
    ['Nice', 43.7, 7.26, 'FR'], ['Milan', 45.46, 9.19, 'IT'], ['Naples', 40.85, 14.27, 'IT'], ['Bari', 41.12, 16.87, 'IT'], ['Palermo', 38.12, 13.36, 'IT'], ['Cagliari', 39.22, 9.12, 'IT'],
    ['Lugano', 46.0, 8.95, 'CH'], ['Tromsø', 69.65, 18.96, 'NO'], ['Trondheim', 63.43, 10.4, 'NO'], ['Kiruna', 67.85, 20.22, 'SE'], ['Gothenburg', 57.7, 11.97, 'SE'], ['Malmö', 55.6, 13.0, 'SE'], ['Aarhus', 56.16, 10.2, 'DK'], ['Skagen', 57.72, 10.59, 'DK'],
    ['Rijeka', 45.33, 14.44, 'HR'],
    ['Caracas', 10.48, -66.9, 'VE'], ['Toronto', 43.65, -79.38, 'CA'], ['New York', 40.71, -74.0, 'US'],
  ];
  it.each(CITIES)('%s → %s', (_name, lat, lng, code) => {
    expect(countryCodeFromLatLng(lat, lng)).toBe(code);
  });

  it('Sarajevo (no entry) is not forced into a neighbour', () => {
    expect(countryCodeFromLatLng(43.86, 18.41)).toBeNull();
  });
});

describe('saved country names we have no entry for', () => {
  it('get their own group and count as a country instead of "Other"', () => {
    const groups = groupByContinentCountry([
      item(0, 40.7, -74, 'US', 45), item(1, 39.9, 116.4, 'China', 1), item(2, 41.33, 19.82, 'Albania', 1),
    ], 'en');
    const europe = groups.find((g) => g.continent === 'europe')!;
    expect(europe.countries.map((c) => [c.label, c.known, c.code])).toEqual([['Albania', true, null]]);
    expect(groups.flatMap((g) => g.countries).filter((c) => c.known)).toHaveLength(3);
  });

  it('Budapest saved as "Hungary" lands under Hungary', () => {
    const [europe] = groupByContinentCountry([item(0, 47.5, 19.04, 'Hungary')], 'zh');
    expect(europe.countries.map((c) => c.label)).toEqual(['匈牙利']);
  });

  it('places with no country at all still fall into Other, last', () => {
    const groups = groupByContinentCountry([item(0, 43.86, 18.41), item(1, 48.86, 2.35, undefined, 3)], 'en');
    expect(groups[0].countries.map((c) => [c.label, c.known])).toEqual([['France', true], ['Other', false]]);
  });
});
