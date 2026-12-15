import { describe, expect, it } from 'vitest';
import {
  HIGHLIGHT_MIN_MINUTES,
  TEXT_HEAVY_CHARS,
  collageShown,
  collageVariant,
  formatMinutes,
  isHighlight,
  miniHasTape,
  miniShapeFor,
  planRecapBlocks,
  rulerHours,
  tapeCornerFor,
  tapeTiltFor,
  tiltFor,
  type RecapLayoutInput,
} from '@/components/views/today/recapLayout';

const entry = (id: string, over: Partial<RecapLayoutInput> = {}): RecapLayoutInput => ({
  id, photoCount: 0, durationMin: 0, hasNote: false, ...over,
});

describe('collageVariant', () => {
  it.each([[0, 'none'], [1, 'single'], [2, 'pair'], [3, 'trio'], [4, 'trio'], [9, 'trio']])('%i photos -> %s', (n, v) => {
    expect(collageVariant(n)).toBe(v);
  });
  it('draws at most three and counts the rest for the +N mark', () => {
    expect(collageShown(2)).toEqual({ shown: 2, more: 0 });
    expect(collageShown(3)).toEqual({ shown: 3, more: 0 });
    expect(collageShown(7)).toEqual({ shown: 3, more: 4 });
  });
});

describe('isHighlight', () => {
  it('a photo, a note, links, a pin or a long run earns a card', () => {
    expect(isHighlight(entry('a', { photoCount: 1 }))).toBe(true);
    expect(isHighlight(entry('a', { hasNote: true }))).toBe(true);
    expect(isHighlight(entry('a', { hasLinks: true }))).toBe(true);
    expect(isHighlight(entry('a', { pinned: true }))).toBe(true);
    expect(isHighlight(entry('a', { durationMin: HIGHLIGHT_MIN_MINUTES }))).toBe(true);
  });
  it('a plain short entry does not', () => {
    expect(isHighlight(entry('a', { durationMin: HIGHLIGHT_MIN_MINUTES - 1 }))).toBe(false);
    expect(isHighlight(entry('a'))).toBe(false);
  });
});

