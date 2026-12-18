import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import config from '../../tailwind.config';

const root = resolve(__dirname, '../..');
const html = readFileSync(resolve(root, 'index.html'), 'utf8');
const css = readFileSync(resolve(root, 'src/index.css'), 'utf8');
const nav = ['components/SideNav.tsx', 'components/MobileNavChrome.tsx']
  .map((f) => readFileSync(resolve(root, 'src', f), 'utf8'));

describe('handwriting font stack', () => {
  const ff = (config.theme?.extend as { fontFamily: Record<string, string[]> }).fontFamily;

  it('puts LXGW WenKai TC first and does not use Gaegu', () => {
    expect(ff.handwriting[0]).toBe('"LXGW WenKai TC"');
    expect(ff.handwriting.join(',')).not.toContain('Gaegu');
    expect(ff.handwriting.at(-1)).toBe('cursive');
  });

  it('body and serif: Latin in Source Serif 4, Chinese in LXGW WenKai (loaded on every device), logo unchanged', () => {
    // Owner: Chinese should look like the picker page (WenKai). Songti SC only
    // exists on Apple devices, so elsewhere Chinese body text fell back to a
    // system sans; WenKai is a web font and covers the CJK glyphs everywhere.
    const body = ['"Source Serif 4"', '"LXGW WenKai TC"', 'Kaiti SC', 'Songti SC', 'Noto Serif SC', 'Georgia', 'serif'];
    expect(ff.sans).toEqual(body);
    expect(ff.serif).toEqual(body);
    expect(css).toContain(
      '.font-brand {\n    font-family: "Nanum Pen Script", "Source Serif 4", "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", cursive;',
    );
    // Display/page titles are chrome now (picker-page design system): WenKai.
    expect(css).toContain('.font-display {\n    font-family: "LXGW WenKai TC"');
  });

  it('index.html loads LXGW WenKai TC with display=swap, no Gaegu, with preconnect', () => {
    const link = html.match(/<link href="(https:\/\/fonts\.googleapis\.com\/css2[^"]+)"/)![1];
    expect(link).toContain('family=LXGW+WenKai+TC:wght@400;700');
    expect(link).toContain('display=swap');
    expect(html).not.toContain('Gaegu');
    expect(html).toContain('rel="preconnect" href="https://fonts.googleapis.com"');
  });

  it('nav labels are chrome, so they use the handwriting face (picker-page design system), never the brand font', () => {
    // Labels render through NavLabel; SideNav and MobileNavChrome only add size/colour classes.
    const sources = [...nav, readFileSync(resolve(root, 'src/components/NavLabel.tsx'), 'utf8')];
    const labels = sources.flatMap((src) => src.split('\n').filter((l) => l.includes('data-testid="nav-label"')));
    expect(labels.length).toBeGreaterThan(0);
    for (const l of labels) expect(l).not.toContain('font-brand');
    // NavLabel owns the face; SideNav and MobileNavChrome only add size/colour.
    expect(labels.some((l) => l.includes('font-handwriting'))).toBe(true);
    for (const src of nav) expect(src).not.toContain('font-handwriting');
  });
});
