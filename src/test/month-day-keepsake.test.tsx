import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/StorageImage', () => ({
  StorageImage: ({ src, alt, onClick, className }: { src: string; alt: string; onClick?: () => void; className?: string }) => (
    <img src={src} alt={alt} onClick={onClick} className={className} />
  ),
}));

import { MonthDayPage, type DayPageItem } from '@/components/Calendar/MonthDayPage';

const base: DayPageItem = { id: 'm1', label: 'Kept the cup', color: 'hsl(var(--primary))', type: 'moment', timeLabel: '15:20', photos: ['/p/cup.webp'] };

function renderPage(items: DayPageItem[]) {
  return render(
    <MonthDayPage date={new Date('2026-04-08T12:00:00')} lang="en" items={items} onPrev={vi.fn()} onNext={vi.fn()} onOpenItem={vi.fn()} onAddToDay={vi.fn()} />,
  );
}

describe('MonthDayPage keepsake', () => {
  it('draws a keepsake as a sticker with its postmark, and opens it on a paper backdrop', () => {
    renderPage([{ ...base, keepsake: { place: 'Joe Coffee', date: 'Apr 8' } }]);
    expect(screen.getByTestId('recap-collage')).toHaveAttribute('data-kind', 'sticker');
    expect(screen.getByTestId('keepsake-postmark')).toHaveTextContent('Joe Coffee');
    fireEvent.click(screen.getByAltText(/Keepsake: Kept the cup, Joe Coffee, Apr 8/));
    expect(screen.getByTestId('photo-lightbox')).toHaveAttribute('data-kind', 'sticker');
  });

  it('a plain photo stays a polaroid with no postmark', () => {
    renderPage([base]);
    expect(screen.getByTestId('recap-collage')).not.toHaveAttribute('data-kind');
    expect(screen.queryByTestId('keepsake-postmark')).toBeNull();
    fireEvent.click(screen.getByRole('img'));
    expect(screen.getByTestId('photo-lightbox')).not.toHaveAttribute('data-kind');
  });
});

describe('MonthDayPage short entries', () => {
  it('writes a short plain entry on the page (no paper box); photo and long entries keep paper', () => {
    const short = { id: 's1', label: 'Check the ddl from gmail', durationMin: 60, color: 'hsl(var(--primary))', type: 'moment', timeLabel: '09:00' } as DayPageItem;
    const long = { id: 'l1', label: 'Draft the whole quarterly report and send it round', detail: 'with the figures', color: 'hsl(var(--primary))', type: 'moment', timeLabel: '10:00' } as DayPageItem;
    renderPage([short, long, base]);
    const looks = screen.getAllByTestId('recap-entry').map(e => e.getAttribute('data-look'));
    expect(looks).toEqual(['written', 'note', 'note']);
    const entries = screen.getAllByTestId('recap-entry');
    expect(entries[0].innerHTML).toContain('max-lg:!bg-transparent');
    expect(entries[1].innerHTML).not.toContain('max-lg:!bg-transparent');
  });
});
