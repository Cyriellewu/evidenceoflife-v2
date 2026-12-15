import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/components/StorageImage', () => ({
  StorageImage: ({ src, alt, onClick }: { src: string; alt: string; onClick?: () => void }) => (
    <img src={src} alt={alt} onClick={onClick} />
  ),
}));

import {
  RecapHourRuler,
  RecapMiniRun,
  RecapPhotoCollage,
  RecapStamp,
  StreamNode,
  WashiTape,
} from '@/components/views/today/RecapScrapbook';

// Direct coverage for the journal-page pieces, so the hand-journal style can't
// silently regress through a TodayView refactor.

const photos = (n: number) => Array.from({ length: n }, (_, i) => `user/p${i}.jpg`);

describe('RecapPhotoCollage', () => {
  it('renders nothing without photos', () => {
    const { container } = render(<RecapPhotoCollage photos={[]} alt="x" />);
    expect(container.firstChild).toBeNull();
  });

  it.each([
    [1, 'single', 1],
    [2, 'pair', 2],
    [3, 'trio', 3],
  ])('%i photo(s) → %s collage with %i thumbs', (n, variant, thumbs) => {
    render(<RecapPhotoCollage photos={photos(n)} alt="Walk · 09:00" />);
    expect(screen.getByTestId('recap-collage').dataset.variant).toBe(variant);
    expect(screen.getAllByTestId('photo-thumb')).toHaveLength(thumbs);
    expect(screen.queryByTestId('recap-collage-more')).toBeNull();
  });

  it('five photos keep every photo reachable: three shown and a "+2" for the rest', () => {
    const onOpen = vi.fn();
    render(<RecapPhotoCollage photos={photos(5)} alt="Design store · 14:00" onOpen={onOpen} />);
    expect(screen.getByTestId('recap-collage').dataset.variant).toBe('trio');
    expect(screen.getAllByTestId('photo-thumb')).toHaveLength(3);
    expect(screen.getByTestId('recap-collage-more')).toHaveTextContent('+2');
    fireEvent.click(screen.getAllByRole('img')[2]);
    expect(onOpen).toHaveBeenCalledWith(2);
  });
});

describe('StreamNode (journal card)', () => {
  it('tilts by a stable, id-derived angle and levels out while editing', () => {
    const { rerender } = render(<StreamNode color="hsl(var(--primary))" entryId="moment-a" timeStr="09:00"><p>Walk</p></StreamNode>);
    const first = screen.getByTestId('recap-entry').style.getPropertyValue('--tilt');
    rerender(<StreamNode color="hsl(var(--primary))" entryId="moment-a" timeStr="09:00"><p>Walk</p></StreamNode>);
    expect(screen.getByTestId('recap-entry').style.getPropertyValue('--tilt')).toBe(first);
    rerender(<StreamNode color="hsl(var(--primary))" entryId="moment-a" timeStr="09:00" editing><p>Walk</p></StreamNode>);
    expect(screen.getByTestId('recap-entry').style.getPropertyValue('--tilt')).toBe('0deg');
  });

  it('writes its own time, the doodle node, the header doodle and washi tape', () => {
    render(
      <StreamNode color="hsl(var(--primary))" entryId="moment-b" timeStr="10:30" tape headerIcon={<span>☕</span>}>
        <p>Coffee</p>
      </StreamNode>,
    );
    expect(screen.getByText('10:30')).toBeInTheDocument();
    expect(screen.getByTestId('recap-stream-dot')).toBeInTheDocument();
    expect(screen.getByTestId('recap-header-icon')).toHaveTextContent('☕');
    expect(screen.getByTestId('recap-washi')).toBeInTheDocument();
  });

  it('wide cards span both columns; half cards in the right column drop a little', () => {
    const { rerender } = render(<StreamNode color="red" entryId="c" wide><p>a</p></StreamNode>);
    expect(screen.getByTestId('recap-entry').className).toContain('col-span-2');
    rerender(<StreamNode color="red" entryId="c" cardIndex={1}><p>a</p></StreamNode>);
    expect(screen.getByTestId('recap-entry').className).toContain('mt-3');
    expect(screen.getByTestId('recap-entry').className).not.toContain('col-span-2');
  });

  it('plan outlines are dashed in the entry colour', () => {
    render(<StreamNode color="rgb(1, 2, 3)" entryId="d" isPlanOutline><p>Plan</p></StreamNode>);
    const card = screen.getByTestId('recap-entry').firstElementChild as HTMLElement;
    expect(card.style.borderStyle).toBe('dashed');
    expect(card.style.borderColor).toBe('rgb(1, 2, 3)');
  });
});

describe('small journal pieces', () => {
  it('WashiTape sits on the requested corner at the given tilt', () => {
    render(<WashiTape corner="right" tilt={-4} />);
    const tape = screen.getByTestId('recap-washi');
    expect(tape.className).toContain('right-3');
    expect(tape.style.transform).toBe('rotate(-4deg)');
  });

  it('RecapHourRuler lists the given hours', () => {
    render(<RecapHourRuler hours={['09', '12', '15']} />);
    expect(screen.getByTestId('recap-ruler')).toHaveTextContent('091215');
  });

  it('RecapStamp shows the count and active time', () => {
    render(<RecapStamp count={7} active="3h" unit="moments" />);
    expect(screen.getByTestId('recap-stamp')).toHaveTextContent('73h');
  });

  it('RecapMiniRun draws every entry as its own mini card (no fold, no "+N"), with a hand-drawn outline', () => {
    const entries = ['a', 'b', 'c', 'd', 'e'].map(id => ({ id, title: `T${id}`, time: '10:00', duration: '5m', label: `10:00 T${id}` }));
    const onOpen = vi.fn();
    render(<RecapMiniRun entries={entries} onOpen={onOpen} />);
    const cards = screen.getAllByTestId('recap-mini-card');
    expect(cards).toHaveLength(5);
    expect(screen.getAllByTestId('recap-mini-outline')).toHaveLength(5);
    expect(screen.queryByText(/\+\d/)).toBeNull();
    expect(cards[1]).toHaveTextContent('Tb');
    expect(cards[1]).toHaveTextContent('10:00');
    expect(cards[1]).toHaveTextContent('5m');
    expect(parseFloat(cards[1].style.getPropertyValue('--tilt'))).toBeLessThanOrEqual(2.5);
    fireEvent.click(cards[1]);
    expect(onOpen).toHaveBeenCalledWith('b');
  });

  it('a mini card title clamps to two lines', () => {
    render(<RecapMiniRun entries={[{ id: 'a', title: 'A very long plain entry title that would run on', label: 'x' }]} onOpen={() => {}} />);
    expect(screen.getByText(/A very long/).className).toContain('line-clamp-2');
  });
});
