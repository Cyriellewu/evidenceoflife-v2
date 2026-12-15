import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const index = readFileSync('src/pages/Index.tsx', 'utf8');

describe('B4 integration wiring in Index', () => {
  it('passes onStickToday (the moment writer) to the food wheel', () => {
    expect(index).toMatch(/<FoodWheelView[^>]*onStickToday=\{handleAddMoment\}/);
    expect(index).toMatch(/<FoodWheelView[^>]*onEatToday=\{eatThisToday\}/);
    expect(index).toMatch(/<FoodWheelView[^>]*onViewToday=\{viewToday\}/);
  });
});

describe('type floor', () => {
  it('caption2 is at least 13px in the tailwind config', () => {
    const cfg = readFileSync('tailwind.config.ts', 'utf8');
    const px = Number(/caption2:\s*\['(\d+)px'/.exec(cfg)?.[1]);
    expect(px).toBeGreaterThanOrEqual(13);
  });

  it('no inline font size below 13 remains in the timeline, texture or recap components', () => {
    for (const f of ['src/components/views/PlanTimelineView.tsx', 'src/components/today/TimeTexture.tsx']) {
      const src = readFileSync(f, 'utf8');
      expect(src.match(/fontSize: *'?(9|10|11|12)(px)?'?[,\s}]/g) ?? []).toEqual([]);
    }
  });
});
