import { describe, expect, it } from 'vitest';
import { INITIAL_HEADER_STATE, nextHeaderState, type HeaderScrollState } from '@/components/Calendar/useHeaderHideOnScroll';

/** Feed a list of scrollTop values, return the state after each. */
function run(tops: number[], start: HeaderScrollState = INITIAL_HEADER_STATE) {
  let st = start;
  let prev = 0;
  return tops.map((t) => { st = nextHeaderState(st, prev, t); prev = t; return st; });
}

describe('nextHeaderState', () => {
  it('stays shown for small downward drift, hides once 12px accumulates', () => {
    const r = run([4, 8, 11, 13, 20]);
    expect(r.slice(0, 3).every(s => !s.hidden)).toBe(true);
    expect(r[3].hidden).toBe(true);
    expect(r[4].hidden).toBe(true);
  });

  it('any upward scroll of a few px shows it again', () => {
    const r = run([5, 30, 60, 58, 55]);
    expect(r[2].hidden).toBe(true);
    expect(r[3].hidden).toBe(true); // 2px up: not yet
    expect(r[4].hidden).toBe(false); // 5px up
  });

  it('a change of direction restarts the accumulator, so jitter never flips it', () => {
    const r = run([8, 6, 14, 12, 20, 19, 27]);
    // Never 12px in one direction without interruption.
    expect(r.every(s => !s.hidden)).toBe(true);
  });

  it('is always shown at the top, including overscroll bounce', () => {
    const hiddenState = { hidden: true, acc: 40 };
    expect(nextHeaderState(hiddenState, 50, 0).hidden).toBe(false);
    expect(nextHeaderState(hiddenState, 5, -20).hidden).toBe(false);
  });

  it('hiding then showing then hiding again is deterministic', () => {
    const r = run([20, 40, 36, 60, 80]);
    expect(r.map(s => s.hidden)).toEqual([true, true, false, true, true]);
  });
});
