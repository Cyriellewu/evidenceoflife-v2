import { describe, expect, it } from 'vitest';
import { contrastRatio, foregroundFor, foregroundHslFor, hexToHsl, hslToHex, normalizeHex } from '@/lib/accentColor';

describe('hexToHsl / hslToHex', () => {
  it('converts primaries and greys', () => {
    expect(hexToHsl('#ff0000')).toBe('0 100% 50%');
    expect(hexToHsl('#00ff00')).toBe('120 100% 50%');
    expect(hexToHsl('#0000ff')).toBe('240 100% 50%');
    expect(hexToHsl('#ffffff')).toBe('0 0% 100%');
    expect(hexToHsl('#000000')).toBe('0 0% 0%');
    expect(hexToHsl('#808080')).toBe('0 0% 50%');
  });

  it('converts a mid colour', () => {
    expect(hexToHsl('#c9805f')).toBe('19 50% 58%');
  });

  it('round-trips within rounding error', () => {
    expect(hslToHex('0 100% 50%')).toBe('#ff0000');
    expect(hslToHex('240 100% 50%')).toBe('#0000ff');
    const back = hslToHex(hexToHsl('#3a7bd5'));
    expect(contrastRatio('#3a7bd5', back)).toBeGreaterThan(1);
    expect(Math.abs(parseInt(back.slice(1, 3), 16) - 0x3a)).toBeLessThan(4);
  });

  it('normalizes hex input', () => {
    expect(normalizeHex('ABC')).toBe('#aabbcc');
    expect(normalizeHex('#AABBCC')).toBe('#aabbcc');
    expect(normalizeHex('nope')).toBeNull();
  });
});

describe('foreground contrast', () => {
  it('picks black on light and white on dark', () => {
    expect(foregroundFor('#ffffff')).toBe('black');
    expect(foregroundFor('#ffeb3b')).toBe('black');
    expect(foregroundFor('#000000')).toBe('white');
    expect(foregroundFor('#1a237e')).toBe('white');
    expect(foregroundHslFor('#ffffff')).toBe('0 0% 0%');
    expect(foregroundHslFor('#000000')).toBe('0 0% 100%');
  });

  it('is at least 4.5:1 for every colour on a coarse RGB grid', () => {
    const steps = [0, 51, 102, 128, 153, 204, 255];
    for (const r of steps) for (const g of steps) for (const b of steps) {
      const hex = '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
      const fg = foregroundFor(hex) === 'black' ? '#000000' : '#ffffff';
      expect(contrastRatio(hex, fg)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
