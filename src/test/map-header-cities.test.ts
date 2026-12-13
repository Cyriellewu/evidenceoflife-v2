import { describe, expect, it } from 'vitest';
import { formatCityCountryLine } from '@/lib/placesStats';
import { GLOBE_ATTRIBUTION } from '@/lib/mapBasemap';

describe('map header', () => {
  it('counts cities and countries, singular and plural', () => {
    expect(formatCityCountryLine(5, 2, 'en')).toBe('5 cities · 2 countries');
    expect(formatCityCountryLine(1, 1, 'en')).toBe('1 city · 1 country');
    expect(formatCityCountryLine(3, 0, 'en')).toBe('3 cities');
    expect(formatCityCountryLine(5, 2, 'zh')).toBe('5 个城市 · 2 个国家');
    expect(formatCityCountryLine(5, 2, 'en')).not.toMatch(/place/);
  });
  it('globe credits stay compact', () => {
    expect(GLOBE_ATTRIBUTION).toEqual({ compact: true });
  });
});
