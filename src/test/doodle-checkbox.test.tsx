import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DoodleCheckbox } from '@/components/DoodleCircle';

describe('DoodleCheckbox', () => {
  it('is an empty square box while unchecked', () => {
    render(<DoodleCheckbox checked={false} size={17} />);
    const box = screen.getByTestId('doodle-checkbox');
    expect(box).toHaveAttribute('data-checked', 'false');
    expect(box).toHaveAttribute('aria-hidden');
    expect(box.className).toContain('rounded-[28%]');
    expect(box.className).not.toContain('rounded-full');
    expect(box.style.width).toBe('17px');
    expect(screen.queryByTestId('doodle-check')).toBeNull();
  });

  it('shows a hand-drawn tick when checked, without replaying the draw for rows that load already done', () => {
    render(<DoodleCheckbox checked />);
    expect(screen.getByTestId('doodle-checkbox')).toHaveAttribute('data-checked', 'true');
    expect(screen.getByTestId('doodle-check').querySelector('path')).not.toHaveClass('doodle-draw');
  });

  it('draws the tick on when it is checked while on screen', () => {
    const { rerender } = render(<DoodleCheckbox checked={false} />);
    rerender(<DoodleCheckbox checked />);
    expect(screen.getByTestId('doodle-check').querySelector('path')).toHaveClass('doodle-draw');
    // Unchecking removes the tick; checking again draws it again.
    rerender(<DoodleCheckbox checked={false} />);
    expect(screen.queryByTestId('doodle-check')).toBeNull();
    rerender(<DoodleCheckbox checked />);
    expect(screen.getByTestId('doodle-check').querySelector('path')).toHaveClass('doodle-draw');
  });

  it('lets callers tint the empty box (e.g. a fainter placeholder row)', () => {
    render(<DoodleCheckbox checked={false} className="border-muted-foreground/30" />);
    const cls = screen.getByTestId('doodle-checkbox').className;
    expect(cls).toContain('border-muted-foreground/30');
    expect(cls).not.toContain('border-muted-foreground/45');
  });
});
