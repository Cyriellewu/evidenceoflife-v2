import { describe, it, expect } from 'vitest';
import { knownPlacesAnchor, matchKnownPlaces } from '@/lib/knownPlaces';

// Synthetic saved places around Morningside Heights, plus one trip abroad.
const butler = { name: 'Butler Library', lat: 40.8064, lng: -73.9631, category: 'museum' as const };
const cafe = { name: 'Café Amrita', lat: 40.8030, lng: -73.9640, category: 'coffee' as const };
const park = { name: 'Riverside Park', lat: 40.8010, lng: -73.9720, category: 'park' as const };
const dumplings = { name: '饺子馆', lat: 40.7990, lng: -73.9680, category: 'restaurant' as const };
const rome = { name: 'Colosseo', lat: 41.8902, lng: 12.4922, category: 'museum' as const };
const known = [butler, cafe, park, dumplings, rome];

describe('matchKnownPlaces', () => {
  it.each(['butler', 'BUTLER LIB', 'butlerlibrary', 'Butlr library', 'butler  library'])('"%s" finds Butler Library', (q) => {
    expect(matchKnownPlaces(known, q)[0]?.name).toBe('Butler Library');
  });

  it('ignores accents and matches Chinese names as stored', () => {
    expect(matchKnownPlaces(known, 'cafe amrita')[0]?.name).toBe('Café Amrita');
    expect(matchKnownPlaces(known, '饺子')[0]?.name).toBe('饺子馆');
  });

  it('returns nothing for unrelated text or a one-letter query', () => {
    expect(matchKnownPlaces(known, 'rockefeller')).toEqual([]);
    expect(matchKnownPlaces(known, 'b')).toEqual([]);
  });
});

describe('knownPlacesAnchor', () => {
  it('sits in the person\'s usual area, not pulled toward one far trip', () => {
    const a = knownPlacesAnchor(known)!;
    expect(a.lat).toBeGreaterThan(40.79);
    expect(a.lat).toBeLessThan(40.81);
    expect(a.lng).toBeGreaterThan(-73.98);
    expect(a.lng).toBeLessThan(-73.96);
  });

  it('is null with no places', () => {
    expect(knownPlacesAnchor([])).toBeNull();
  });
});
