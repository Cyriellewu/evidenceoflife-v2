import { describe, expect, it } from 'vitest';
import { fitTitlesInColumns, titleLineCount, wholeLinesPx } from '@/lib/titleFit';
import { fitColumns } from '@/components/Calendar/blockFit';

describe('titleLineCount (pm audit #6: blocks grow to their title)', () => {
  it('one line when the title fits, more as the box narrows', () => {
    expect(titleLineCount('Morning reset', 300, 15)).toBe(1);
    expect(titleLineCount('Long walk along the river with the whole group', 100, 15)).toBeGreaterThanOrEqual(4);
  });
  it('wraps CJK at any character and breaks an over-long word', () => {
    expect(titleLineCount('今天和平台团队做了很长的集成面试复盘', 100, 15)).toBeGreaterThanOrEqual(3);
    expect(titleLineCount('Montgomery-Featherstonehaugh', 50, 15)).toBeGreaterThanOrEqual(4);
  });
  it('an inline icon before the title can push it onto more lines', () => {
    expect(titleLineCount('Walked past', 100, 15, 60)).toBeGreaterThan(titleLineCount('Walked past', 100, 15));
  });
  it('a lane narrower than one character still finishes (it froze a ~800px window)', () => {
    expect(titleLineCount('今天和平台', 10, 15)).toBeGreaterThanOrEqual(5);
    expect(titleLineCount('Call home', 4, 15)).toBeGreaterThanOrEqual(2);
  });
  it('wholeLinesPx keeps whole lines only', () => {
    expect(wholeLinesPx(50, 19)).toBe(38);
    expect(wholeLinesPx(5, 19)).toBe(19);
  });
});

type Ev = { id: string; startHour: number; startMinute: number; durationMinutes: number };
// Minimal packer (first free column, one group) for the layout tests.
const pack = (events: Ev[], minutesOf: (e: Ev) => number) => {
  const sorted = [...events].sort((a, b) => a.startHour * 60 + a.startMinute - (b.startHour * 60 + b.startMinute));
  const ends: number[] = [];
  const cols = sorted.map(e => {
    const s = e.startHour * 60 + e.startMinute;
    let c = ends.findIndex(end => end <= s);
    if (c < 0) { c = ends.length; ends.push(0); }
    ends[c] = s + minutesOf(e);
    return c;
  });
  return sorted.map((event, i) => ({ event, col: cols[i], totalCols: ends.length }));
};

describe('fitColumns', () => {
  it('without a measured width, blocks keep their time-based height', () => {
    const out = fitColumns([{ id: 'a', startHour: 9, startMinute: 0, durationMinutes: 60 }], pack, () => 500, 0, 72);
    expect(out[0].heightPx).toBe(72);
  });
  it('a lone short block grows to the height its title needs', () => {
    const out = fitColumns([{ id: 'a', startHour: 9, startMinute: 0, durationMinutes: 15 }], pack, () => 90, 300, 72);
    expect(out[0].heightPx).toBe(90);
  });
  it('growth that would add a column only fills the free space, never the next block', () => {
    const events = [
      { id: 'a', startHour: 9, startMinute: 0, durationMinutes: 30 },
      { id: 'b', startHour: 9, startMinute: 40, durationMinutes: 30 },
    ];
    const out = fitColumns(events, pack, e => (e.id === 'a' ? 200 : 0), 300, 72);
    expect(out.every(p => p.totalCols === 1)).toBe(true);
    const a = out.find(p => p.event.id === 'a')!;
    expect(a.heightPx).toBeLessThanOrEqual(40 / 60 * 72);
  });
});

describe('fitTitlesInColumns', () => {
  it('reserves growth when it adds no column', () => {
    const { grownPx } = fitTitlesInColumns(
      () => [{ id: 'a', col: 0, cols: 1, topPx: 0, needPx: 80 }],
      p => p,
    );
    expect(grownPx.get('a')).toBe(80);
  });
});
