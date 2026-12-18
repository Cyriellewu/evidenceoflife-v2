import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DoodleNode, DoodleWavyLine } from '@/components/DoodleCircle';

describe('DoodleWavyLine', () => {
  it('is a stretched vertical svg that wipes in, with no dash trick', () => {
    render(<DoodleWavyLine waves={5} />);
    const svg = screen.getByTestId('doodle-wavy-line');
    expect(svg.getAttribute('preserveAspectRatio')).toBe('none');
    expect(svg.getAttribute('viewBox')).toBe('0 0 8 100');
    expect(svg.getAttribute('class')).toContain('doodle-wipe-y');
    const path = svg.querySelector('path')!;
    expect(path.getAttribute('pathLength')).toBeNull();
    expect(path.getAttribute('class') ?? '').not.toContain('doodle-draw');
    // One S-curve per wave.
    expect((path.getAttribute('d')!.match(/C/g) ?? []).length).toBe(5);
  });

  it('skips the wipe when not animated and clamps the wave count', () => {
    render(<DoodleWavyLine waves={999} animate={false} />);
    const svg = screen.getByTestId('doodle-wavy-line');
    expect(svg.getAttribute('class')).not.toContain('doodle-wipe-y');
    expect(svg.getAttribute('viewBox')).toBe('0 0 8 2400');
  });
});

describe('DoodleNode', () => {
  it('fills with the given colour, and goes dashed and unfilled when hollow', () => {
    const { rerender } = render(<DoodleNode color="red" />);
    let path = screen.getByTestId('doodle-node').querySelector('path')!;
    expect(path.getAttribute('fill')).toBe('red');
    rerender(<DoodleNode color="red" hollow />);
    path = screen.getByTestId('doodle-node').querySelector('path')!;
    expect(path.getAttribute('fill')).toContain('--background');
    expect(path.getAttribute('stroke-dasharray')).toBe('2 2');
  });
});

import { DoodleNowLine } from '@/components/DoodleCircle';
describe('DoodleNowLine', () => {
  it('is a hand-drawn dot plus a wobbly curve, in the destructive token', () => {
    const { container } = render(<DoodleNowLine />);
    expect(screen.getByTestId('doodle-node')).toBeInTheDocument();
    const path = container.querySelector('svg:not([data-testid]) path')!;
    expect(path.getAttribute('d')).toMatch(/C/);
    expect(path.getAttribute('stroke')).toBe('hsl(var(--destructive))');
  });
});

import { DoodleBlockOutline, DoodleWobbleDefs } from '@/components/DoodleCircle';
describe('DoodleBlockOutline', () => {
  it('draws a thin outline that points at the shared wobble filter', () => {
    render(<><DoodleWobbleDefs /><DoodleBlockOutline color="red" radius={6} /></>);
    const o = screen.getByTestId('doodle-block-outline');
    expect(o.getAttribute('style')).toContain(`url(#doodle-block-wobble)`);
    expect(o.style.pointerEvents || o.className).toBeTruthy();
    expect(o.getAttribute('aria-hidden')).toBe('true');
    expect(document.getElementById('doodle-block-wobble')?.querySelector('feDisplacementMap')).toBeTruthy();
  });
});
