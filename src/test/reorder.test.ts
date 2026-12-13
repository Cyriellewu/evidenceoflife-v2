import { describe, expect, it } from 'vitest';
import { moveBetween, moveItem, placeNote } from '@/lib/reorder';

describe('moveItem', () => {
  const list = ['a', 'b', 'c', 'd'];
  it('moves forward and backward without mutating the input', () => {
    expect(moveItem(list, 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveItem(list, 3, 0)).toEqual(['d', 'a', 'b', 'c']);
    expect(list).toEqual(['a', 'b', 'c', 'd']);
  });
  it('returns the same list for no-op and out-of-range moves', () => {
    expect(moveItem(list, 1, 1)).toBe(list);
    expect(moveItem(list, -1, 2)).toBe(list);
    expect(moveItem(list, 1, 9)).toBe(list);
    expect(moveItem([], 0, 0)).toEqual([]);
  });
});

describe('moveBetween', () => {
  it('moves an item into another list at an index', () => {
    const src = ['a', 'b', 'c'];
    const dst = ['x', 'y'];
    expect(moveBetween(src, dst, 1, 1)).toEqual({ source: ['a', 'c'], target: ['x', 'b', 'y'] });
    expect(src).toEqual(['a', 'b', 'c']);
    expect(dst).toEqual(['x', 'y']);
  });
  it('clamps the index, so Infinity appends and negatives prepend', () => {
    expect(moveBetween(['a'], ['x'], 0, Infinity).target).toEqual(['x', 'a']);
    expect(moveBetween(['a'], ['x'], 0, -4).target).toEqual(['a', 'x']);
  });
  it('works into an empty list and ignores a bad source index', () => {
    expect(moveBetween(['a'], [], 0, 0)).toEqual({ source: [], target: ['a'] });
    const src = ['a'];
    const dst = ['x'];
    const res = moveBetween(src, dst, 5, 0);
    expect(res.source).toBe(src);
    expect(res.target).toBe(dst);
  });
});

describe('placeNote', () => {
  type N = { id: string; category: string };
  const n = (id: string, category: string): N => ({ id, category });
  const items = [n('a', 'x'), n('b', 'y'), n('c', 'x'), n('d', 'y'), n('e', 'x')];
  const ids = (list: N[]) => list.map(i => i.id).join('');

  it('reorders within a category before or after an anchor', () => {
    expect(ids(placeNote(items, 'a', 'x', { after: 'c' }))).toBe('bcade');
    expect(ids(placeNote(items, 'e', 'x', { before: 'a' }))).toBe('eabcd');
  });
  it('moves to another category next to an anchor and re-labels it', () => {
    const next = placeNote(items, 'a', 'y', { before: 'd' });
    expect(ids(next)).toBe('bcade');
    expect(next.find(i => i.id === 'a')?.category).toBe('y');
    expect(next.filter(i => i.category === 'y').map(i => i.id)).toEqual(['b', 'a', 'd']);
    expect(items[0].category).toBe('x');
  });
  it('appends after the last note of the category when there is no anchor', () => {
    const next = placeNote(items, 'a', 'y', null);
    expect(next.filter(i => i.category === 'y').map(i => i.id)).toEqual(['b', 'd', 'a']);
    expect(ids(next)).toBe('bcdae');
  });
  it('puts the note at the end when the target category is empty', () => {
    const next = placeNote(items, 'a', 'z', null);
    expect(ids(next)).toBe('bcdea');
    expect(next[4].category).toBe('z');
  });
  it('falls back to appending for an unknown anchor', () => {
    expect(ids(placeNote(items, 'a', 'y', { before: 'nope' }))).toBe('bcdae');
  });
  it('returns the same list for no-ops and unknown ids', () => {
    expect(placeNote(items, 'a', 'x', { before: 'a' })).toBe(items);
    expect(ids(placeNote(items, 'a', 'x', { before: 'b' }))).toBe('abcde');
    expect(placeNote(items, 'missing', 'x', null)).toBe(items);
    expect(placeNote([], 'a', 'x', null)).toEqual([]);
  });
});
