import { describe, expect, it } from 'vitest';
import { cityLevelName, rollUpCity } from '@/lib/cityRollup';
import { collectTravelStamps, type TravelSource } from '@/lib/travelStamps';

const src = (id: string, name: string, country: string | null, dates: string[], lat?: number, lng?: number): TravelSource =>
  ({ id, name, country, visitDates: dates, lat, lng });

describe('rollUpCity', () => {
  it('rolls Chinese districts up to their city, in the saved script', () => {
    expect(cityLevelName('海淀区')).toBe('北京');
    expect(cityLevelName('朝阳区', { lat: 39.92, lng: 116.44 })).toBe('北京');
    expect(cityLevelName('浦东新区')).toBe('上海');
    expect(cityLevelName('南山区', { country: 'CN' })).toBe('深圳');
    expect(cityLevelName('西湖区')).toBe('杭州');
    expect(cityLevelName('北京市')).toBe('北京');
  });

  it('rolls English and pinyin district names up too', () => {
    expect(cityLevelName('Haidian District')).toBe('Beijing');
    expect(cityLevelName('Haidian Qu')).toBe('Beijing');
    expect(cityLevelName('Pudong New District')).toBe('Shanghai');
    expect(cityLevelName('Tianhe District')).toBe('Guangzhou');
  });

  it('rolls New York boroughs up to New York', () => {
    for (const b of ['Manhattan', 'Brooklyn', 'Queens', 'The Bronx', 'Staten Island', 'NYC', 'New York City']) {
      expect(cityLevelName(b, { country: 'US' })).toBe('New York');
    }
    expect(cityLevelName('布鲁克林')).toBe('纽约');
    expect(cityLevelName('曼哈顿')).toBe('纽约');
  });

  it('keeps a same-named place elsewhere as it is', () => {
    // Manhattan, Kansas; 朝阳区 in Changchun.
    expect(rollUpCity('Manhattan', { country: 'US', lat: 39.18, lng: -96.57 })).toBeNull();
    expect(rollUpCity('朝阳区', { lat: 43.83, lng: 125.29 })).toBeNull();
    expect(rollUpCity('Brooklyn', { country: 'AU' })).toBeNull();
  });

  it('leaves ordinary cities alone', () => {
    expect(rollUpCity('Paris')).toBeNull();
    expect(cityLevelName('Reno')).toBe('Reno');
    expect(cityLevelName('成都')).toBe('成都');
    expect(rollUpCity('')).toBeNull();
  });
});

describe('collectTravelStamps: one stamp per city', () => {
  it('merges Beijing districts and the city itself into one Beijing stamp', () => {
    const out = collectTravelStamps([
      src('a', '海淀区', '中国', ['2025-05-02'], 39.96, 116.3),
      src('b', '朝阳区', '中国', ['2025-04-01', '2025-04-03'], 39.92, 116.44),
      src('c', '北京市', 'CN', ['2025-06-01']),
    ]);
    expect(out.cities).toHaveLength(1);
    expect(out.cities[0]).toMatchObject({ id: 'a', city: '北京', countryCode: 'CN', firstVisit: '2025-04-01', lastVisit: '2025-06-01', visitCount: 4 });
    expect(out.countries).toHaveLength(1);
    expect(out.countries[0].cityCount).toBe(1);
  });

  it('merges districts saved in English and Chinese', () => {
    const out = collectTravelStamps([
      src('a', 'Haidian District', 'China', ['2025-01-02']),
      src('b', '海淀区', null, ['2025-02-02']),
    ]);
    expect(out.cities).toHaveLength(1);
    expect(out.cities[0].city).toBe('Beijing');
  });

  it('merges New York boroughs into one New York stamp', () => {
    const out = collectTravelStamps([
      src('m', 'Manhattan', 'United States', ['2026-03-01'], 40.78, -73.97),
      src('b', 'Brooklyn', 'US', ['2026-03-04'], 40.68, -73.94),
      src('q', 'Queens', null, ['2026-03-05'], 40.73, -73.79),
      src('n', 'New York', 'USA', ['2026-02-27']),
    ]);
    expect(out.cities.map((c) => c.city)).toEqual(['New York']);
    expect(out.cities[0]).toMatchObject({ firstVisit: '2026-02-27', visitCount: 4, countryCode: 'US' });
    expect(out.countries.map((c) => [c.code, c.cityCount])).toEqual([['US', 1]]);
  });

  it('keeps different cities apart', () => {
    const out = collectTravelStamps([
      src('1', '海淀区', 'CN', ['2025-01-01']),
      src('2', '浦东新区', 'CN', ['2025-02-01']),
      src('3', 'Manhattan', 'US', ['2025-03-01'], 39.18, -96.57),
    ]);
    expect(out.cities.map((c) => c.city)).toEqual(['北京', '上海', 'Manhattan']);
  });
});
