import { describe, expect, it } from 'vitest';
import { buildCityPlaceList, isCityOnlyName, sameCityPlace, tidyPlaceName } from '@/lib/cityPlaceList';
import { normalizePlaceName } from '@/lib/placeDedupe';

// Synthetic names shaped like real saved ones (not anyone's data).
type P = { name: string; lat: number; lng: number; visits: number; lastVisit: string; ids: string[] };
const p = (name: string, lat: number, lng: number, visits = 1, lastVisit = '2026-01-01'): P => ({ name, lat, lng, visits, lastVisit, ids: [name] });
const merge = (primary: P, others: P[]): P => ({
  ...primary,
  visits: primary.visits + others.reduce((n, o) => n + o.visits, 0),
  lastVisit: [primary, ...others].map((o) => o.lastVisit).sort().pop()!,
  ids: [...primary.ids, ...others.flatMap((o) => o.ids)],
});

describe('tidyPlaceName', () => {
  it('drops the city when it is the page city, and stray separators', () => {
    expect(tidyPlaceName('1200 Amsterdam Avenue, New York', 'New York')).toBe('1200 Amsterdam Avenue');
    expect(tidyPlaceName('Amsterdam Avenue & West 90th Street, New York', 'New York')).toBe('Amsterdam Avenue & West 90th Street');
    expect(tidyPlaceName('Riverside Park,  Manhattan', 'New York')).toBe('Riverside Park');
    expect(tidyPlaceName('West 90th Street,  Upper West Side', 'New York')).toBe('West 90th Street, Upper West Side');
    expect(tidyPlaceName('Blue  Bottle ,, Coffee', 'New York')).toBe('Blue Bottle, Coffee');
  });
  it('joins a house number saved as its own segment, and drops one after a venue name', () => {
    expect(tidyPlaceName('52,  Orchard Street', 'New York')).toBe('52 Orchard Street');
    expect(tidyPlaceName('2150, Amsterdam Avenue', 'New York')).toBe('2150 Amsterdam Avenue');
    expect(tidyPlaceName('Lantern Tea House,  418', 'New York')).toBe('Lantern Tea House');
    expect(tidyPlaceName('Sushi Corner,  77', 'New York')).toBe('Sushi Corner');
    expect(tidyPlaceName('Noodle Hall,  305, NY 10025', 'New York')).toBe('Noodle Hall');
  });
  it('keeps names it has no reason to touch', () => {
    expect(tidyPlaceName('Joe Coffee', 'New York')).toBe('Joe Coffee');
    expect(tidyPlaceName('天坛', '北京')).toBe('天坛');
    expect(tidyPlaceName('天坛, 北京', '北京')).toBe('天坛');
    expect(tidyPlaceName('999 Pho, Reno', 'Reno')).toBe('999 Pho');
  });
});

describe('isCityOnlyName', () => {
  it('spots names that only say the city or a borough', () => {
    expect(isCityOnlyName('New York', 'New York')).toBe(true);
    expect(isCityOnlyName('New York, NY', '纽约')).toBe(true);
    expect(isCityOnlyName('Manhattan', 'New York')).toBe(true);
    expect(isCityOnlyName('Reno, NV', 'Reno')).toBe(true);
    expect(isCityOnlyName('1200 Amsterdam Avenue', 'New York')).toBe(false);
    expect(isCityOnlyName('New York Public Library', 'New York')).toBe(false);
  });
});

describe('sameCityPlace', () => {
  it('merges the same address saved a block apart, and a name that extends another nearby', () => {
    expect(sameCityPlace(p('1200 Amsterdam Avenue', 40.7880, -73.9740), p('1200 Amsterdam Avenue', 40.7890, -73.9740))).toBe(true); // ~110 m
    expect(sameCityPlace(p('Blue Bottle', 40.8073, -73.9645), p('Blue Bottle Coffee', 40.8077, -73.9645))).toBe(true); // ~45 m
    expect(sameCityPlace(p('1200 Amsterdam Avenue', 40.7880, -73.9740), p('1200 Amsterdam Avenue', 40.7930, -73.9740))).toBe(false); // ~550 m
    expect(sameCityPlace(p('Joe Coffee', 40.8057, -73.9655), p('Butler Library', 40.8061, -73.9655))).toBe(false); // ~45 m, other names
  });
});

describe('buildCityPlaceList', () => {
  it('merges spellings of one place, folds city-only names, and keeps the best label', () => {
    const { places, elsewhere } = buildCityPlaceList([
      p('1200 Amsterdam Avenue', 40.7880, -73.9740, 30, '2026-12-25'),
      p('1200 Amsterdam Avenue, New York', 40.7884, -73.9740, 3, '2026-10-01'),
      p('2150, Amsterdam Avenue', 40.7854, -73.9757, 2),
      p('New York', 40.78802, -73.97401, 1), // on 1200 Amsterdam Avenue
      p('New York', 40.7580, -73.9855, 1), // Times Square, nothing named nearby
      p('New York', 40.7061, -74.0087, 1, '2026-06-01'),
      p('Lantern Tea House,  418', 40.8030, -73.9670, 2),
      p('Lantern Tea House', 40.80301, -73.96701, 1),
    ], 'New York', merge);
    expect(places.map((x) => x.name)).toEqual(['1200 Amsterdam Avenue', '2150 Amsterdam Avenue', 'Lantern Tea House']);
    expect(places[0].visits).toBe(34);
    expect(places[0].lastVisit).toBe('2026-12-25');
    expect(places[2].visits).toBe(3);
    expect(elsewhere?.visits).toBe(2);
    expect(elsewhere?.lastVisit).toBe('2026-06-01');
  });
  it('returns no elsewhere entry when every visit has a named place', () => {
    expect(buildCityPlaceList([p('Joe Coffee', 40.8057, -73.9655)], 'New York', merge).elsewhere).toBeNull();
  });
});

describe('normalizePlaceName', () => {
  it('keeps the street when the house number was saved as its own segment', () => {
    expect(normalizePlaceName('2150, Amsterdam Avenue')).toBe('2150 amsterdam avenue');
    expect(normalizePlaceName('52,  Orchard Street, New York')).toBe('52 orchard street');
  });
});
