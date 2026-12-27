import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { getRecapPaper } from '@/lib/recapPaper';
import { RecapPhotoCollage } from '@/components/views/today/RecapScrapbook';

// Temporary owner comparison (2026-12-25): ?paper=a|b|c on the Today Recap.
describe('?paper switch', () => {
  it('reads a, b or c and stays off for anything else', () => {
    expect(getRecapPaper('')).toBe('off');
    expect(getRecapPaper('?paper=a')).toBe('a');
    expect(getRecapPaper('?fixture=sessions&paper=C')).toBe('c');
    expect(getRecapPaper('?paper=z')).toBe('off');
  });
});

describe('accordion strip (option c)', () => {
  const photos = ['p1', 'p2', 'p3', 'p4', 'p5'];

  it('lays every photo out as a pleat, each still opening its photo', () => {
    const onOpen = vi.fn();
    render(<RecapPhotoCollage photos={photos} alt="cozy" accordion onOpen={onOpen} />);
    expect(screen.getByTestId('recap-collage')).toHaveAttribute('data-variant', 'accordion');
    const thumbs = screen.getAllByTestId('photo-thumb');
    expect(thumbs).toHaveLength(5);
    fireEvent.click(thumbs[3].querySelector('img')!);
    expect(onOpen).toHaveBeenCalledWith(3);
  });

  it('without the flag the collage is unchanged (trio with +N)', () => {
    render(<RecapPhotoCollage photos={photos} alt="cozy" />);
    expect(screen.getByTestId('recap-collage')).toHaveAttribute('data-variant', 'trio');
    expect(screen.queryByTestId('recap-accordion')).toBeNull();
  });
});
