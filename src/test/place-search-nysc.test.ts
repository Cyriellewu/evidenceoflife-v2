import { describe, expect, it } from 'vitest';
import { overpassNameQuery, placeMatchScore, placeMatchesQuery } from '@/lib/geoClient';

// Owner report: "96街的nysc找不到" — typed "new york sport center" near W 96th St
// and New York Sports Club never showed up.
const upperWestSide = { lat: 40.7942, lng: -73.9722 };

describe('finding New York Sports Club by name', () => {
  it('asks Overpass for places matching every distinctive word, not any of them', () => {
    const q = overpassNameQuery('new york sport center', upperWestSide);
    // One statement carrying all three words (ANDed), and "center" left out.
    expect(q).toMatch(/nwr\[~"[^"]+"~"new",i\]\[~"[^"]+"~"york",i\]\[~"[^"]+"~"sport",i\]\(around:/);
    expect(q).not.toContain('"center"');
    // The all-words matches have their own output, ahead of the looser one.
    expect(q.indexOf('.best out center tags 40;')).toBeGreaterThan(0);
    expect(q).toContain('- .best;');
  });

  it('a single word is one plain lookup', () => {
    const q = overpassNameQuery('equinox', upperWestSide);
    expect(q).toContain('~"equinox",i]');
    expect(q).not.toContain('- .best;');
  });

  it('a short all-letter query also matches as initials', () => {
    const q = overpassNameQuery('nysc', upperWestSide);
    expect(q).toContain('~"^n[^ ]* y[^ ]* s[^ ]* c[^ ]*",i]');
  });

  it('"nysc" and "new york sport center" both match the club', () => {
    expect(placeMatchesQuery('New York Sports Club', 'nysc')).toBe(true);
    expect(placeMatchesQuery('New York Sports Club', 'new york sport center')).toBe(true);
    expect(placeMatchScore({ name: 'New York Sports Club' }, 'nysc')).toBeGreaterThanOrEqual(3);
    expect(placeMatchesQuery('Natural History Museum', 'nysc')).toBe(false);
  });
});
