import { describe, expect, it } from 'vitest';
import {
  COMPACT_VISIBLE,
  HIGHLIGHT_MIN_MINUTES,
  MAX_CARDS_PER_SECTION,
  TEXT_HEAVY_CHARS,
  collageShown,
  collageVariant,
  foldCompactRun,
  formatMinutes,
  isHighlight,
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
  it('folds neighbouring small entries into one compact run between cards', () => {
    const blocks = planRecapBlocks([
      entry('photo', { photoCount: 1 }),
      entry('coffee', { durationMin: 5 }),
      entry('walk', { durationMin: 8 }),
      entry('mail', { durationMin: 3 }),
      entry('deep', { hasNote: true }),
    ]);
    expect(blocks).toEqual([
      { kind: 'card', index: 0, wide: true },
      { kind: 'compact', indices: [1, 2, 3] },
      { kind: 'card', index: 4, wide: false },
    ]);
  });

  it('photo cards span the page; text cards share two columns', () => {
    const blocks = planRecapBlocks([entry('a', { photoCount: 2 }), entry('b', { hasNote: true }), entry('c', { photoCount: 5 })]);
    expect(blocks.map(b => b.kind === 'card' && b.wide)).toEqual([true, false, true]);
  });

  it('the longest few timed entries are cards even without a photo or note', () => {
    const blocks = planRecapBlocks([
      entry('a', { durationMin: 12 }),
      entry('b', { durationMin: 18 }),
      entry('c', { durationMin: 15 }),
      entry('d', { durationMin: 14 }),
      entry('e', { durationMin: 3 }),
    ]);
    const cards = blocks.flatMap(b => (b.kind === 'card' ? [b.index] : []));
    expect(cards).toEqual([1, 2, 3]);
    expect(blocks[0]).toEqual({ kind: 'compact', indices: [0] });
    expect(blocks[blocks.length - 1]).toEqual({ kind: 'compact', indices: [4] });
  });

  it('keeps at most MAX_CARDS_PER_SECTION cards and folds the rest', () => {
    const many = Array.from({ length: MAX_CARDS_PER_SECTION + 3 }, (_, i) => entry(`n${i}`, { hasNote: true, durationMin: i }));
    const blocks = planRecapBlocks(many);
    expect(blocks.filter(b => b.kind === 'card')).toHaveLength(MAX_CARDS_PER_SECTION);
  });

  it('never drops a pinned entry (being edited, kept, merged) or one opened from the line', () => {
    const many = Array.from({ length: MAX_CARDS_PER_SECTION + 2 }, (_, i) => entry(`n${i}`, { photoCount: 1 }));
    many.push(entry('edit', { pinned: true }));
    const blocks = planRecapBlocks(many);
    expect(blocks.some(b => b.kind === 'card' && b.index === many.length - 1)).toBe(true);
    const opened = planRecapBlocks([entry('quick'), entry('other')], new Set(['quick']));
    expect(opened[0]).toEqual({ kind: 'card', index: 0, wide: false });
    expect(opened[1]).toEqual({ kind: 'compact', indices: [1] });
  });

  it('an all-small day is a single compact line', () => {
    expect(planRecapBlocks([entry('a'), entry('b', { durationMin: 2 })])).toEqual([{ kind: 'compact', indices: [0, 1] }]);
  });
});

describe('foldCompactRun', () => {
  const items = [1, 2, 3, 4, 5];
  it('shows three and hides the rest behind +N', () => {
    expect(foldCompactRun(items, false)).toEqual({ shown: [1, 2, 3], hidden: 2 });
    expect(COMPACT_VISIBLE).toBe(3);
  });
  it('shows everything when expanded or short', () => {
    expect(foldCompactRun(items, true)).toEqual({ shown: items, hidden: 0 });
    expect(foldCompactRun([1, 2], false)).toEqual({ shown: [1, 2], hidden: 0 });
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
  it('labels every third hour the section spans', () => {
    expect(rulerHours(7, 8)).toEqual(['06']);
    expect(rulerHours(7, 13)).toEqual(['06', '09', '12']);
    expect(rulerHours(17, 17)).toEqual(['15']);
  });
});

describe('text-heavy cards', () => {
  it('span the page so long titles and notes keep a readable column', () => {
    const blocks = planRecapBlocks([entry('long', { hasNote: true, textLength: TEXT_HEAVY_CHARS + 1 }), entry('short', { hasNote: true, textLength: 10 })]);
    expect(blocks).toEqual([
      { kind: 'card', index: 0, wide: true },
      { kind: 'card', index: 1, wide: false },
    ]);
  });
});
