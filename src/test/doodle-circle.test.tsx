import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DoodleArrow, DoodleCheck, DoodleCircle, DoodleStrike, DoodleUnderline } from '@/components/DoodleCircle';

describe('DoodleCircle', () => {
  it('draws an inline svg path stroked with the primary token, not a hex colour', () => {
    render(<DoodleCircle />);
    const svg = screen.getByTestId('doodle-circle');
    expect(svg.tagName.toLowerCase()).toBe('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    const path = svg.querySelector('path')!;
    expect(path.getAttribute('stroke')).toBe('hsl(var(--primary))');
    expect(path.getAttribute('fill') ?? svg.getAttribute('fill')).toBe('none');
    expect(path.getAttribute('d')).toMatch(/^M/);
  });

  it('uses different hand-drawn loops for different variants, and wraps', () => {
    const d = (variant: number) => {
      const { container, unmount } = render(<DoodleCircle variant={variant} />);
      const value = container.querySelector('path')!.getAttribute('d');
      unmount();
      return value;
    };
    expect(d(0)).not.toBe(d(1));
    expect(d(3)).toBe(d(0));
    expect(d(-1)).toBe(d(2));
  });

  it('draws on only when animate is true (the CSS class is the only motion)', () => {
    const { container, rerender } = render(<DoodleCircle />);
    expect(container.querySelector('path')).toHaveClass('doodle-draw');
    rerender(<DoodleCircle animate={false} />);
    expect(container.querySelector('path')).not.toHaveClass('doodle-draw');
  });

  it('the draw-on animation only exists inside a no-preference reduced-motion query', () => {
    const css = readFileSync(resolve(__dirname, '../index.css'), 'utf8');
    const start = css.indexOf('@media (prefers-reduced-motion: no-preference) {\n  [data-cal-slide="month-next"]');
    expect(start).toBeGreaterThan(-1);
    const block = css.slice(start, css.indexOf('\n}\n', start));
    expect(block).toContain('.doodle-draw');
    expect(block).toContain('.doodle-wipe');
    // Outside that query the classes have no animation rule at all.
    expect(css.replace(block, '')).not.toMatch(/\.doodle-(draw|wipe)\s*\{/);
  });

  it('renders a matching underline', () => {
    render(<DoodleUnderline />);
    expect(screen.getByTestId('doodle-underline').querySelector('path')!.getAttribute('stroke')).toBe('hsl(var(--primary))');
  });

  it('stays pinned to its parent box: inset-x-0 and w-full, even if a caller passes w-auto', () => {
    render(<DoodleUnderline className="w-auto" />);
    const el = screen.getByTestId('doodle-underline');
    expect(el).toHaveClass('absolute', 'inset-x-0', 'w-full', 'max-w-full');
    expect(el).not.toHaveClass('w-auto');
  });
});

const PRIMITIVES = [
  { name: 'check', Comp: DoodleCheck, defaultStroke: 'hsl(var(--primary))', variants: 2, stretch: false },
  { name: 'strike', Comp: DoodleStrike, defaultStroke: 'currentColor', variants: 2, stretch: true },
  { name: 'arrow', Comp: DoodleArrow, defaultStroke: 'hsl(var(--primary))', variants: 2, stretch: false },
  { name: 'circle', Comp: DoodleCircle, defaultStroke: 'hsl(var(--primary))', variants: 3, stretch: false },
  { name: 'underline', Comp: DoodleUnderline, defaultStroke: 'hsl(var(--primary))', variants: 2, stretch: true },
] as const;

describe.each(PRIMITIVES)('Doodle $name', ({ name, Comp, defaultStroke, variants, stretch }) => {
  const testId = `doodle-${name}`;

  it('is an aria-hidden, pointer-events-none svg with the default stroke', () => {
    render(<Comp />);
    const svg = screen.getByTestId(testId);
    expect(svg.tagName.toLowerCase()).toBe('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveClass('pointer-events-none');
    expect(svg.querySelector('path')!.getAttribute('stroke')).toBe(defaultStroke);
  });

  it('honours a custom colour', () => {
    render(<Comp color="hsl(var(--habit-hue-1))" />);
    expect(screen.getByTestId(testId).querySelector('path')!.getAttribute('stroke')).toBe('hsl(var(--habit-hue-1))');
  });

  it('wraps variants around', () => {
    const d = (variant: number) => {
      const { container, unmount } = render(<Comp variant={variant} />);
      const value = container.querySelector('path')!.getAttribute('d');
      unmount();
      return value;
    };
    expect(d(0)).not.toBe(d(1));
    expect(d(variants)).toBe(d(0));
    expect(d(-1)).toBe(d(variants - 1));
  });

  it('draws on only while animate is true', () => {
    // Stretched shapes wipe in on the <svg>; the rest draw their dash on the <path>.
    const target = (c: HTMLElement) => (stretch ? c.querySelector('svg') : c.querySelector('path'));
    const cls = stretch ? 'doodle-wipe' : 'doodle-draw';
    const { container, rerender } = render(<Comp />);
    expect(target(container)).toHaveClass(cls);
    rerender(<Comp animate={false} />);
    expect(target(container)).not.toHaveClass(cls);
  });

  it(stretch
    ? 'skips the dash trick (Chrome measures dashes in screen px under non-scaling-stroke, so a wide line drew only partway)'
    : 'uses pathLength 1 with a single dash so the draw-on fits any size', () => {
    const { container } = render(<Comp />);
    const path = container.querySelector('path')!;
    if (stretch) {
      expect(path.getAttribute('pathLength')).toBeNull();
      expect(path.style.strokeDasharray).toBe('');
    } else {
      expect(path.getAttribute('pathLength')).toBe('1');
    }
  });
});

describe('Doodle primitives sizing', () => {
  it('check and arrow are inline icons; strike overlays its parent', () => {
    render(<><DoodleCheck /><DoodleArrow /><DoodleStrike /></>);
    expect(screen.getByTestId('doodle-check')).toHaveClass('h-3.5', 'w-3.5', 'shrink-0');
    expect(screen.getByTestId('doodle-check').getAttribute('viewBox')).toBe('0 0 24 24');
    expect(screen.getByTestId('doodle-arrow')).toHaveClass('h-6', 'w-5');
    expect(screen.getByTestId('doodle-arrow').getAttribute('viewBox')).toBe('0 0 24 32');
    const strike = screen.getByTestId('doodle-strike');
    expect(strike).toHaveClass('absolute', 'inset-x-0');
    expect(strike.getAttribute('preserveAspectRatio')).toBe('none');
  });
});
