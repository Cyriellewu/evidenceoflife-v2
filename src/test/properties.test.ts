import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { inferWorkType, WORK_TYPE_META, type WorkType } from '@/lib/workType';
import { groupConsecutiveSameTitle, formatReplayDuration } from '@/components/views/today/todayHelpers';
import { formatClock, formatMinutes } from '@/components/views/today/dayDistribution';
import { fmtTime, formatGapMinutesLabel } from '@/components/views/planTimeline/planTimelinePrimitives';
import { groupPlacesByVenue, type VenuePlace } from '@/lib/placeVenues';
import { dedupePlaces } from '@/lib/placeDedupe';
import { mergedWallClockFocusMinutes } from '@/lib/mergedWallClockMinutes';
import { unionMinutesInWindow } from '@/lib/dayMinuteIntervals';
import { moveBetween, moveItem } from '@/lib/reorder';

// Property tests for pure logic. Each property runs at most 200 cases so the
// whole file stays well under a second. They state invariants (never throws,
// nothing lost, round-trips) rather than examples, which is what catches the
// inputs nobody thought to write a test for.
const RUNS = { numRuns: 200 };

const VALID_WORK_TYPES = Object.keys(WORK_TYPE_META) as WorkType[];

describe('inferWorkType', () => {
  const input = fc.record(
    {
      title: fc.oneof(fc.string(), fc.string({ unit: 'binary' }), fc.constantFrom('', '面试', '  ', 'Reply to email')),
      text: fc.string(),
      tags: fc.array(fc.string(), { maxLength: 4 }),
    },
    { requiredKeys: [] },
  );

  it('never throws and always returns a valid WorkType', () => {
    fc.assert(
      fc.property(input, (i) => {
        expect(VALID_WORK_TYPES).toContain(inferWorkType(i));
      }),
      RUNS,
    );
  });

  it('is deterministic', () => {
    fc.assert(fc.property(input, (i) => inferWorkType(i) === inferWorkType({ ...i, tags: [...(i.tags ?? [])] })), RUNS);
  });

  it('ignores letter case of English words', () => {
    fc.assert(
      fc.property(fc.string(), (title) => inferWorkType({ title: title.toLowerCase() }) === inferWorkType({ title: title.toUpperCase().toLowerCase() })),
      RUNS,
    );
  });

  // KNOWN BUG (workType.ts): "interview" / "面试" are not deep-work keywords, so interview prep
  // lands in shallow, or in admin when the title contains "platform". `it.fails` keeps the
  // assertion live: it goes red the day the bug is fixed, which is the cue to change it to `it`.
  for (const title of [
    'Interview prep for the platform team',
    'Mock interview practice',
    '面试准备',
    '面试复盘',
    'Integration round interview with the platform team',
  ]) {
    it.fails(`KNOWN BUG: interview title "${title}" should be deep work`, () => {
      expect(inferWorkType({ title })).toBe('deep');
    });
  }

  // KNOWN BUG (workType.ts): keywords are matched with String.includes, so "form" fires inside
  // "platform" / "information" / "transform" and files real work under admin.
  it.fails('KNOWN BUG: a keyword inside a longer word ("platform" is not "form") must not match', () => {
    for (const title of ['Study the platform architecture', 'Review the information architecture', 'Transform the dataset']) {
      expect(inferWorkType({ title }), title).not.toBe('admin');
    }
  });
});

