import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { OnThisDayCard } from '@/components/views/today/OnThisDayCard';
import { LanguageProvider } from '@/hooks/useLanguage';
import type { Moment } from '@/types';

vi.mock('@/components/StorageImage', () => ({
  StorageImage: ({ className }: { className?: string }) => <img data-testid="otd-photo" alt="" className={className} />,
}));

const memory = {
  id: 'm1',
  date: '2025-06-01',
  text: 'A warm evening on the roof',
  emoji: '🌇',
  photos: ['data:image/png;base64,AAAA'],
  createdAt: '2025-06-01T19:00:00.000Z',
} as Moment;

function renderCard(onRevisit = vi.fn()) {
  render(
    <LanguageProvider>
      <OnThisDayCard moments={[memory]} selectedDate={new Date(2026, 5, 1)} onRevisit={onRevisit} />
    </LanguageProvider>,
  );
  return onRevisit;
}

describe('On this day is written on the page, not boxed', () => {
  it('has no border, fill, shadow or rounded box, and its title matches Route', () => {
    renderCard();
    const card = screen.getByTestId('on-this-day-card');
    const cls = card.className;
    expect(cls).not.toMatch(/(^|\s)(border|bg-|shadow|rounded)/);
    expect(cls).not.toMatch(/#|gradient/);
    const title = screen.getByRole('heading', { name: /on this day/i });
    expect(title.className).toContain('text-headline');
    expect(title.className).toContain('text-foreground');
  });

  it('keeps the photo as a print and the whole card as a 44px tap target that revisits', () => {
    const onRevisit = renderCard();
    expect(screen.getByTestId('otd-photo').className).toMatch(/rounded/);
    const card = screen.getByTestId('on-this-day-card');
    expect(card.className).toContain('min-h-[44px]');
    fireEvent.click(card);
    expect(onRevisit).toHaveBeenCalledWith('2025-06-01');
  });

  it('uses no hex colours in the card markup', () => {
    renderCard();
    expect(screen.getByTestId('on-this-day-card').outerHTML).not.toMatch(/#[0-9a-fA-F]{3,6}/);
  });
});
