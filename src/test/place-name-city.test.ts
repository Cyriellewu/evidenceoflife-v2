import { describe, expect, it } from 'vitest';
import { cityFromPlaceNames } from '@/lib/placeGeo';

describe('cityFromPlaceNames', () => {
  it('names a cluster from the town at the end of its saved place names', () => {
    expect(cityFromPlaceNames([{ name: 'Lake Tahoe Vacation Resort, South Lake Tahoe' }])).toBe('South Lake Tahoe');
    expect(cityFromPlaceNames([{ name: '999 Pho, Reno' }])).toBe('Reno');
  });

  it('keeps nearby towns apart instead of labelling both with the bigger one', () => {
    const tahoe = cityFromPlaceNames([{ name: 'Lake Tahoe Vacation Resort, South Lake Tahoe' }]);
    const reno = cityFromPlaceNames([{ name: '999 Pho, Reno' }]);
    expect(tahoe).not.toBe(reno);
  });

  it('needs a majority and ignores street numbers, placeholders and bare names', () => {
    expect(cityFromPlaceNames([
      { name: 'Cafe A, Seattle' }, { name: 'Bakery, Seattle' }, { name: 'Pho Spot, Fremont' },
    ])).toBe('Seattle');
    expect(cityFromPlaceNames([{ name: 'Cafe A, Seattle' }, { name: 'Bar, Portland' }])).toBe('');
    expect(cityFromPlaceNames([{ name: 'Home, 123 Main St' }])).toBe('');
    expect(cityFromPlaceNames([{ name: 'Somewhere, Unknown' }])).toBe('');
    expect(cityFromPlaceNames([{ name: 'Just a name' }])).toBe('');
    expect(cityFromPlaceNames([{ name: '咖啡店，杭州' }])).toBe('杭州');
  });

  it('skips a trailing country, state or ZIP and handles ties and empty names', () => {
    expect(cityFromPlaceNames([{ name: 'Cafe, Seattle, USA' }])).toBe('Seattle');
    expect(cityFromPlaceNames([{ name: 'Pho Ha Noi, Fremont, CA 94538' }])).toBe('Fremont');
    expect(cityFromPlaceNames([{ name: 'Pho, Fremont, WA' }])).toBe('Fremont');
    expect(cityFromPlaceNames([{ name: 'Somewhere, United States' }])).toBe('');
    expect(cityFromPlaceNames([
      { name: 'A, Reno' }, { name: 'B, Reno' }, { name: 'C, Sparks' }, { name: 'D, Sparks' },
    ])).toBe('');
    expect(cityFromPlaceNames([{ name: '' }, { name: undefined as unknown as string }])).toBe('');
  });
});
