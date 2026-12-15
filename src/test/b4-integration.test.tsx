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
