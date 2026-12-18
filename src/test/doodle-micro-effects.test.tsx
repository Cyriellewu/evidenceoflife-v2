import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DoodleCheckbox, DoodleNode, DoodleStrikeText, nodeStaggerDelayMs } from '@/components/DoodleCircle';
import { PhotoLightbox } from '@/components/PhotoLightbox';

vi.mock('@/components/StorageImage', () => ({
  StorageImage: ({ src, ...rest }: { src: string }) => <img data-testid="photo" src={src} alt="" {...rest} />,
}));

describe('checkbox squish', () => {
  it('pops only when checked while mounted', () => {
    const { rerender } = render(<DoodleCheckbox checked={false} />);
    expect(screen.getByTestId('doodle-checkbox')).not.toHaveClass('doodle-pop');
    rerender(<DoodleCheckbox checked />);
    expect(screen.getByTestId('doodle-checkbox')).toHaveClass('doodle-pop');
    expect(screen.getByTestId('doodle-check').querySelector('path')).toHaveClass('doodle-tick');
    rerender(<DoodleCheckbox checked={false} />);
    expect(screen.getByTestId('doodle-checkbox')).not.toHaveClass('doodle-pop');
  });

  it('does not pop for an already-checked box on load', () => {
    render(<DoodleCheckbox checked />);
    expect(screen.getByTestId('doodle-checkbox')).not.toHaveClass('doodle-pop');
  });
});

describe('row settle', () => {
  it('eases the title only after it was just completed', () => {
    const { rerender } = render(<DoodleStrikeText done={false}>Task</DoodleStrikeText>);
    rerender(<DoodleStrikeText done>Task</DoodleStrikeText>);
    const el = screen.getByTestId('doodle-strike-text');
    expect(el).toHaveClass('doodle-settle');
    expect(el).toHaveClass('opacity-[0.72]');
    expect(screen.getByTestId('doodle-strike')).toHaveClass('doodle-strike-in');
  });

  it('renders already-done rows settled with no animation', () => {
    render(<DoodleStrikeText done>Task</DoodleStrikeText>);
    const el = screen.getByTestId('doodle-strike-text');
    expect(el).not.toHaveClass('doodle-settle');
    expect(el).toHaveClass('opacity-[0.72]');
    expect(screen.getByTestId('doodle-strike')).not.toHaveClass('doodle-strike-in');
  });
});

describe('lightbox entrance', () => {
  it('scales the photo in and draws the close X on', () => {
    render(<PhotoLightbox photos={['a.jpg']} onClose={() => {}} />);
    expect(screen.getByTestId('photo')).toHaveClass('doodle-lightbox-photo');
    expect(screen.getByTestId('photo')).toHaveAttribute('data-lightbox-keep');
    expect(screen.getByTestId('doodle-x')).toHaveClass('doodle-x-in');
    expect(screen.getByTestId('doodle-x').querySelector('path')).toHaveClass('doodle-draw');
  });
});

describe('recap node stagger', () => {
  it('steps 60ms per node and caps at the sixth step', () => {
    expect([0, 1, 3, 6, 7, 20].map(nodeStaggerDelayMs)).toEqual([0, 60, 180, 360, 360, 360]);
  });

  it('applies the delay only when animating', () => {
    const { rerender } = render(<DoodleNode animate staggerIndex={3} />);
    expect(screen.getByTestId('doodle-node').querySelector('path')).toHaveStyle({ animationDelay: '180ms' });
    rerender(<DoodleNode staggerIndex={3} />);
    expect(screen.getByTestId('doodle-node').querySelector('path')?.getAttribute('style')).not.toContain('animation-delay');
  });
});
