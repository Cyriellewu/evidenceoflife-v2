import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DUR, EASE_EXIT, EASE_PRESS, EASE_STANDARD } from '@/lib/motion';

const css = readFileSync('src/styles/tokens.css', 'utf8');
const rootVar = (name: string) => css.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1].trim();

describe('motion tokens', () => {
  it('keeps src/lib/motion.ts in step with tokens.css', () => {
    expect(rootVar('ease-standard')).toBe(EASE_STANDARD);
    expect(rootVar('ease-exit')).toBe(EASE_EXIT);
    expect(rootVar('ease-press')).toBe(EASE_PRESS);
    expect(rootVar('dur-press')).toBe(`${DUR.press}ms`);
    expect(rootVar('dur-micro')).toBe(`${DUR.micro}ms`);
    expect(rootVar('dur-small')).toBe(`${DUR.small}ms`);
    expect(rootVar('dur-medium')).toBe(`${DUR.medium}ms`);
    expect(rootVar('dur-sheet')).toBe(`${DUR.sheet}ms`);
    expect(rootVar('dur-sheet-close')).toBe(`${DUR.sheetClose}ms`);
  });

  it('shortens movement to a 120ms fade under reduced motion', () => {
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toMatch(/--dur-medium:\s*120ms/);
    expect(reduced).toMatch(/--dur-sheet:\s*120ms/);
  });

  it('is exposed to Tailwind as ease-standard / duration-medium', () => {
    const tw = readFileSync('tailwind.config.ts', 'utf8');
    expect(tw).toContain('standard: "var(--ease-standard)"');
    expect(tw).toContain('medium: "var(--dur-medium)"');
  });
});
