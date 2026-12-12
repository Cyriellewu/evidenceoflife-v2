import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Ratchet for the type scale (see theme.extend.fontSize in tailwind.config.ts).
// Arbitrary pixel sizes like `text-[13px]` are being migrated to the named scale
// (`text-caption`, `text-body`, ...). Future PRs LOWER this baseline as they
// migrate more files; it must never go up.
const BASELINE = 654;

const SRC = resolve(__dirname, '..');
const ARBITRARY_SIZE = /text-\[\d/g;

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return tsxFiles(full);
    return full.endsWith('.tsx') ? [full] : [];
  });
}

const count = (file: string) => (readFileSync(file, 'utf8').match(ARBITRARY_SIZE) ?? []).length;

describe('type scale guard', () => {
  it('does not add arbitrary text-[<number>] sizes', () => {
    const total = tsxFiles(SRC).reduce((sum, f) => sum + count(f), 0);
    expect(total).toBeLessThanOrEqual(BASELINE);
  });

  it('keeps SideNav on the named scale', () => {
    expect(count(join(SRC, 'components/SideNav.tsx'))).toBe(0);
  });
});
