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
    // Outside that query the class has no animation rule at all.
    expect(css.replace(block, '')).not.toMatch(/\.doodle-draw\s*\{/);
  });

  it('renders a matching underline', () => {
    render(<DoodleUnderline />);
    expect(screen.getByTestId('doodle-underline').querySelector('path')!.getAttribute('stroke')).toBe('hsl(var(--primary))');
  });
});

const PRIMITIVES = [
  { name: 'check', Comp: DoodleCheck, defaultStroke: 'hsl(var(--primary))', variants: 2 },
  { name: 'strike', Comp: DoodleStrike, defaultStroke: 'currentColor', variants: 2 },
  { name: 'arrow', Comp: DoodleArrow, defaultStroke: 'hsl(var(--primary))', variants: 2 },
  { name: 'circle', Comp: DoodleCircle, defaultStroke: 'hsl(var(--primary))', variants: 3 },
  { name: 'underline', Comp: DoodleUnderline, defaultStroke: 'hsl(var(--primary))', variants: 2 },
] as const;

describe.each(PRIMITIVES)('Doodle $name', ({ name, Comp, defaultStroke, variants }) => {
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
    const { container, rerender } = render(<Comp />);
    expect(container.querySelector('path')).toHaveClass('doodle-draw');
    rerender(<Comp animate={false} />);
    expect(container.querySelector('path')).not.toHaveClass('doodle-draw');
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
