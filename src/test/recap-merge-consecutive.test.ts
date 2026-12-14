import { describe, expect, it } from 'vitest';
import { groupConsecutiveSameTitle, summarizeRecapSegments } from '@/components/views/today/todayHelpers';

type Row = { id: string; title: string; kind?: string; outline?: boolean };
const opts = {
  title: (r: Row) => r.title,
  kind: (r: Row) => r.kind ?? 'moment',
  canMerge: (r: Row) => !r.outline,
};
const ids = (groups: Row[][]) => groups.map(g => g.map(r => r.id).join('+'));

describe('groupConsecutiveSameTitle', () => {
  it('merges two in a row', () => {
    const g = groupConsecutiveSameTitle([{ id: 'a', title: 'Writing' }, { id: 'b', title: 'writing ' }], opts);
    expect(ids(g)).toEqual(['a+b']);
  });

  it('merges three in a row, comparing only the head before " · "', () => {
    const g = groupConsecutiveSameTitle(
      [{ id: 'a', title: 'Writing' }, { id: 'b', title: 'Writing · draft' }, { id: 'c', title: 'WRITING' }],
      opts,
    );
    expect(ids(g)).toEqual(['a+b+c']);
  });

  it('does not merge across a different item in between', () => {
    const g = groupConsecutiveSameTitle(
      [{ id: 'a', title: 'Writing' }, { id: 'gap', title: 'Lunch' }, { id: 'b', title: 'Writing' }],
      opts,
    );
    expect(ids(g)).toEqual(['a', 'gap', 'b']);
  });

  it('does not merge different titles, kinds, outlines or empty titles', () => {
    const g = groupConsecutiveSameTitle(
      [
        { id: 'a', title: 'Writing' },
        { id: 'b', title: 'Reading' },
        { id: 'c', title: 'Reading', kind: 'todo' },
        { id: 'd', title: 'Reading', kind: 'todo', outline: true },
        { id: 'e', title: '' },
        { id: 'f', title: '' },
      ],
      opts,
    );
    expect(ids(g)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  });
});

describe('summarizeRecapSegments', () => {
  it('spans first start to last end, sums time, and keeps every photo, tag and note', () => {
    const s = summarizeRecapSegments([
      { start: new Date('2026-06-10T09:00:00'), end: new Date('2026-06-10T09:30:00'), seconds: 1800, photos: ['p1', 'p2'], tags: ['work'], notes: ['first'] },
      { start: new Date('2026-06-10T09:30:00'), end: new Date('2026-06-10T10:00:00'), seconds: 0, photos: ['p2', 'p3'], tags: ['work', 'deep'], notes: [' ', 'second'] },
    ]);
    expect(s.count).toBe(2);
    expect(s.start.toISOString()).toBe(new Date('2026-06-10T09:00:00').toISOString());
    expect(s.end?.toISOString()).toBe(new Date('2026-06-10T10:00:00').toISOString());
    expect(s.seconds).toBe(3600);
    expect(s.photos).toEqual(['p1', 'p2', 'p3']);
    expect(s.tags).toEqual(['work', 'deep']);
    expect(s.notes).toEqual(['first', 'second']);
  });
});
