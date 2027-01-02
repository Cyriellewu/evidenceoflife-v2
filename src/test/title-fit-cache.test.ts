import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { __resetTitleFitForTests, titleLineCount } from '@/lib/titleFit';

// jsdom has no canvas, so titleFit normally falls back to a per-character
// estimate. Install a fake 2D context to exercise the canvas path and count
// how often the font is parsed and text measured.
function installFakeCanvas() {
  const stats = { fontSets: 0, measures: 0 };
  let font = '';
  const fake = {
    get font() { return font; },
    set font(v: string) { stats.fontSets += 1; font = v; },
    measureText(text: string) {
      stats.measures += 1;
      const px = Number(/(\d+)px/.exec(font)?.[1] ?? 10);
      let w = 0;
      for (const ch of text) w += /[\u2E80-\u9FFF]/.test(ch) ? px : px * 0.55;
      return { width: w } as TextMetrics;
    },
  };
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 Chrome');
  const realCreate = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string, opts?: ElementCreationOptions) => {
    const el = realCreate(tag, opts);
    if (tag === 'canvas') (el as HTMLCanvasElement).getContext = (() => fake) as unknown as HTMLCanvasElement['getContext'];
    return el;
  }) as typeof document.createElement);
  return stats;
}

const TITLES = [
  'Morning reset',
  'Long walk along the river with the whole group',
  '今天和平台团队做了很长的集成面试复盘',
  'Montgomery-Featherstonehaugh',
  'Call home',
];

describe('titleFit width cache', () => {
  beforeEach(() => __resetTitleFitForTests());
  afterEach(() => { vi.restoreAllMocks(); __resetTitleFitForTests(); });

  it('gives the same line counts as measuring from scratch every time', () => {
    installFakeCanvas();
    const cases: Array<[string, number, number, number]> = [];
    for (const t of TITLES) for (const w of [40, 100, 180, 320]) for (const px of [13, 15]) cases.push([t, w, px, w > 100 ? 20 : 0]);
    const fresh = cases.map(([t, w, px, indent]) => { __resetTitleFitForTests(); return titleLineCount(t, w, px, indent); });
    __resetTitleFitForTests();
    const cachedOnce = cases.map(([t, w, px, indent]) => titleLineCount(t, w, px, indent));
    const cachedTwice = cases.map(([t, w, px, indent]) => titleLineCount(t, w, px, indent));
    expect(cachedOnce).toEqual(fresh);
    expect(cachedTwice).toEqual(fresh);
  });

  it('parses the font once per size and never re-measures a string it has seen', () => {
    const stats = installFakeCanvas();
    titleLineCount(TITLES[1], 100, 15);
    const first = { ...stats };
    expect(first.fontSets).toBe(1);
    titleLineCount(TITLES[1], 100, 15);
    expect(stats.measures).toBe(first.measures);
    expect(stats.fontSets).toBe(1);
    titleLineCount(TITLES[1], 100, 13);
    expect(stats.fontSets).toBe(2);
  });
});
