import { describe, expect, it } from 'vitest';
import { foldSearchText, searchPlaces } from '@/lib/placeSearch';

const cities = [
  { cityName: 'New York', country: 'United States', places: [{ name: 'Joe Coffee' }, { name: 'Bryant Park' }] },
  { cityName: 'Paris', country: 'France', places: [{ name: 'Café de Flore' }, { name: 'Louvre' }] },
  { cityName: '北京市', country: '中国', places: [{ name: '故宫博物院' }] },
];

describe('searchPlaces', () => {
  it('finds a place by name without opening its city', () => {
    const hits = searchPlaces(cities, 'joe');
    expect(hits.map((h) => h.place.name)).toEqual(['Joe Coffee']);
    expect(hits[0].cityIndex).toBe(0);
  });
  it('ignores case and diacritics both ways', () => {
    expect(searchPlaces(cities, 'CAFE de flore')).toHaveLength(1);
    expect(searchPlaces(cities, 'café')).toHaveLength(1);
    expect(foldSearchText('Zürich')).toBe('zurich');
  });
  it('matches city and country, and combines words', () => {
    expect(searchPlaces(cities, 'paris')).toHaveLength(2);
    expect(searchPlaces(cities, 'france')).toHaveLength(2);
    expect(searchPlaces(cities, 'joe new york')).toHaveLength(1);
    expect(searchPlaces(cities, 'joe paris')).toHaveLength(0);
  });
  it('handles Chinese and empty / unmatched queries', () => {
    expect(searchPlaces(cities, '故宫')).toHaveLength(1);
    expect(searchPlaces(cities, '北京')).toHaveLength(1);
    expect(searchPlaces(cities, '   ')).toEqual([]);
    expect(searchPlaces(cities, 'zzz')).toEqual([]);
  });
});