describe('planRecapBlocks', () => {
  it('turns neighbouring plain entries into one run of mini cards between full cards', () => {
    const blocks = planRecapBlocks([
      entry('photo', { photoCount: 1 }),
      entry('coffee', { durationMin: 5 }),
      entry('walk', { durationMin: 8 }),
      entry('mail', { durationMin: 3 }),
      entry('deep', { hasNote: true }),
    ]);
    expect(blocks).toEqual([
      { kind: 'card', index: 0, wide: true },
      { kind: 'mini', indices: [1, 2, 3] },
      // Alone in its row, so it takes the full width.
      { kind: 'card', index: 4, wide: true },
    ]);
  });

  it('photo cards span the page; text cards share two columns', () => {
    const blocks = planRecapBlocks([entry('a', { photoCount: 2 }), entry('b', { hasNote: true }), entry('b2', { hasNote: true }), entry('c', { photoCount: 5 })]);
    expect(blocks.map(b => b.kind === 'card' && b.wide)).toEqual([true, false, false, true]);
  });

  it('the longest few timed entries are full cards even without a photo or note', () => {
    const blocks = planRecapBlocks([
      entry('a', { durationMin: 12 }),
      entry('b', { durationMin: 18 }),
      entry('c', { durationMin: 15 }),
      entry('d', { durationMin: 14 }),
      entry('e', { durationMin: 3 }),
    ]);
    const cards = blocks.flatMap(b => (b.kind === 'card' ? [b.index] : []));
    expect(cards).toEqual([1, 2, 3]);
    expect(blocks[0]).toEqual({ kind: 'mini', indices: [0] });
    expect(blocks[blocks.length - 1]).toEqual({ kind: 'mini', indices: [4] });
  });

  it('has no per-section cap: every highlight stays a full card and nothing is dropped', () => {
    const many = Array.from({ length: 12 }, (_, i) => entry(`n${i}`, { hasNote: true, durationMin: i }));
    const blocks = planRecapBlocks(many);
    expect(blocks.filter(b => b.kind === 'card')).toHaveLength(12);
    expect(blocks.some(b => b.kind === 'mini')).toBe(false);
  });

  it('every entry is in exactly one block', () => {
    const inputs = [entry('a'), entry('b', { photoCount: 1 }), entry('c'), entry('d'), entry('e', { pinned: true }), entry('f')];
    const seen = planRecapBlocks(inputs).flatMap(b => (b.kind === 'card' ? [b.index] : b.indices));
    expect(seen).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('a pinned entry is a full card; a lifted mini card becomes one too', () => {
    const blocks = planRecapBlocks([entry('edit', { pinned: true }), entry('other')]);
    expect(blocks[0]).toEqual({ kind: 'card', index: 0, wide: true });
    const lifted = planRecapBlocks([entry('quick'), entry('other')], new Set(['quick']));
    expect(lifted[0]).toEqual({ kind: 'card', index: 0, wide: true });
    expect(lifted[1]).toEqual({ kind: 'mini', indices: [1] });
  });

  it('an all-small day is a single run of mini cards', () => {
    expect(planRecapBlocks([entry('a'), entry('b', { durationMin: 2 })])).toEqual([{ kind: 'mini', indices: [0, 1] }]);
  });
});

describe('mini card details', () => {
  it('pick a stable outline and tape per id', () => {
    expect([0, 1, 2]).toContain(miniShapeFor('x'));
    expect(miniShapeFor('x')).toBe(miniShapeFor('x'));
    expect(miniHasTape('x')).toBe(miniHasTape('x'));
    const taped = Array.from({ length: 50 }, (_, i) => miniHasTape(`id-${i}`)).filter(Boolean).length;
    expect(taped).toBeGreaterThan(0);
    expect(taped).toBeLessThan(25);
  });
});

describe('tilt', () => {
  it('is deterministic per id, small, and level for text-heavy cards', () => {
    expect(tiltFor('moment-1')).toBe(tiltFor('moment-1'));
    for (const id of ['a', 'b', 'c', 'demo-moment-6', 'x'.repeat(40)]) {
      expect(Math.abs(tiltFor(id))).toBeLessThanOrEqual(2.5);
      expect(Math.abs(tapeTiltFor(id))).toBeLessThanOrEqual(6);
    }
    expect(tiltFor('moment-1', TEXT_HEAVY_CHARS + 1)).toBe(0);
  });
  it('varies across ids and picks a stable tape corner', () => {
    const tilts = new Set(Array.from({ length: 30 }, (_, i) => tiltFor(`id-${i}`)));
    expect(tilts.size).toBeGreaterThan(2);
    expect(tapeCornerFor('id-1')).toBe(tapeCornerFor('id-1'));
    expect(['left', 'right']).toContain(tapeCornerFor('id-2'));
  });
});

describe('formatMinutes / rulerHours', () => {
  it('formats short and long durations', () => {
    expect(formatMinutes(5)).toBe('5m');
    expect(formatMinutes(60)).toBe('1h');
    expect(formatMinutes(80)).toBe('1h 20m');
  });
  it('labels the first hour, then every third hour at least two hours later', () => {
    expect(rulerHours(7, 8)).toEqual(['07']);
    expect(rulerHours(7, 13)).toEqual(['07', '09', '12']);
    expect(rulerHours(9, 12)).toEqual(['09', '12']);
    // Never earlier than the first entry: 17:40 starts at 17, not 15.
    expect(rulerHours(17, 17)).toEqual(['17']);
    expect(rulerHours(17, 21)).toEqual(['17', '21']);
    expect(rulerHours(8, 13)).toEqual(['08', '12']);
  });
});

describe('text-heavy cards', () => {
  it('span the page so long titles and notes keep a readable column', () => {
    const blocks = planRecapBlocks([entry('long', { hasNote: true, textLength: TEXT_HEAVY_CHARS + 1 }), entry('short', { hasNote: true, textLength: 10 })]);
    expect(blocks).toEqual([
      { kind: 'card', index: 0, wide: true },
      { kind: 'card', index: 1, wide: true },
    ]);
  });
});

describe('half cards pair up', () => {
  it('a half card with no partner in its row spans the page (owner: "payment reconcile" wrapped next to empty space)', () => {
    const lone = planRecapBlocks([entry('payment', { durationMin: 104 })]);
    expect(lone).toEqual([{ kind: 'card', index: 0, wide: true }]);
  });

  it('two half cards share a row; a third one alone takes the next row', () => {
    const blocks = planRecapBlocks([
      entry('a', { hasNote: true }),
      entry('b', { hasNote: true }),
      entry('c', { hasNote: true }),
      entry('p', { photoCount: 1 }),
      entry('d', { hasNote: true }),
      entry('e', { hasNote: true }),
    ]);
    expect(blocks.map(b => b.kind === 'card' && b.wide)).toEqual([false, false, true, true, false, false]);
  });
});