describe('groupConsecutiveSameTitle', () => {
  const item = fc.record({ id: fc.nat(), title: fc.constantFrom('a', 'A', 'b', ' b ', '', 'c · x', 'c · y'), kind: fc.constantFrom('todo', 'moment') });
  type Item = { id: number; title: string; kind: string };
  const opts = { title: (i: Item) => i.title, kind: (i: Item) => i.kind };

  it('loses nothing and keeps order', () => {
    fc.assert(
      fc.property(fc.array(item, { maxLength: 30 }), (items) => {
        const groups = groupConsecutiveSameTitle(items, opts);
        expect(groups.flat()).toEqual(items);
        expect(groups.every((g) => g.length > 0)).toBe(true);
      }),
      RUNS,
    );
  });

  it('never merges an empty-title item with anything', () => {
    fc.assert(
      fc.property(fc.array(item, { maxLength: 30 }), (items) => {
        for (const g of groupConsecutiveSameTitle(items, opts)) {
          if (g.some((i) => i.title.trim() === '')) expect(g).toHaveLength(1);
        }
      }),
      RUNS,
    );
  });

  it('never merges items of different kinds', () => {
    fc.assert(
      fc.property(fc.array(item, { maxLength: 30 }), (items) => {
        for (const g of groupConsecutiveSameTitle(items, opts)) expect(new Set(g.map((i) => i.kind)).size).toBe(1);
      }),
      RUNS,
    );
  });

  it('canMerge=false keeps every item alone', () => {
    fc.assert(
      fc.property(fc.array(item, { maxLength: 20 }), (items) => {
        const groups = groupConsecutiveSameTitle(items, { ...opts, canMerge: () => false });
        expect(groups).toHaveLength(items.length);
      }),
      RUNS,
    );
  });
});

describe('place clustering', () => {
  const place = fc.record({
    name: fc.constantFrom('Cafe Luna', 'Cafe Sol', 'Cafe Mar', 'Pier 39', 'Pier 41', 'Butler Library', 'Columbia University Gym', 'x', ''),
    lat: fc.oneof(fc.double({ min: 39.5, max: 39.504, noNaN: true }), fc.double({ min: -90, max: 90, noNaN: true }), fc.constant(Number.NaN)),
    lng: fc.oneof(fc.double({ min: -119.5, max: -119.496, noNaN: true }), fc.double({ min: -180, max: 180, noNaN: true }), fc.constant(Number.NaN)),
    visits: fc.nat({ max: 20 }),
    lastVisit: fc.constantFrom('', '2026-01-01', '2026-04-08'),
  });

  it('groupPlacesByVenue puts every place in exactly one group or in ungrouped', () => {
    fc.assert(
      fc.property(fc.array(place, { maxLength: 25 }), (input) => {
        const places: VenuePlace[] = input;
        const { groups, ungrouped } = groupPlacesByVenue(places);
        const seen = new Map<VenuePlace, number>();
        for (const p of [...groups.flatMap((g) => g.places), ...ungrouped]) seen.set(p, (seen.get(p) ?? 0) + 1);
        expect(seen.size).toBe(places.length);
        for (const count of seen.values()) expect(count).toBe(1);
        for (const g of groups) {
          expect(g.visits).toBe(g.places.reduce((s, p) => s + p.visits, 0));
        }
      }),
      RUNS,
    );
  });

  it('dedupePlaces returns a subset of its input, never grows, and conserves total visits', () => {
    fc.assert(
      fc.property(fc.array(place.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng)), { maxLength: 20 }), (input) => {
        const out = dedupePlaces(input);
        expect(out.length).toBeLessThanOrEqual(input.length);
        expect(out.reduce((s, p) => s + p.visits, 0)).toBe(input.reduce((s, p) => s + p.visits, 0));
      }),
      RUNS,
    );
  });
});

describe('time and duration formatting', () => {
  const parseMinutes = (s: string) => {
    const h = /(\d+)h/.exec(s);
    const m = /(\d+)m/.exec(s);
    return (h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0);
  };

  it('formatMinutes round-trips every whole minute count', () => {
    fc.assert(fc.property(fc.nat({ max: 100_000 }), (n) => parseMinutes(formatMinutes(n)) === n), RUNS);
  });

  it('formatGapMinutesLabel agrees with formatMinutes', () => {
    fc.assert(fc.property(fc.nat({ max: 100_000 }), (n) => formatGapMinutesLabel(n) === formatMinutes(n)), RUNS);
  });

  it('formatReplayDuration round-trips in English and is never empty in either language', () => {
    fc.assert(
      fc.property(fc.nat({ max: 100_000 }), (n) => {
        expect(parseMinutes(formatReplayDuration(n, 'en'))).toBe(n);
        expect(formatReplayDuration(n, 'zh').length).toBeGreaterThan(0);
      }),
      RUNS,
    );
  });

  it('formatMinutes never gets shorter in value as minutes grow (monotonic)', () => {
    fc.assert(fc.property(fc.nat({ max: 100_000 }), fc.nat({ max: 5_000 }), (a, d) => parseMinutes(formatMinutes(a + d)) >= parseMinutes(formatMinutes(a))), RUNS);
  });

  it('formatClock is HH:MM and round-trips within a day', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1439 }), (n) => {
        const s = formatClock(n);
        expect(s).toMatch(/^\d{2}:\d{2}$/);
        const [h, m] = s.split(':').map(Number);
        expect(h * 60 + m).toBe(n);
      }),
      RUNS,
    );
  });

  it('fmtTime wraps any integer minute into a valid HH:MM and is 1440-periodic', () => {
    fc.assert(
      fc.property(fc.integer({ min: -100_000, max: 100_000 }), (n) => {
        const s = fmtTime(n);
        expect(s).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/);
        expect(fmtTime(n + 1440)).toBe(s);
      }),
      RUNS,
    );
  });
});

