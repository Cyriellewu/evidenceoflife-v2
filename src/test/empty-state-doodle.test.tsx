import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EmptyState } from '@/components/ui/empty-state';

describe('EmptyState icon ring', () => {
  it('centred variant with an icon sits in a dashed doodle ring, not a grey disc', () => {
    const { container } = render(<EmptyState icon={<span data-testid="ico" />} title="Nothing yet" />);
    const blob = screen.getByTestId('doodle-blob');
    expect(blob).toHaveAttribute('data-level', '0');
    expect(blob.parentElement).toContainElement(screen.getByTestId('ico'));
    expect(container.innerHTML).not.toContain('surface-soft');
  });

  it('draws no ring without an icon or in the inline variant', () => {
    const { rerender } = render(<EmptyState title="Nothing yet" />);
    expect(screen.queryByTestId('doodle-blob')).toBeNull();
    rerender(<EmptyState variant="inline" icon={<span />} title="Nothing yet" />);
    expect(screen.queryByTestId('doodle-blob')).toBeNull();
  });
});
