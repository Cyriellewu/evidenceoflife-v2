import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DoodleDivider, wavyDividerPath } from '@/components/DoodleDivider';

describe('DoodleDivider', () => {
  it('is an aria-hidden hand-drawn 1px line coloured by currentColor', () => {
    const { container } = render(<DoodleDivider className="text-border/40" />);
    const el = screen.getByTestId('doodle-divider');
    expect(el).toHaveAttribute('aria-hidden', 'true');
    expect(el.className).toContain('h-px');
    expect(el.className).toContain('text-border/40');
    const path = container.querySelector('path')!;
    expect(path).toHaveAttribute('stroke', 'currentColor');
    expect(path.getAttribute('d')!.startsWith('M 0 ')).toBe(true);
    expect(path).toHaveAttribute('vector-effect', 'non-scaling-stroke');
  });
  it('edge mode overlays the parent edge without taking space', () => {
    render(<DoodleDivider edge="bottom" />);
    const el = screen.getByTestId('doodle-divider');
    expect(el.className).toContain('absolute');
    expect(el.className).toContain('bottom-0');
  });
  it('is deterministic per seed, differs across seeds, and the wave stays within the box', () => {
    expect(wavyDividerPath(3)).toBe(wavyDividerPath(3));
    expect(wavyDividerPath(3)).not.toBe(wavyDividerPath(4));
    const ys = [...wavyDividerPath(5).matchAll(/L \d+ ([\d.]+)/g)].map(m => Number(m[1]));
    expect(Math.min(...ys)).toBeGreaterThan(0.5);
    expect(Math.max(...ys)).toBeLessThan(3.5);
  });
});
