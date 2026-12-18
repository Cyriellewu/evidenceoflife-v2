import { readFileSync } from 'node:fs';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Toggle } from '@/components/ui/toggle';
import { PageHeader } from '@/components/ui/page-header';
import tailwindConfig from '../../tailwind.config';

// The owner-approved picker page is the design system (docs/design/journal-style.md,
// "Design system"). These pin its tokens, type roles and shared primitives.
const css = readFileSync('src/index.css', 'utf8');

function block(start: string, end: string): string {
  const a = css.indexOf(start);
  expect(a).toBeGreaterThan(-1);
  return css.slice(a, css.indexOf(end, a));
}
const tokenIn = (src: string, name: string) => src.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1].trim();

const LIGHT = {
  '--background': '41 47% 93%', // paper #F6F1E6
  '--foreground': '33 15% 15%', // ink   #2B2620
  '--muted-foreground': '34 10% 39%', // soft #6F665A
  '--border': '39 25% 80%', // faint #D9D0BF
  '--card': '42 68% 95%', // note #FBF6EA
  '--success': '147 32% 36%', // yes #3F7A5A
  '--destructive': '12 49% 44%', // no #A8503A
  '--dot-grid': '33 15% 15% / 0.13',
};
const DARK = {
  '--background': '36 10% 10%', // #1B1916
  '--foreground': '41 37% 88%', // #ECE5D6
  '--muted-foreground': '39 11% 61%', // #A69E8F
  '--border': '35 12% 20%', // #3A352E
  '--card': '38 12% 13%', // #24211C
  '--primary': '20 63% 69%', // hi #E2A07F
  '--success': '146 34% 65%', // #86C3A0
  '--destructive': '14 63% 70%', // #E39A83
  '--dot-grid': '41 37% 88% / 0.09',
};

describe('tokens resolve to the picker palette', () => {
  it('light :root', () => {
    const light = block('  :root {', '  /* ── Dark palette');
    for (const [k, v] of Object.entries(LIGHT)) expect(tokenIn(light, k), k).toBe(v);
  });
  it('dark, both the .dark class and the OS media query', () => {
    const media = block('    :root:not(.light) {', '\n    }\n');
    const cls = block('  .dark {', '\n  }\n');
    for (const src of [media, cls])
      for (const [k, v] of Object.entries(DARK)) expect(tokenIn(src, k), k).toBe(v);
  });
  it('globe pins stay gold', () => {
    expect(tokenIn(block('  :root {', '  /* ── Dark palette'), '--globe-pin')).toBe('38 92% 46%');
  });
});

describe('type roles', () => {
  it('headings are LXGW WenKai at regular weight with no negative tracking, zh included', () => {
    const rule = css.match(/\n {2}h1, h2, h3, h4, h5, h6 \{([^}]*)\}/)![1];
    expect(rule).toContain('"LXGW WenKai TC"');
    expect(rule).toMatch(/font-weight:\s*400/);
    expect(rule).toMatch(/letter-spacing:\s*0/);
    // The old zh rule forced bold Songti headings.
    expect(css).not.toMatch(/body\.lang-zh h1[^{]*\{[^}]*font-weight:\s*700/);
  });
  it('body stays serif with no tracking', () => {
    const body = css.match(/\n {2}body \{([^}]*)\}/)![1];
    expect(body).toContain('"Source Serif 4"');
    // Chinese glyphs come from WenKai (a loaded web font), not a system Songti/sans.
    expect(body).toMatch(/"Source Serif 4", "LXGW WenKai TC",/);
    expect(body).toMatch(/letter-spacing:\s*0/);
  });
  it('the type scale has no negative tracking', () => {
    const sizes = tailwindConfig.theme!.extend!.fontSize as Record<string, [string, { letterSpacing?: string }]>;
    for (const [, [, opts]] of Object.entries(sizes)) expect(opts.letterSpacing ?? '0').not.toMatch(/^-/);
  });
});

describe('shared primitives use the picker chrome', () => {
  it('button: WenKai pill at regular weight, ink fill for the main action, faint hairline for outline', () => {
    render(<><Button>Save</Button><Button variant="outline">Cancel</Button></>);
    const save = screen.getByRole('button', { name: 'Save' }).className;
    expect(save).toContain('font-handwriting');
    expect(save).toContain('rounded-full');
    expect(save).toContain('font-normal');
    expect(save).toContain('bg-foreground');
    expect(save).not.toMatch(/uppercase|backdrop-blur|font-medium/);
    const cancel = screen.getByRole('button', { name: 'Cancel' }).className;
    expect(cancel).toContain('border-border');
    expect(cancel).toContain('border-[1.5px]');
  });
  it('badge, tab, toggle and label are WenKai too', () => {
    render(
      <>
        <Badge>tag</Badge>
        <Tabs defaultValue="a"><TabsList><TabsTrigger value="a">A</TabsTrigger></TabsList></Tabs>
        <Toggle aria-label="t">T</Toggle>
        <Label>Name</Label>
      </>,
    );
    for (const el of [screen.getByText('tag'), screen.getByRole('tab'), screen.getByRole('button', { name: 't' }), screen.getByText('Name')])
      expect(el.className).toContain('font-handwriting');
  });
  it('page header: no all-caps eyebrow, WenKai title', () => {
    render(<PageHeader eyebrow="Today" title="Notes" />);
    expect(screen.getByText('Today').className).not.toContain('uppercase');
    expect(screen.getByText('Today').className).toContain('font-handwriting');
    expect(screen.getByRole('heading', { name: 'Notes' }).className).toContain('font-display');
  });
  it('shared surface classes have no backdrop blur', () => {
    for (const cls of ['glass-thin', 'glass', 'glass-thick']) {
      const body = css.match(new RegExp(`\\n\\s*\\.${cls}\\s*\\{([^}]*)\\}`))![1];
      expect(body).not.toContain('backdrop-filter');
    }
  });
});
