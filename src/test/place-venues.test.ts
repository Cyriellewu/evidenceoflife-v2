import { describe, expect, it } from 'vitest';
import { groupPlacesByVenue } from '@/lib/placeVenues';

const p = (name: string, lat: number, lng: number, visits = 1, lastVisit = '2026-04-01') => ({ name, lat, lng, visits, lastVisit });

describe('groupPlacesByVenue', () => {
  it('nests Columbia buildings under "Columbia University", most visited first', () => {
    const { groups, ungrouped } = groupPlacesByVenue([
      p('Lerner Hall', 40.8070, -73.9641, 1),
      p('Butler Library', 40.8069, -73.9638, 6, '2026-04-08'),
      p('Joe Coffee', 40.8057, -73.9655, 3),
      p('Low Library', 40.8082, -73.9627, 2),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].label).toBe('Columbia University');
    expect(groups[0].kind).toBe('campus');
    expect(groups[0].places.map((x) => x.name)).toEqual(['Butler Library', 'Low Library', 'Lerner Hall']);
    expect(groups[0].visits).toBe(9);
    expect(groups[0].lastVisit).toBe('2026-04-08');
    expect(ungrouped.map((x) => x.name)).toEqual(['Joe Coffee']);
  });

  it('matches a campus named in the address part of a place name', () => {
    const { groups } = groupPlacesByVenue([p('Hamilton Deli, Columbia University', 40.8075, -73.9626)]);
    expect(groups[0]?.label).toBe('Columbia University');
  });

  it('does not treat another Columbia far from campus as Columbia University', () => {
    const { groups, ungrouped } = groupPlacesByVenue([p('Columbia Restaurant', 38.9517, -92.3341)]);
    expect(groups).toEqual([]);
    expect(ungrouped).toHaveLength(1);
  });

  it('applies the generic "X University" rule to two or more places', () => {
    const { groups } = groupPlacesByVenue([
      p('Rice University Chapel', 29.7174, -95.4018, 2),
      p('Fondren Library, Rice University', 29.7192, -95.3985, 1),
      p('Lone Hall, Other College', 30.0, -95.0),
    ]);
    expect(groups.map((g) => g.label)).toEqual(['Rice University']);
    expect(groups[0].places).toHaveLength(2);
  });

  it('clusters three places within 400 m that share a distinctive word', () => {
    const { groups, ungrouped } = groupPlacesByVenue([
      p('Riverside Bakery', 40.8096, -73.9719, 2),
      p('Riverside Cafe', 40.8100, -73.9722, 1),
      p('Riverside Church', 40.8110, -73.9627 - 0.0095, 4),
      p('Katz Deli', 40.7223, -73.9874),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ label: 'Riverside', kind: 'cluster' });
    expect(groups[0].places).toHaveLength(3);
    expect(ungrouped.map((x) => x.name)).toEqual(['Katz Deli']);
  });

  it('does not cluster two places, a shared generic word, or far-apart places', () => {
    expect(groupPlacesByVenue([p('Riverside Bakery', 40.8, -73.9), p('Riverside Cafe', 40.8001, -73.9001)]).groups).toEqual([]);
    expect(groupPlacesByVenue([p('A Coffee', 40.8, -73.9), p('B Coffee', 40.8001, -73.9001), p('C Coffee', 40.8002, -73.9002)]).groups).toEqual([]);
    expect(groupPlacesByVenue([p('Pier Wharf', 40.8, -73.9), p('Pier Grill', 40.9, -73.8), p('Pier Pavilion', 41.0, -73.7)]).groups).toEqual([]);
  });

  it('keeps places without coordinates ungrouped instead of dropping them', () => {
    const { groups, ungrouped } = groupPlacesByVenue([p('Butler Library', 0, 0)]);
    expect(groups).toEqual([]);
    expect(ungrouped).toHaveLength(1);
  });
});
