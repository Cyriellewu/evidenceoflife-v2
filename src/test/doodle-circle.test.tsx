import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DoodleCircle, DoodleUnderline } from '@/components/DoodleCircle';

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
