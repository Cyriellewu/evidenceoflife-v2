import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PhotoLightbox } from '@/components/PhotoLightbox';
import { DoodleX } from '@/components/DoodleCircle';

vi.mock('@/components/StorageImage', () => ({
  StorageImage: ({ src, ...rest }: { src: string }) => <img data-testid="photo" src={src} alt="" {...rest} />,
}));

describe('PhotoLightbox', () => {
  it('closes when the backdrop is tapped, but not when the photo is', () => {
    const onClose = vi.fn();
    render(<PhotoLightbox photos={['a.jpg']} onClose={onClose} />);
    fireEvent.click(screen.getByTestId('photo'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('photo-lightbox'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape', () => {
    const onClose = vi.fn();
    render(<PhotoLightbox photos={['a.jpg']} onClose={onClose} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps an accessible close button drawn as a doodle X, focused on open', () => {
    const onClose = vi.fn();
    render(<PhotoLightbox photos={['a.jpg']} onClose={onClose} closeLabel="Close" />);
    const btn = screen.getByRole('button', { name: 'Close' });
    expect(btn.querySelector('[data-testid="doodle-x"]')).toBeTruthy();
    expect(document.activeElement).toBe(btn);
    fireEvent.click(btn);
    expect(onClose).toHaveBeenCalled();
  });

  it('does not close when a thumbnail is tapped, and reports the index', () => {
    const onClose = vi.fn();
    const onIndexChange = vi.fn();
    render(<PhotoLightbox photos={['a.jpg', 'b.jpg']} index={0} onIndexChange={onIndexChange} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: '2 / 2' }));
    expect(onIndexChange).toHaveBeenCalledWith(1);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('DoodleX', () => {
  it('is two wobbly strokes', () => {
    const { container } = render(<DoodleX />);
    expect(container.querySelectorAll('path')).toHaveLength(2);
  });
});
