import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SortablePhotoStrip } from '@/components/composer/SortablePhotoStrip';
import { photoIds, reorderPhotos } from '@/components/composer/photoReorder';

vi.mock('@/components/StorageImage', () => ({
  StorageImage: ({ src, className }: { src: string; className?: string }) => <img data-src={src} alt="" className={className} />,
}));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en' }) }));

describe('reorderPhotos', () => {
  const list = ['a', 'b', 'c', 'd'];
  it('moves an item forward and backward without mutating the input', () => {
    expect(reorderPhotos(list, 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(reorderPhotos(list, 3, 0)).toEqual(['d', 'a', 'b', 'c']);
    expect(list).toEqual(['a', 'b', 'c', 'd']);
  });
  it('ignores no-op and out-of-range moves', () => {
    expect(reorderPhotos(list, 1, 1)).toBe(list);
    expect(reorderPhotos(list, -1, 2)).toBe(list);
    expect(reorderPhotos(list, 1, 9)).toBe(list);
  });
});

describe('photoIds', () => {
  it('uses the URL and disambiguates repeats', () => {
    expect(photoIds(['a', 'b', 'a'])).toEqual(['a', 'b', 'a#1']);
  });
});

describe('SortablePhotoStrip', () => {
  const photos = ['u1', 'u2', 'u3'];

  it('renders one thumb per photo in order', () => {
    render(<SortablePhotoStrip photos={photos} onReorder={() => {}} onRemove={() => {}} />);
    const srcs = screen.getAllByTestId('photo-thumb').map(el => el.querySelector('img')?.getAttribute('data-src'));
    expect(srcs).toEqual(photos);
  });

  it('x calls onRemove with the right index', () => {
    const onRemove = vi.fn();
    render(<SortablePhotoStrip photos={photos} onReorder={() => {}} onRemove={onRemove} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove photo' })[1]);
    expect(onRemove).toHaveBeenCalledWith(1);
  });

  it('shows the cover label only on the first of 2+ photos', () => {
    const { rerender } = render(<SortablePhotoStrip photos={photos} onReorder={() => {}} onRemove={() => {}} />);
    expect(screen.getAllByText('Cover')).toHaveLength(1);
    expect(screen.getAllByTestId('photo-thumb')[0]).toHaveTextContent('Cover');
    rerender(<SortablePhotoStrip photos={['u1']} onReorder={() => {}} onRemove={() => {}} />);
    expect(screen.queryByText('Cover')).toBeNull();
  });

  it('recap sizes get a doodle frame with alternating tilt; edit sizes do not', () => {
    const { rerender } = render(<SortablePhotoStrip photos={photos} onReorder={() => {}} size="view" />);
    expect(screen.getAllByTestId('photo-doodle-frame')).toHaveLength(3);
    expect(screen.getAllByTestId('photo-doodle-tilt').map(el => el.style.transform)).toEqual(['rotate(-1deg)', 'rotate(1deg)', 'rotate(-1deg)']);
    rerender(<SortablePhotoStrip photos={photos} onReorder={() => {}} onRemove={() => {}} size="sm" />);
    expect(screen.queryByTestId('photo-doodle-frame')).toBeNull();
  });

  it('a single recap photo is shown whole at its own aspect ratio, never cropped into a fixed box', () => {
    render(<SortablePhotoStrip photos={['u1']} onReorder={() => {}} size="single" />);
    const img = screen.getByTestId('photo-thumb').querySelector('img')!;
    expect(img.className).toContain('object-contain');
    expect(img.className).not.toContain('object-cover');
    expect(img.className).toMatch(/\bh-auto\b/);
    expect(img.className).toMatch(/\bw-auto\b/);
    expect(img.className).not.toMatch(/(^|\s)h-\[\d+px\]/);
  });

  it('multi-photo thumbnails stay uniform crops', () => {
    render(<SortablePhotoStrip photos={photos} onReorder={() => {}} size="view" />);
    screen.getAllByTestId('photo-thumb').forEach(t => expect(t.querySelector('img')!.className).toContain('object-cover'));
  });

  it('only photos added after mount draw in (doodle-wipe)', () => {
    const { rerender } = render(<SortablePhotoStrip photos={['u1']} onReorder={() => {}} size="single" />);
    expect(screen.getByTestId('photo-doodle-frame').getAttribute('class')).not.toContain('doodle-wipe');
    rerender(<SortablePhotoStrip photos={['u1', 'u2']} onReorder={() => {}} size="view" />);
    const frames = screen.getAllByTestId('photo-doodle-frame');
    expect(frames[0].getAttribute('class')).not.toContain('doodle-wipe');
    expect(frames[1].getAttribute('class')).toContain('doodle-wipe');
  });
});
