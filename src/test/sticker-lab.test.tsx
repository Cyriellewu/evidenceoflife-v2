import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const segmentImage = vi.fn();
vi.mock('@/lib/sticker/segment', () => ({ segmentImage: (...a: unknown[]) => segmentImage(...a) }));
vi.mock('@/lib/sticker/image', () => ({
  loadPhoto: async () => ({ pixels: { width: 4, height: 4, data: new Uint8ClampedArray(64) }, url: 'blob:photo' }),
  drawPixels: vi.fn(),
  cropToContent: (b: unknown) => b,
  pixelsToPngBlob: async () => new Blob(),
  resolveInkColor: () => [10, 10, 10],
}));

import StickerLab from '@/pages/StickerLab';

function pick() {
  const input = screen.getByTestId('sticker-file') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File(['x'], 'milk.png', { type: 'image/png' })] } });
}

afterEach(() => {
  segmentImage.mockReset();
});

describe('StickerLab', () => {
  it('shows a clear error when the model cannot load', async () => {
    URL.revokeObjectURL = vi.fn();
    segmentImage.mockRejectedValue(new Error('Could not load or run the cut-out model. Check your connection.'));
    render(<MemoryRouter><StickerLab /></MemoryRouter>);
    pick();
    expect(await screen.findByRole('alert')).toHaveTextContent(/Could not load or run the cut-out model/);
    expect(screen.queryByRole('button', { name: /Download PNG/ })).toBeNull();
  });

  it('shows the preview and Download button after a cut-out', async () => {
    URL.revokeObjectURL = vi.fn();
    segmentImage.mockResolvedValue({ width: 4, height: 4, alpha: new Uint8ClampedArray(16).fill(255) });
    render(<MemoryRouter><StickerLab /></MemoryRouter>);
    pick();
    await waitFor(() => expect(screen.getByRole('button', { name: /Download PNG/ })).toBeInTheDocument());
    expect(screen.getByTestId('sticker-preview')).toBeInTheDocument();
  });

  it('reports when no object is found', async () => {
    URL.revokeObjectURL = vi.fn();
    segmentImage.mockResolvedValue({ width: 4, height: 4, alpha: new Uint8ClampedArray(16) });
    render(<MemoryRouter><StickerLab /></MemoryRouter>);
    pick();
    expect(await screen.findByRole('alert')).toHaveTextContent(/No clear object/);
  });
});
