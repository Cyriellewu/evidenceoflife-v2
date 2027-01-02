import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cn } from '@/lib/utils';

// PM audit #35: headings use the type scale (text-title2/title3/headline/footnote),
// never a raw px size or negative tracking. Covers the files unified so far.
const FILES = [
  'src/components/views/DuesView.tsx',
  'src/components/views/HabitsView.tsx',
  'src/components/views/DayRouteSheet.tsx',
  'src/components/LocationMapPicker.tsx',
  'src/components/views/ICSImportManager.tsx',
  'src/components/DayDetail/DayDetailSheet.tsx',
  'src/components/FocusTimerOverlay.tsx',
  'src/pages/NotFound.tsx',
];

describe('heading recipes', () => {
  for (const file of FILES) {
    it(`${file}: no <h1–h3> with a raw px size, a raw Tailwind size or negative tracking`, () => {
      const headings = readFileSync(file, 'utf8').match(/<h[1-3][^>]*className="[^"]*"/g) ?? [];
      for (const h of headings) {
        expect(h).not.toMatch(/text-\[\d+px\]|tracking-\[-|\btext-(xs|sm|base|lg|xl|[2-9]xl)\b/);
      }
    });
  }

  it('HabitsView and DuesView numbers use the scale, not text-[Npx]', () => {
    for (const file of ['src/components/views/DuesView.tsx', 'src/components/views/HabitsView.tsx']) {
      expect(readFileSync(file, 'utf8')).not.toMatch(/text-\[(17|19|20|22|34)px\]/);
    }
  });

  it('cn keeps text-callout as a font size next to a text colour', () => {
    expect(cn('text-callout text-foreground')).toBe('text-callout text-foreground');
    expect(cn('text-callout', 'text-body')).toBe('text-body');
  });
});
