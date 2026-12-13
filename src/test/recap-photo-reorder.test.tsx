import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SortablePhotoStrip } from '@/components/composer/SortablePhotoStrip';

vi.mock('@/components/StorageImage', () => ({
  StorageImage: (p: { src: string } & Record<string, unknown>) => {
    const { src, ...rest } = p;
    return <img data-src={src} alt="" {...rest} />;
  },
}));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en' }) }));

// Mirrors the read-mode wiring in TodayView: reorder saves through onEditMoment, tap opens the viewer.
function ReadStrip({ photos, onEditMoment, onOpen }: { photos: string[]; onEditMoment: (id: string, u: { photos: string[] }) => void; onOpen: (i: number) => void }) {
  return <SortablePhotoStrip photos={photos} size="view" onReorder={(next) => onEditMoment('m1', { photos: next })} onOpen={onOpen} />;
}

// jsdom has no layout: give each thumb a 100px slot so dnd-kit can measure neighbours.
const realRect = HTMLElement.prototype.getBoundingClientRect;
beforeAll(() => {
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const thumb = this.closest('[data-testid="photo-thumb"]');
    const parent = thumb?.parentElement;
    const idx = thumb && parent ? Array.from(parent.children).indexOf(thumb) : 0;
    const left = idx * 110;
    return { x: left, y: 0, left, top: 0, right: left + 100, bottom: 100, width: 100, height: 100, toJSON: () => ({}) } as DOMRect;
  };
});
afterAll(() => { HTMLElement.prototype.getBoundingClientRect = realRect; });

describe('read-mode photo strip', () => {
  it('has no remove buttons, marks the cover and opens a photo on tap', () => {
    const onOpen = vi.fn();
    render(<ReadStrip photos={['a', 'b', 'c']} onEditMoment={() => {}} onOpen={onOpen} />);
    expect(screen.queryByRole('button', { name: 'Remove photo' })).toBeNull();
    expect(screen.getAllByText('Cover')).toHaveLength(1);
    fireEvent.click(screen.getAllByTestId('photo-thumb')[1].querySelector('img')!);
    expect(onOpen).toHaveBeenCalledWith(1);
  });

  it('reorders with the keyboard sensor and saves the new order via onEditMoment', async () => {
    const onEditMoment = vi.fn();
    render(<ReadStrip photos={['a', 'b', 'c']} onEditMoment={onEditMoment} onOpen={() => {}} />);
    const first = screen.getAllByTestId('photo-thumb')[0].querySelector('img')!;
    first.focus();
    fireEvent.keyDown(first, { code: 'Space', key: ' ' });
    await new Promise(r => setTimeout(r, 0));
    fireEvent.keyDown(document, { code: 'ArrowRight', key: 'ArrowRight' });
    await new Promise(r => setTimeout(r, 0));
    fireEvent.keyDown(document, { code: 'Space', key: ' ' });
    await new Promise(r => setTimeout(r, 50));
    expect(onEditMoment).toHaveBeenCalledWith('m1', { photos: ['b', 'a', 'c'] });
  });
});
