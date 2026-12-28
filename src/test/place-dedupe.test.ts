import { describe, expect, it } from 'vitest';
import { arePlacesDuplicates, dedupePlaces, levenshtein, namesMatch, normalizePlaceName, parseAddress } from '@/lib/placeDedupe';

const place = (name: string, lat: number, lng: number, visits = 1, lastVisit = '2026-01-01') => ({ name, lat, lng, visits, lastVisit });

describe('place name normalisation', () => {
  it('strips the city/state suffix and collapses whitespace', () => {
    expect(normalizePlaceName('333  Broadway, New York, NY 10013')).toBe('333 broadway');
    expect(normalizePlaceName('333 Broadway New York')).toBe('333 broadway');
    expect(normalizePlaceName('100 W 120th St.')).toBe('100 w 120th street');
  });
  it('parses house numbers and measures typos', () => {
    expect(parseAddress('3333 broadway')).toEqual({ number: '3333', street: 'broadway' });
    expect(parseAddress('joe coffee')).toBeNull();
    expect(levenshtein('3333', '333')).toBe(1);
    expect(levenshtein('333', '388')).toBe(2);
  });
  it('allows a one-digit typo only on real house numbers with the same street', () => {
    expect(namesMatch('3333 broadway', '333 broadway')).toBe(true);
    expect(namesMatch('3333 broadway', '333 amsterdam avenue')).toBe(false);
    expect(namesMatch('1 broadway', '2 broadway')).toBe(false);
    expect(namesMatch('333 broadway', '388 broadway')).toBe(false);
  });
});

describe('dedupePlaces', () => {
  it('merges "3333 Broadway" and "333 Broadway, New York" saved ~40 m apart', () => {
    const a = place('3333 Broadway', 40.81760, -73.95730, 2, '2026-03-01');
    const b = place('333 Broadway, New York', 40.81790, -73.95710, 5, '2026-04-02');
    expect(arePlacesDuplicates(a, b)).toBe(true);
    const merged = dedupePlaces([a, b]);
    expect(merged).toHaveLength(1);
    expect(merged[0].name).toBe('333 Broadway, New York'); // most visited label
    expect(merged[0].visits).toBe(7);
    expect(merged[0].lastVisit).toBe('2026-04-02');
  });

  it('keeps the most recent name when visits tie', () => {
    const merged = dedupePlaces([
      place('Blue Bottle', 40.8073, -73.9645, 2, '2026-01-01'),
      place('Blue Bottle Coffee', 40.80731, -73.96451, 2, '2026-05-01'),
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0].name).toBe('Blue Bottle Coffee');
  });

  it('merges anything within 25 m regardless of name', () => {
    expect(dedupePlaces([place('Joe Coffee', 40.8057, -73.9655), place('Joe', 40.80573, -73.96552)])).toHaveLength(1);
  });

  it('keeps different names that are only 40 m apart', () => {
    // ~44 m apart: outside the any-name radius, and the names differ.
    expect(dedupePlaces([place('Joe Coffee', 40.8057, -73.9655), place('Butler Library', 40.8061, -73.9655)])).toHaveLength(2);
  });

  it('does not merge matching names that are far apart', () => {
    expect(dedupePlaces([place('333 Broadway', 40.7195, -74.0020), place('3333 Broadway', 40.8176, -73.9573)])).toHaveLength(2);
  });

  it('does not chain a row of different shops into one', () => {
    const row = [0, 1, 2, 3].map((i) => place(`Shop ${i}`, 40.8, -73.96 + i * 0.0003)); // ~25 m steps
    expect(dedupePlaces(row).length).toBeGreaterThan(1);
  });

  it('never lets a weak (city-only) name label the merged place, even when it is newer', () => {
    const merged = dedupePlaces(
      [place('Joe Coffee', 40.8057, -73.9655, 1, '2026-04-07'), place('New York', 40.80571, -73.96551, 1, '2026-05-01')],
      undefined,
      (p) => p.name === 'New York',
    );
    expect(merged).toHaveLength(1);
    expect(merged[0].name).toBe('Joe Coffee');
    expect(merged[0].visits).toBe(2);
  });

  it('lets callers fold extra fields in', () => {
    const merged = dedupePlaces(
      [{ ...place('A', 40.8, -73.9, 3), photos: ['a'] }, { ...place('A', 40.8, -73.9, 1), photos: ['b'] }],
      (primary, others) => ({ ...primary, visits: primary.visits + others[0].visits, photos: [...primary.photos, ...others[0].photos] }),
    );
    expect(merged[0].photos).toEqual(['a', 'b']);
    expect(merged[0].visits).toBe(4);
  });
});
