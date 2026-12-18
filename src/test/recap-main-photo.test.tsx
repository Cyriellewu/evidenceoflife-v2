import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { isPhotoReorderOnly, photoToFront, swapPhotos } from '@/components/composer/photoReorder';
import { RecapPhotoCollage } from '@/components/views/today/RecapScrapbook';

// Owner (2026-12-18): "If the user wants to choose the main photo, how? Can two
// photos swap places?" The first photo of a moment is its main (big) print.

describe('choosing the main photo', () => {
  it('photoToFront moves one photo to the front and keeps the rest in order', () => {
    expect(photoToFront(['a', 'b', 'c'], 2)).toEqual(['c', 'a', 'b']);
    expect(photoToFront(['a', 'b', 'c'], 0)).toEqual(['a', 'b', 'c']);
    expect(photoToFront(['a', 'b'], 5)).toEqual(['a', 'b']);
  });

  it('swapPhotos trades two places and leaves the others alone', () => {
    expect(swapPhotos(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['c', 'b', 'a', 'd']);
    expect(swapPhotos(['a', 'b'], 1, 1)).toEqual(['a', 'b']);
    expect(swapPhotos(['a', 'b'], 0, 9)).toEqual(['a', 'b']);
  });

  it('a pure reorder is recognised, so saving it skips the visit sync (one moments update only)', () => {
    expect(isPhotoReorderOnly(['a', 'b', 'c'], { photos: ['c', 'a', 'b'] })).toBe(true);
    expect(isPhotoReorderOnly(['a', 'b'], { photos: ['a', 'b'] })).toBe(false);
    expect(isPhotoReorderOnly(['a', 'b'], { photos: ['b', 'x'] })).toBe(false);
    expect(isPhotoReorderOnly(['a', 'b'], { photos: ['b'] })).toBe(false);
    expect(isPhotoReorderOnly(['a', 'b'], { photos: ['b', 'a'], text: 'new' })).toBe(false);
    expect(isPhotoReorderOnly(['a', 'b'], { text: 'new' })).toBe(false);
  });
});

describe('polaroid caption never truncates', () => {
  const long = 'Truckee River Whitewater Park and Riverwalk District';

  it('wraps in the polaroid foot instead of cutting off with an ellipsis', () => {
    render(<RecapPhotoCollage photos={['a.jpg', 'b.jpg', 'c.jpg']} alt="Walk" caption={long} />);
    const cap = screen.getByTestId('photo-caption');
    expect(cap).toHaveTextContent(long);
    expect(cap.className).not.toMatch(/\btruncate\b|line-clamp/);
    expect(cap.className).toContain('break-words');
    // In the flow of the print's foot, so a second line grows the foot instead of spilling.
    expect(cap.className).not.toContain('absolute');
  });

  it('a long place is written a size smaller; a short one keeps the caption size', () => {
    const { rerender } = render(<RecapPhotoCollage photos={['a.jpg']} alt="Walk" caption={long} />);
    expect(screen.getByTestId('photo-caption').className).toContain('text-footnote');
    rerender(<RecapPhotoCollage photos={['a.jpg']} alt="Walk" caption="Butler Library" />);
    expect(screen.getByTestId('photo-caption').className).toContain('text-subhead');
  });
});

describe('phone stacks use the page width', () => {
  it('a filled collage drops the 300px cap so two or three prints span the column', () => {
    render(<RecapPhotoCollage photos={['a.jpg', 'b.jpg', 'c.jpg']} alt="Walk" fill />);
    expect(screen.getByTestId('recap-collage').innerHTML).not.toContain('max-w-[300px]');
  });

  it('with onReorder, each print says where it is so a long-press can swap two', () => {
    render(<RecapPhotoCollage photos={['a.jpg', 'b.jpg', 'c.jpg']} alt="Walk" onReorder={() => {}} />);
    const thumbs = screen.getAllByTestId('photo-thumb');
    expect(thumbs.map(t => t.getAttribute('data-photo-index'))).toEqual(['0', '1', '2']);
    expect(thumbs[0]).toHaveAttribute('data-main', 'true');
  });
});
