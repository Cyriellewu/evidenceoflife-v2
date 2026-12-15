import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const segmentImage = vi.fn();
vi.mock('@/lib/sticker/segment', () => ({ segmentImage: (...a: unknown[]) => segmentImage(...a) }));
let photoData = new Uint8ClampedArray(64);
vi.mock('@/lib/sticker/image', () => ({
  loadPhoto: async () => ({ pixels: { width: 4, height: 4, data: photoData }, url: 'blob:photo' }),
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
  photoData = new Uint8ClampedArray(64);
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
    segmentImage.mockResolvedValue({ width: 4, height: 4, alpha: Uint8ClampedArray.from({ length: 16 }, (_, i) => ([5, 6, 9, 10].includes(i) ? 255 : 0)) /* a centred subject */ });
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

  it('says a whole-frame scene stays a photo, not that nothing was found', async () => {
    URL.revokeObjectURL = vi.fn();
    segmentImage.mockResolvedValue({ width: 4, height: 4, alpha: new Uint8ClampedArray(16).fill(255) });
    render(<MemoryRouter><StickerLab /></MemoryRouter>);
    pick();
    expect(await screen.findByRole('alert')).toHaveTextContent(/looks like a whole scene/);
  });

  it('a pasted image that is already cut out skips the model and can drop the border', async () => {
    URL.revokeObjectURL = vi.fn();
    photoData = new Uint8ClampedArray(64);
    for (let p = 0; p < 16; p++) photoData[p * 4 + 3] = p % 4 < 2 ? 255 : 0; // left half solid, right half clear
    render(<MemoryRouter><StickerLab /></MemoryRouter>);
    const file = new File(['x'], 'lifted.png', { type: 'image/png' });
    const ev = new Event('paste', { bubbles: true, cancelable: true }) as Event & { clipboardData: unknown };
    ev.clipboardData = { items: [{ type: 'image/png', getAsFile: () => file }] };
    window.dispatchEvent(ev);
    const toggle = await screen.findByRole('button', { name: 'No border' });
    expect(segmentImage).not.toHaveBeenCalled();
    expect(ev.defaultPrevented).toBe(true);
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Sticker border' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Redraw outline/ })).toBeNull();
  });
});