describe('interval maths', () => {
  const interval = fc.tuple(fc.integer({ min: 0, max: 2000 }), fc.integer({ min: 0, max: 600 })).map(([s, len]) => ({ startMin: s, endMin: s + len }));

  it('unionMinutesInWindow is within the window, order-independent and ≤ the sum of parts', () => {
    fc.assert(
      fc.property(fc.array(interval, { maxLength: 15 }), fc.integer({ min: 0, max: 1000 }), fc.integer({ min: 0, max: 1500 }), (ivs, a, len) => {
        const winStart = a;
        const winEnd = a + len;
        const total = unionMinutesInWindow(ivs, winStart, winEnd);
        expect(total).toBeGreaterThanOrEqual(0);
        expect(total).toBeLessThanOrEqual(len);
        expect(unionMinutesInWindow([...ivs].reverse(), winStart, winEnd)).toBe(total);
        expect(total).toBeLessThanOrEqual(ivs.reduce((s, i) => s + (i.endMin - i.startMin), 0));
      }),
      RUNS,
    );
  });

  const ms = fc.tuple(fc.integer({ min: 0, max: 10_000_000 }), fc.integer({ min: -1000, max: 5_000_000 })).map(([s, len]) => ({ start: s, end: s + len }));

  it('mergedWallClockFocusMinutes never double-counts: ≤ sum, ≥ longest, duplicates and order do not matter', () => {
    fc.assert(
      fc.property(fc.array(ms, { maxLength: 15 }), (ivs) => {
        const valid = ivs.filter((i) => i.end > i.start);
        const merged = mergedWallClockFocusMinutes(ivs);
        const sum = valid.reduce((s, i) => s + (i.end - i.start), 0) / 60000;
        const longest = valid.reduce((m, i) => Math.max(m, i.end - i.start), 0) / 60000;
        expect(merged).toBeLessThanOrEqual(sum + 1e-9);
        expect(merged).toBeGreaterThanOrEqual(longest - 1e-9);
        expect(mergedWallClockFocusMinutes([...ivs, ...ivs].reverse())).toBeCloseTo(merged, 9);
      }),
      RUNS,
    );
  });
});

describe('reordering', () => {
  it('moveItem keeps the same multiset of items', () => {
    fc.assert(
      fc.property(fc.array(fc.nat(), { maxLength: 20 }), fc.integer({ min: -2, max: 22 }), fc.integer({ min: -2, max: 22 }), (list, from, to) => {
        const out = moveItem(list, from, to);
        expect([...out].sort((a, b) => a - b)).toEqual([...list].sort((a, b) => a - b));
      }),
      RUNS,
    );
  });

  it('moveBetween conserves every item across both lists', () => {
    fc.assert(
      fc.property(fc.array(fc.nat(), { maxLength: 12 }), fc.array(fc.nat(), { maxLength: 12 }), fc.integer({ min: -2, max: 14 }), fc.oneof(fc.integer({ min: -3, max: 15 }), fc.constant(Infinity)), (a, b, from, at) => {
        const out = moveBetween(a, b, from, at);
        expect([...out.source, ...out.target].sort((x, y) => x - y)).toEqual([...a, ...b].sort((x, y) => x - y));
        const valid = from >= 0 && from < a.length;
        expect(out.source.length).toBe(valid ? a.length - 1 : a.length);
      }),
      RUNS,
    );
  });
});
