import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

// Special Elite (OFL typewriter) is loaded only for the exported postcard canvas.
// The app text font is Source Serif 4 (plus Caveat for photo captions only). Displayed times, durations and percentages use it with
// tabular-nums instead of the system monospace, so they do not look like a different app.

const ROOT = process.cwd();
const SRC = join(ROOT, 'src');
const ALLOWED_FILES = new Set([['src', 'components', 'ui', 'chart.tsx'].join('/')]);

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (full.endsWith('.tsx')) out.push(full);
  }
  return out;
}

describe('font consistency', () => {
  it('does not use font-mono in components (keyboard hints and the chart primitive excepted)', () => {
    const offenders: string[] = [];
    for (const file of walk(SRC)) {
      const rel = relative(ROOT, file).split(sep).join('/');
      if (ALLOWED_FILES.has(rel)) continue;
      readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        if (line.includes('font-mono') && !line.includes('<kbd')) offenders.push(`${rel}:${i + 1}`);
      });
    }
    expect(offenders).toEqual([]);
  });

  it('index.html loads only the font families the app uses', () => {
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    const url = html.match(/https:\/\/fonts\.googleapis\.com\/css2\?[^"']+/)?.[0] ?? '';
    const families = [...url.matchAll(/family=([^:&]+)/g)].map(m => decodeURIComponent(m[1].replace(/\+/g, ' ')));
    expect(families.sort()).toEqual(['Caveat', 'LXGW WenKai TC', 'Nanum Pen Script', 'Source Serif 4', 'Special Elite']);
  });
});
