import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/StorageImage', () => ({
  StorageImage: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

import { PhotoLightbox } from '@/components/PhotoLightbox';
import { RecapPhotoCollage } from '@/components/views/today/RecapScrapbook';

describe('Postcard action lives in the photo viewer', () => {
  it('shows under the photo, calls back, and a tap on it does not close the viewer', () => {
    const onClose = vi.fn();
    const onClick = vi.fn();
    render(<PhotoLightbox photos={['a.jpg']} onClose={onClose} action={{ label: 'Postcard', onClick }} />);
    const button = screen.getByTestId('postcard-open');
    expect(button).toHaveTextContent('Postcard');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('is absent without an action', () => {
    render(<PhotoLightbox photos={['a.jpg']} onClose={() => {}} />);
    expect(screen.queryByTestId('postcard-open')).toBeNull();
  });

  it('is no longer drawn under the Recap collage', () => {
    render(<RecapPhotoCollage photos={['a.jpg']} alt="Walk" />);
    expect(screen.queryByTestId('postcard-open')).toBeNull();
  });
});
