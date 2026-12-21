import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

describe('Plan segment dividers', () => {
  it('use the headline step of the type scale, not subhead', () => {
    const src = readFileSync('src/components/views/PlanView.tsx', 'utf8');
    expect(src).toMatch(/<span className="text-headline text-foreground\/70">\{tLang\(`plan\.seg\.\$\{seg\.id\}`\)\}<\/span>/);
    expect(src).not.toMatch(/text-subhead font-semibold text-foreground\/70">\{seg\.label\}/);
  });
});
