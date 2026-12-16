import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { SideNav } from '@/components/SideNav';
import { WeekDateBar } from '@/components/WeekDateBar';

vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));

function renderExpanded(variant?: 'panel') {
  const props = { activeTab: 'today', onTabChange: vi.fn(), variant } as unknown as Parameters<typeof SideNav>[0];
  const utils = render(<MemoryRouter><SideNav {...props} /></MemoryRouter>);
  if (!variant) fireEvent.click(screen.getByTitle('Expand sidebar'));
  return utils;
}

describe('expanded desktop sidebar', () => {
  it('every row is one size: 44px tall, same label size, same 22px icon, in both groups', () => {
    renderExpanded();
    const labels = screen.getAllByTestId('nav-label');
    expect(labels.length).toBeGreaterThanOrEqual(8); // 3 tabs + 4 sheets + profile
    for (const l of labels) {
      expect(l.className).toContain('text-title3');
      const b = l.closest('button')!;
      expect(b.className).toContain('h-11');
      expect(b.querySelector('svg, img')).not.toBeNull();
    }
    const icons = Array.from(document.querySelectorAll('nav [data-testid^="doodle-icon-"]'));
    expect(icons.length).toBe(7);
    for (const s of icons) expect(s.getAttribute('width')).toBe('22');
  });

  it('has no hint lines, no group headings and exactly one rule between the two groups', () => {
    renderExpanded();
    expect(screen.queryByText('Lists & things to remember')).toBeNull();
    expect(screen.queryByText('sidenav.dailyLoop')).toBeNull();
    expect(screen.queryByText('sidenav.more')).toBeNull();
    expect(document.querySelectorAll('nav [data-testid="doodle-rule"]')).toHaveLength(1);
  });

  it('icons share one muted colour; only the selected one is primary', () => {
    renderExpanded();
    const icons = Array.from(document.querySelectorAll('nav [data-testid^="doodle-icon-"]'));
    const primary = icons.filter((s) => s.getAttribute('class')!.includes('text-primary'));
    expect(primary).toHaveLength(1);
    for (const s of icons) {
      if (!primary.includes(s)) expect(s.getAttribute('class')).toContain('text-foreground/70');
      expect(s.getAttribute('style') ?? '').not.toContain('nav-tint');
    }
  });

  it('labels use the app body font (Source Serif 4, like the Plan section headers), not the handwriting font', () => {
    renderExpanded();
    for (const l of screen.getAllByTestId('nav-label')) {
      expect(l.className).not.toContain('font-handwriting');
      expect(l.className).not.toContain('font-brand');
    }
    // The wordmark keeps the brand font.
    expect(screen.getByTestId('sidenav-wordmark').className).toContain('font-brand');
  });

  it('marks only the active tab with a soft fill at regular weight (no bold label, no thicker stroke), never an underline', () => {
    renderExpanded();
    const today = screen.getAllByTestId('nav-label')[0].closest('button')!;
    expect(today.getAttribute('aria-current')).toBe('page');
    expect(today.className).toContain('bg-primary/10');
    expect(today.className).toContain('h-11');
    expect(today.className).not.toMatch(/border|ring|outline/);
    expect(document.querySelectorAll('nav [data-testid="doodle-underline"]')).toHaveLength(0);
    for (const l of screen.getAllByTestId('nav-label')) {
      expect(l.className).not.toContain('font-semibold');
      const b = l.closest('button')!;
      expect(b.querySelector('svg')?.getAttribute('stroke-width') ?? '1.85').toBe('1.85');
      if (b !== today) {
        expect(b.getAttribute('aria-current')).not.toBe('page');
        expect(b.className).not.toContain('bg-primary/10');
      }
    }
  });

  it('uses the same sizes in the panel variant as in the rail', () => {
    renderExpanded('panel');
    for (const l of screen.getAllByTestId('nav-label')) expect(l.className).toContain('text-title3');
  });
});

describe('week strip desktop sizes', () => {
  it('enlarges weekday names and dates at md+ and keeps phone sizes', () => {
    render(<WeekDateBar selectedDate={new Date(2026, 3, 10)} todayDate={new Date(2026, 3, 8)} onDateSelect={() => {}} />);
    const weekday = screen.getByText('Mon');
    expect(weekday.className).toContain('text-caption');
    expect(weekday.className).toContain('md:text-footnote');
    expect(weekday.className).toContain('md:text-muted-foreground');
    const date = screen.getByText('9');
    expect(date.className).toContain('text-subhead');
    expect(date.className).toContain('md:text-body');
    expect(date.className).toContain('md:text-foreground/80');
  });
});

// WCAG AA contrast for the tokens used by the sidebar headings (muted-foreground on surface-contrast).
function lum([h, s, l]: number[]) {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l / 100 - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)));
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(0) + 0.7152 * f(8) + 0.0722 * f(4);
}
const css = readFileSync(resolve(__dirname, '../index.css'), 'utf8');
function token(name: string, last: boolean) {
  const all = [...css.matchAll(new RegExp(`--${name}:\\s*([\\d.]+)\\s+([\\d.]+)%\\s+([\\d.]+)%`, 'g'))];
  const m = last ? all[all.length - 1] : all[0];
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}
const ratio = (a: number[], b: number[]) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe('sidebar contrast tokens (AA)', () => {
  it.each([
    ['light', false],
    ['dark', true],
  ])('muted-foreground and foreground pass 4.5:1 on surface-contrast in %s', (_n, dark) => {
    const bg = token('surface-contrast', dark);
    expect(ratio(token('muted-foreground', dark), bg)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(token('foreground', dark), bg)).toBeGreaterThanOrEqual(4.5);
  });
});
