import { describe, expect, it } from 'vitest';
import { DOODLE_PIN_PATHS, doodlePinIconOptions, doodlePinSvg } from '@/lib/doodlePin';
import { categoryPalette, parseHslTriplet, withAlpha } from '@/lib/accentPalette';

describe('doodle pin', () => {
  it('draws the hand-drawn pin paths in the given colour', () => {
    const svg = doodlePinSvg({ color: 'hsl(18 45% 55%)', variant: 1 });
    expect(svg).toContain('data-doodle-pin="true"');
    expect(svg).toContain(DOODLE_PIN_PATHS[1].body);
    expect(svg).toContain('stroke="hsl(18 45% 55%)"');
    expect(svg).not.toContain('<circle'); // not a round dot
  });

  it('anchors the tip on the point and grows when selected', () => {
    const small = doodlePinIconOptions({ color: 'red', width: 22 });
    const big = doodlePinIconOptions({ color: 'red', width: 28, selected: true });
    expect(small.className).toContain('map-doodle-pin');
    expect(small.iconAnchor[0]).toBe(11);
    expect(small.iconAnchor[1]).toBeGreaterThan(small.iconSize[1] - 3);
    expect(big.iconSize[0]).toBeGreaterThan(small.iconSize[0]);
    expect(big.html).toContain('<ellipse');
  });
});

describe('accent palette', () => {
  it('derives category colours from the accent, not a fixed palette', () => {
    const a = categoryPalette('18 45% 55%');
    const b = categoryPalette('210 60% 50%');
    expect(a.restaurant).not.toBe(b.restaurant);
    expect(new Set(Object.values(a)).size).toBe(Object.keys(a).length);
    expect(parseHslTriplet('210 60% 50%').h).toBe(210);
    // hues stay near the accent family
    const hue = (c: string) => Number(c.match(/hsl\((\d+)/)![1]);
    for (const c of Object.values(b)) expect(Math.abs(hue(c) - 210)).toBeLessThanOrEqual(40);
  });

  it('adds alpha to hsl strings', () => {
    expect(withAlpha('hsl(18 45% 55%)', 0.2)).toBe('hsl(18 45% 55% / 0.2)');
    expect(withAlpha('hsl(var(--primary))', 0.1)).toBe('hsl(var(--primary) / 0.1)');
  });
});
