import { describe, expect, it } from 'vitest';
import {
  computeAxisStartMin,
  computeSessionContinuationMap,
  computeSessionGapRanges,
  parseHHMM,
  planElapsedFraction,
} from '@/components/views/planTimeline/planTimelineLayout';
import { getTimelineTheme } from '@/components/views/planTimeline/planTimelineTheme';
import type { TimeBlock } from '@/components/views/planTimeline/planTimelinePrimitives';
import type { Todo } from '@/hooks/useTodos';

const block = (over: Partial<TimeBlock> & { id: string }): TimeBlock => ({
  title: 't',
  startMin: 600,
  endMin: 660,
  type: 'plan',
  source: 'todo',
  ...over,
});

describe('parseHHMM', () => {
  it('parses valid times and rejects invalid ones', () => {
    expect(parseHHMM('9:05')).toBe(545);
    expect(parseHHMM('23:59')).toBe(1439);
    expect(parseHHMM('24:00')).toBeNull();
    expect(parseHHMM('12:60')).toBeNull();
    expect(parseHHMM('abc')).toBeNull();
  });
});

describe('computeAxisStartMin', () => {
  it('returns the wake minute unless a live tail starts before midnight', () => {
    expect(computeAxisStartMin([block({ id: 'a' })], 360, 180)).toBe(360);
    const tail = block({ id: 'tail-a', startMin: -60, continuedFromPrevDay: true });
    expect(computeAxisStartMin([tail], 360, 180)).toBe(-75);
  });

  it('caps the lead at axisLeadMin', () => {
    const tail = block({ id: 'tail-a', startMin: -500, continuedFromPrevDay: true });
    expect(computeAxisStartMin([tail], 360, 180)).toBe(-180);
  });
});

describe('computeSessionContinuationMap / computeSessionGapRanges', () => {
  it('links sessions of the same group across a gap', () => {
    const positioned = [
      { block: block({ id: 'b1', startMin: 600, endMin: 660, sessionGroupKey: 'g' }) },
      { block: block({ id: 'b2', startMin: 720, endMin: 780, sessionGroupKey: 'g' }) },
      { block: block({ id: 'b3', startMin: 800, endMin: 820 }) },
    ];
    const map = computeSessionContinuationMap(positioned, m => m, []);
    expect([...map.keys()]).toEqual(['b1']);
    expect(map.get('b1')).toEqual({ downHeight: 60, gapMin: 60, gapStartMin: 660, gapEndMin: 720 });
    expect(computeSessionGapRanges(map)).toEqual([{ startMin: 660, endMin: 720 }]);
  });

  it('chains same-title todos with different session keys', () => {
    const todos = [
      { id: '1', title: 'Tech Screen' },
      { id: '2', title: 'tech screen!' },
    ] as Todo[];
    const positioned = [
      { block: block({ id: 'x', startMin: 100, endMin: 130, sessionGroupKey: 'todo-session:1' }) },
      { block: block({ id: 'y', startMin: 200, endMin: 230, sessionGroupKey: 'todo-session:2' }) },
    ];
    expect(computeSessionContinuationMap(positioned, m => m, todos).get('x')?.gapMin).toBe(70);
  });
});

describe('getTimelineTheme', () => {
  it('switches values by mode', () => {
    expect(getTimelineTheme(true).timelineCanvasBg).toBe('hsl(240 5% 6%)');
    expect(getTimelineTheme(false).timelineCanvasBg).not.toBe('hsl(240 5% 6%)');
  });
});

describe('planElapsedFraction (plan frame fills once its time has come)', () => {
  const slot = { planStartMin: 630, planEndMin: 690 }; // 10:30–11:30
  it('is empty before the slot and on a future day', () => {
    expect(planElapsedFraction({ ...slot, viewingDate: '2026-04-08', today: '2026-04-08', nowMin: 600 })).toBe(0);
    expect(planElapsedFraction({ ...slot, viewingDate: '2026-04-09', today: '2026-04-08', nowMin: 24 * 60 })).toBe(0);
  });
  it('fills up to the now line while the slot is under way', () => {
    expect(planElapsedFraction({ ...slot, viewingDate: '2026-04-08', today: '2026-04-08', nowMin: 660 })).toBeCloseTo(0.5);
  });
  it('is full once the slot has passed today, or on any earlier day', () => {
    expect(planElapsedFraction({ ...slot, viewingDate: '2026-04-08', today: '2026-04-08', nowMin: 708 })).toBe(1);
    expect(planElapsedFraction({ ...slot, viewingDate: '2026-04-07', today: '2026-04-08', nowMin: 0 })).toBe(1);
  });
  it('handles a zero-length slot without dividing by zero', () => {
    expect(planElapsedFraction({ planStartMin: 630, planEndMin: 630, viewingDate: 'd', today: 'd', nowMin: 629 })).toBe(0);
    expect(planElapsedFraction({ planStartMin: 630, planEndMin: 630, viewingDate: 'd', today: 'd', nowMin: 630 })).toBe(1);
  });
});
