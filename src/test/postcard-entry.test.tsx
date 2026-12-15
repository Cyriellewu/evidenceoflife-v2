import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/StorageImage', () => ({
  StorageImage: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

import { RecapPhotoCollage } from '@/components/views/today/RecapScrapbook';

describe('Postcard action on the Recap photo', () => {
  it('shows under a single photo and a keepsake, and calls back', () => {
    const open = vi.fn();
    const { rerender } = render(<RecapPhotoCollage photos={['a.jpg']} alt="Walk" onPostcard={open} postcardLabel="Postcard" />);
    fireEvent.click(screen.getByTestId('postcard-open'));
    expect(open).toHaveBeenCalledTimes(1);
    rerender(<RecapPhotoCollage kind="sticker" photos={['a.webp']} alt="Keepsake" onPostcard={open} postcardLabel="Postcard" />);
    expect(screen.getByTestId('postcard-open')).toHaveTextContent('Postcard');
  });

  it('is absent without the handler and for a multi-photo collage', () => {
    const { rerender } = render(<RecapPhotoCollage photos={['a.jpg']} alt="Walk" />);
    expect(screen.queryByTestId('postcard-open')).toBeNull();
    rerender(<RecapPhotoCollage photos={['a.jpg', 'b.jpg']} alt="Walk" onPostcard={() => {}} postcardLabel="Postcard" />);
    expect(screen.queryByTestId('postcard-open')).toBeNull();
  });
});
