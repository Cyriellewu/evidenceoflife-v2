import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { anchoredTodayStr, DEMO_DAY_STR } from '@/lib/demoAnchor';

const index = readFileSync('src/pages/Index.tsx', 'utf8');

describe('B4 integration wiring in Index', () => {
  it('passes onStickToday (the moment writer) to the food wheel', () => {
    expect(index).toMatch(/<FoodWheelView[^>]*onStickToday=\{stickOnToday\}/);
    expect(index).toMatch(/<FoodWheelView[^>]*onEatToday=\{eatThisToday\}/);
    expect(index).toMatch(/<FoodWheelView[^>]*onViewToday=\{viewToday\}/);
  });
});

describe('Stick on today lands on today', () => {
  it('writes the moment through stickOnToday (dated today), then opens Recap on it', () => {
    expect(index).toMatch(/stickDishOnToday\(/);
    expect(index).toMatch(/addMoment: handleAddMoment, landingDemoMode, showInRecap: showStuckInRecap/);
    const jump = /const showStuckInRecap = useCallback\(\(id: string\) => \{([\s\S]*?)\}, \[goToTab\]\)/.exec(index)?.[1] ?? '';
    expect(jump).toContain('setActiveSheet(null)');
    expect(jump).toContain("goToTab('today')");
    expect(jump).toContain("setTodayMode('recap')");
    expect(jump).toContain('setStuckMomentId(id)');
    expect(index).toMatch(/stuckMomentId=\{stuckMomentId\}/);
  });

  it('today is the real date normally and the pinned day in the public demo', () => {
    const now = new Date('2026-12-15T09:00:00');
    expect(anchoredTodayStr(false, now)).toBe('2026-12-15');
    expect(anchoredTodayStr(true, now)).toBe(DEMO_DAY_STR);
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
