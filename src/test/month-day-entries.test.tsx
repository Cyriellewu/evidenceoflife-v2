import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/StorageImage', () => ({
  StorageImage: ({ src, alt, onClick, className }: { src: string; alt: string; onClick?: () => void; className?: string }) => (
    <img src={src} alt={alt} onClick={onClick} className={className} />
  ),
}));

import { MonthDayPage, type DayPageItem } from '@/components/Calendar/MonthDayPage';

// Owner (2026-12-18): in Calendar the words sat under the photo, and the Chinese
// was not in Recap's face. On a phone the Calendar day page now writes each entry
// the way phone Recap does: time, then the words in handwriting, then the prints
// across the column.
const items: DayPageItem[] = [
  { id: 'a', label: 'Morning reset', color: 'hsl(var(--primary))', type: 'moment', timeLabel: '06:45' },
  { id: 'z', label: '今天和平台团队做了很长的集成面试复盘，整理了需要继续跟进的所有事项。', color: 'hsl(var(--primary))', type: 'moment', timeLabel: '11:30' },
  { id: 'c', label: 'Cathedral steps', color: 'hsl(var(--primary))', type: 'moment', timeLabel: '08:22', photos: ['/p/c.jpg'], place: 'Gardens', detail: 'Before class, a long note that must never be cut short on the page.' },
  { id: 'r', label: 'River walk', color: 'hsl(var(--primary))', type: 'moment', timeLabel: '09:10', photos: ['/p/1.jpg', '/p/2.jpg', '/p/3.jpg', '/p/4.jpg'] },
];

function renderPhone() {
  // jsdom: no (min-width: 1024px) match, so this is the phone layout.
  return render(<MonthDayPage date={new Date('2026-04-08T12:00:00')} lang="en" items={items} onPrev={vi.fn()} onNext={vi.fn()} onOpenItem={vi.fn()} onAddToDay={vi.fn()} />);
}

const entryOf = (text: string) => screen.getByText(text).closest('[data-testid="recap-entry"]') as HTMLElement;
const follows = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('Calendar day page on a phone: words above the photos, as in Recap', () => {
  it('writes the time, then the words, then the prints, for one photo and for several', () => {
    renderPhone();
    for (const title of ['Cathedral steps', 'River walk']) {
      const entry = entryOf(title);
      const time = within(entry).getByTestId('recap-time');
      const words = within(entry).getByTestId('recap-words');
      const print = within(entry).getByTestId('recap-print');
      expect(follows(time, screen.getByText(title))).toBe(true);
      expect(follows(words, print)).toBe(true);
      expect(words.contains(print)).toBe(false);
    }
  });

  it('prints span the column: no half-width print beside an empty strip', () => {
    renderPhone();
    for (const title of ['Cathedral steps', 'River walk']) {
      const print = within(entryOf(title)).getByTestId('recap-print');
      expect(print).toHaveAttribute('data-full', 'true');
      expect(print.className).toContain('w-full');
      expect(print.className).not.toMatch(/w-\[(46|52|54|80)%\]|max-w-\[(190|210|230|300)px\]/);
      const collage = within(print).getByTestId('recap-collage');
      expect(collage.innerHTML).not.toContain('max-w-[300px]');
      // One print across the column is 4:3, so it does not fill the whole screen.
      if (title === 'Cathedral steps') expect(collage.innerHTML).toContain('aspect-[4/3]');
    }
  });

  it('titles, Chinese included, are in the Recap handwriting face', () => {
    renderPhone();
    for (const title of ['Morning reset', items[1].label, 'Cathedral steps']) {
      const el = screen.getByText(title);
      expect(el).toHaveAttribute('data-recap-title');
      expect(el.className).not.toMatch(/font-(medium|semibold|serif)/);
      expect(entryOf(title).className).toContain('[&_[data-recap-title]]:font-handwriting');
    }
  });

  it('no boxed cards, no hour ruler, nothing cut short', () => {
    renderPhone();
    const page = screen.getByTestId('month-day-recap');
    expect(page.querySelector('.recap-card')).toBeNull();
    expect(screen.queryByTestId('recap-ruler')).toBeNull();
    expect(screen.queryByTestId('recap-mini-card')).toBeNull();
    for (const words of screen.getAllByTestId('recap-words')) expect(words.outerHTML).not.toMatch(/line-clamp|truncate/);
    expect(screen.getByText(/must never be cut short/)).toBeInTheDocument();
  });
});
