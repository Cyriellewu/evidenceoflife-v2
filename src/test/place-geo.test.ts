import { describe, expect, it } from 'vitest';
import {
  countryCodeFromLatLng, countryCodeFromName, fallbackClusterName, formatCoordinates,
  groupByContinentCountry, sortPlaces,
} from '@/lib/placeGeo';
import { clusterCitiesForZoom, globeFraming } from '@/lib/lifeGlobe';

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
  const center = { lat: 39.53, lng: -119.81 };
  it('prefers the nearest named place', () => {
    const name = fallbackClusterName(
      [{ name: 'Far Cafe', lat: 39.9, lng: -119.9 }, { name: 'Wingfield Park', lat: 39.531, lng: -119.81 }],
      center, 'en',
    );
    expect(name).toBe('Near Wingfield Park');
  });
  it('uses a known city when places have no usable name', () => {
    expect(fallbackClusterName([{ name: 'Unknown', lat: 39.5, lng: -119.8 }], center, 'en', [{ name: 'Reno', lat: 39.52, lng: -119.8 }])).toBe('Near Reno');
    expect(fallbackClusterName([], center, 'zh', [{ name: '里诺', lat: 39.52, lng: -119.8 }])).toBe('里诺附近');
  });
  it('falls back to coordinates and never says "Area N"', () => {
    const name = fallbackClusterName([{ name: 'Area 8', lat: 39.5, lng: -119.8 }], center, 'en');
    expect(name).toBe('Near 39.5°N 119.8°W');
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
