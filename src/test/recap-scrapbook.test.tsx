import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('@/components/StorageImage', () => ({
  StorageImage: ({ src, alt, onClick, className }: { src: string; alt: string; onClick?: () => void; className?: string }) => (
    <img src={src} alt={alt} onClick={onClick} className={className} />
  ),
}));

import {
  RecapMiniRun,
  RecapPhotoCollage,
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

describe('RecapPhotoCollage desk looks (wide Today, ?recapDesk=a|b)', () => {
  it.each([
    [2, 2, null],
    [3, 3, null],
    [5, 3, '+2'],
  ])('a: %i photos fan out %i prints, no circle over a print', (n, shown, more) => {
    const onOpen = vi.fn();
    render(<RecapPhotoCollage desk="a" photos={photos(n)} alt="Cozy · 16:23" caption="3333 Broadway" onOpen={onOpen} />);
    expect(screen.getByTestId('recap-collage')).toHaveAttribute('data-variant', 'fan');
    expect(screen.getAllByTestId('photo-thumb')).toHaveLength(shown);
    // The place is written on the top print only.
    expect(screen.getAllByTestId('photo-caption')).toHaveLength(1);
    const mark = screen.queryByTestId('recap-collage-more');
    if (more) {
      expect(mark).toHaveTextContent(more);
      // Written beside the pile, not laid over a photo.
      expect(mark!.closest('[data-testid="photo-thumb"]')).toBeNull();
      fireEvent.click(mark!);
      expect(onOpen).toHaveBeenCalledWith(shown);
    } else expect(mark).toBeNull();
  });

  it.each([
    [2, 'grid-cols-2'],
    [4, 'grid-cols-2'],
    [5, 'grid-cols-3'],
  ])('b: %i photos are all laid out as equal prints (%s)', (n, cols) => {
    render(<RecapPhotoCollage desk="b" photos={photos(n)} alt="Cozy · 16:23" caption="3333 Broadway" />);
    const collage = screen.getByTestId('recap-collage');
    expect(collage).toHaveAttribute('data-variant', 'grid');
    expect(collage.innerHTML).toContain(cols);
    expect(screen.getAllByTestId('photo-thumb')).toHaveLength(n);
    expect(screen.queryByTestId('recap-collage-more')).toBeNull();
    // The place is written once, under the prints, not on one of them.
    expect(screen.getByTestId('photo-caption').closest('[data-testid="photo-thumb"]')).toBeNull();
  });

  it('b: more than six photos show six and a written "+N"', () => {
    render(<RecapPhotoCollage desk="b" photos={photos(8)} alt="Trip" />);
    expect(screen.getAllByTestId('photo-thumb')).toHaveLength(6);
    expect(screen.getByTestId('recap-collage-more')).toHaveTextContent('+2');
  });

  it('a single photo ignores the desk look', () => {
    render(<RecapPhotoCollage desk="b" photos={photos(1)} alt="One" />);
    expect(screen.getByTestId('recap-collage')).toHaveAttribute('data-variant', 'single');
  });
});

describe('RecapPhotoCollage kind="sticker" (keepsake)', () => {
  it('draws one frameless sticker with a shadow, and the same testids', () => {
    render(<RecapPhotoCollage kind="sticker" photos={['data:image/webp;base64,AAAA']} alt="Keepsake: cup" postmark={{ place: 'Joe Coffee', date: 'Apr 8' }} />);
    const collage = screen.getByTestId('recap-collage');
    expect(collage).toHaveAttribute('data-kind', 'sticker');
    const thumb = screen.getByTestId('photo-thumb');
    // No polaroid tile: no white paper frame around the print.
    expect(thumb.className).not.toContain('bg-white');
    const img = within(thumb).getByRole('img');
    expect(img.className).toContain('object-contain');
    expect(img.className).toContain('drop-shadow');
    expect(img.className).not.toContain('object-cover');
    expect(collage.innerHTML).toContain('max-w-[160px]');
  });

  it('stamps one postmark ring with the place and the date, hidden from assistive tech', () => {
    render(<RecapPhotoCollage kind="sticker" photos={['x.webp']} alt="Keepsake" postmark={{ place: 'Joe Coffee', date: 'Apr 8' }} />);
    const mark = screen.getByTestId('keepsake-postmark');
    expect(mark).toHaveAttribute('aria-hidden', 'true');
    expect(mark).toHaveTextContent('Joe Coffee');
    expect(mark).toHaveTextContent('Apr 8');
    expect(mark.className).toContain('motion-reduce:rotate-0');
    expect(mark.querySelectorAll('svg')).toHaveLength(1);
  });

  it('is date-only without a place', () => {
    render(<RecapPhotoCollage kind="sticker" photos={['x.webp']} alt="Keepsake" postmark={{ date: 'Apr 8' }} />);
    expect(screen.getByTestId('keepsake-postmark')).toHaveTextContent(/^Apr 8$/);
  });

  it('the default kind is the polaroid collage with no postmark', () => {
    render(<RecapPhotoCollage photos={['user/p.jpg']} alt="Walk" postmark={{ place: 'Joe Coffee', date: 'Apr 8' }} />);
    expect(screen.getByTestId('recap-collage')).not.toHaveAttribute('data-kind');
    expect(screen.queryByTestId('keepsake-postmark')).toBeNull();
    expect(screen.getByTestId('photo-thumb').className).toContain('bg-white');
  });
});

describe('StreamNode (journal card)', () => {
  it('a note is a small flat paper (4px radius, one soft shadow, no second outline, no gradient), a hair off level only on phones', () => {
    render(<StreamNode color="hsl(var(--primary))" entryId="moment-a" timeStr="09:00"><p>Walk</p></StreamNode>);
    const entry = screen.getByTestId('recap-entry');
    const paper = entry.firstElementChild as HTMLElement;
    // Stuck by hand on a phone page (owner: "错落有致"); level on wide pages.
    expect(paper.className).toContain('max-lg:rotate-[var(--tilt)]');
    expect(paper.className).not.toMatch(/(^|\s)rotate-/);
    expect(Math.abs(parseFloat(paper.style.getPropertyValue('--tilt')))).toBeLessThanOrEqual(1);
    expect(paper.className).toContain('recap-card');
    expect(paper.className).not.toMatch(/rounded-xl|gradient/);
    expect(paper.className).toContain('max-w-[34ch]');
    expect(screen.queryByTestId('recap-card-outline')).toBeNull();
  });

  it('a photo entry has no box: the print sets its size, the text sits beside it, tape is on the print', () => {
    render(
      <StreamNode color="rgb(10, 20, 30)" entryId="moment-p" timeStr="09:00" tape media={<img alt="print" src="x.jpg" />} mediaSide="right">
        <p>Juicy.</p>
      </StreamNode>,
    );
    const entry = screen.getByTestId('recap-entry');
    expect(entry).toHaveAttribute('data-look', 'print');
    expect(entry.innerHTML).not.toMatch(/recap-card/);
    const print = screen.getByTestId('recap-print');
    expect(print).toContainElement(screen.getByAltText('print'));
    expect(print).toContainElement(screen.getByTestId('recap-washi'));
    expect(print.className).toContain('max-w-[230px]');
    expect(entry.firstElementChild!.className).toContain('lg:flex-row-reverse');
    expect(screen.getByText('Juicy.').closest('div.max-w-\\[34ch\\]')).not.toBeNull();
  });

  it('writes its own time, one sticker (no dot) and washi tape', () => {
    render(
      <StreamNode color="hsl(var(--primary))" entryId="moment-b" timeStr="10:30" tape sticker="coffee">
        <p>Coffee</p>
      </StreamNode>,
    );
    expect(screen.getByText('10:30')).toBeInTheDocument();
    expect(screen.getAllByTestId('recap-sticker')).toHaveLength(1);
    expect(screen.getByTestId('recap-sticker')).toHaveAttribute('data-sticker', 'coffee');
    expect(screen.getByTestId('recap-sticker')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByTestId('doodle-node')).toBeNull();
    expect(screen.queryByTestId('recap-stream-dot')).toBeNull();
    expect(screen.getByTestId('recap-washi')).toBeInTheDocument();
  });

  it('an entry with no known category still wears a sticker (the star), never a dot', () => {
    render(<StreamNode color="red" entryId="x" timeStr="10:00"><p>Plain</p></StreamNode>);
    expect(screen.getByTestId('recap-sticker')).toHaveAttribute('data-sticker', 'star');
    expect(screen.queryByTestId('doodle-node')).toBeNull();
  });

  it('the sticker tilt comes from the entry id and does not change between renders', () => {
    const { rerender } = render(<StreamNode color="red" entryId="same" sticker="move"><p>a</p></StreamNode>);
    const first = screen.getByTestId('recap-sticker').style.transform;
    expect(first).toMatch(/^rotate\(-?\d/);
    rerender(<StreamNode color="red" entryId="same" sticker="move"><p>a</p></StreamNode>);
    expect(screen.getByTestId('recap-sticker').style.transform).toBe(first);
  });

  it('a sticker with a click handler is a labelled button', () => {
    const onClick = vi.fn();
    render(<StreamNode color="red" entryId="m" sticker="study" onStickerClick={onClick} stickerLabel="Edit moment"><p>a</p></StreamNode>);
    fireEvent.click(screen.getByRole('button', { name: 'Edit moment' }));
    expect(onClick).toHaveBeenCalledTimes(1);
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
    expect(tape.className).toContain('bg-primary/30');
    expect(tape.style.transform).toBe('rotate(-4deg)');
  });

  it('WashiTape takes the activity colour when given one, and the default tint stays otherwise', () => {
    render(<WashiTape corner="left" tilt={4} color="rgb(10, 20, 30)" />);
    const tape = screen.getByTestId('recap-washi');
    expect(tape.style.getPropertyValue('--tape')).toBe('rgb(10, 20, 30)');
    expect(tape.className).not.toContain('bg-primary');
  });

  it('RecapMiniRun draws every entry as its own mini card (no fold, no "+N"), as a small flat paper note', () => {
    const entries = ['a', 'b', 'c', 'd', 'e'].map(id => ({ id, sticker: 'meal' as const, color: 'red', title: `T${id}`, time: '10:00', duration: '5m', label: `10:00 T${id}` }));
    const onOpen = vi.fn();
    render(<RecapMiniRun entries={entries} onOpen={onOpen} />);
    const cards = screen.getAllByTestId('recap-mini-card');
    expect(cards).toHaveLength(5);
    expect(screen.queryByTestId('recap-mini-outline')).toBeNull();
    expect(screen.queryByTestId('recap-mini-tape')).toBeNull();
    expect(cards[0].className).toContain('recap-card');
    // One sticker per mini card, and it is the entry's own.
    for (const card of cards) {
      expect(within(card).getAllByTestId('recap-sticker')).toHaveLength(1);
      expect(within(card).getByTestId('recap-sticker')).toHaveAttribute('data-sticker', 'meal');
    }
    expect(screen.queryByText(/\+\d/)).toBeNull();
    expect(cards[1]).toHaveTextContent('Tb');
    expect(cards[1]).toHaveTextContent('10:00');
    expect(cards[1]).toHaveTextContent('5m');
    expect(cards[1].style.getPropertyValue('--tilt')).toBe('');
    fireEvent.click(cards[1]);
    expect(onOpen).toHaveBeenCalledWith('b');
  });

  it('a mini card title clamps to two lines', () => {
    render(<RecapMiniRun entries={[{ id: 'a', sticker: 'star' as const, color: 'red', title: 'A very long plain entry title that would run on', label: 'x' }]} onOpen={() => {}} />);
    expect(screen.getByText(/A very long/).className).toContain('line-clamp-2');
  });
});
