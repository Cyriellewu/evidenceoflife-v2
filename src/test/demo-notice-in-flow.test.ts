import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Demo chrome must never sit over the UI. The desktop notice used to be a fixed
// pill centred at the top, covering page titles (Settings, Notes, Recap headings).
// It is now the same in-flow strip the phone uses.
const src = readFileSync(resolve(__dirname, '../pages/PublicDemo.tsx'), 'utf8');

describe('public demo notice', () => {
  it('is never a fixed overlay', () => {
    expect(src).not.toMatch(/className="fixed[^"]*"/);
  });

  it('shows one in-flow strip on every width', () => {
    const strips = src.match(/nav-demo-strip[^"]*"/g) ?? [];
    expect(strips).toHaveLength(1);
    expect(strips[0]).not.toContain('md:hidden');
  });

  it('keeps the app shell inside one viewport-high column', () => {
    expect(src).toContain('demo-frame relative flex h-screen flex-col overflow-hidden');
  });
});
