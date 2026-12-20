import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k, setLang: () => {} }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const mobile = { on: false };
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => mobile.on }));
vi.mock('@/components/ui/drawer', () => ({
  Drawer: ({ children, open }: { children: ReactNode; open: boolean }) => (open ? <>{children}</> : null),
  // The real vaul content is a Radix dialog: keep its role and pass the card's own props (testid, aria-label) through.
  DrawerContent: ({ children, overlayClassName: _o, ...props }: { children: ReactNode; overlayClassName?: string } & Record<string, unknown>) => <div role="dialog" {...props}>{children}</div>,
  DrawerTitle: ({ children, className }: { children: ReactNode; className?: string }) => <h2 className={className}>{children}</h2>,
}));

import { FoodDrawSheet } from '@/components/views/FoodDrawSheet';

const realMatchMedia = window.matchMedia;
beforeEach(() => {
  localStorage.clear();
  mobile.on = false;
  window.matchMedia = ((q: string) => ({
    matches: q.includes('reduce'), media: q, onchange: null,
    addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => { window.matchMedia = realMatchMedia; });

describe('FoodDrawSheet container', () => {
  it('renders nothing while closed', () => {
    render(<FoodDrawSheet open={false} onOpenChange={() => {}} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('desktop: no visible heading and no close cross; the dialog keeps its name, Esc and a tap on the backdrop close it', async () => {
    const onOpenChange = vi.fn();
    render(<FoodDrawSheet open onOpenChange={onOpenChange} />);
    const dialog = screen.getByRole('dialog', { name: 'What to eat today' });
    expect(dialog.getAttribute('data-testid')).toBe('food-draw-card');
    // The name is for screen readers only: nothing big written across the top of the card.
    for (const h of screen.queryAllByRole('heading')) expect(h.className).toContain('sr-only');
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    onOpenChange.mockClear();
    const overlay = document.querySelector('[data-testid="food-draw-backdrop"]')!;
    expect(overlay).not.toBeNull();
    // Radix starts listening for outside taps one tick after it opens.
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    fireEvent.pointerDown(overlay);
    fireEvent.click(overlay);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('phone: the same card in a bottom drawer, named for screen readers, with no close cross', () => {
    mobile.on = true;
    render(<FoodDrawSheet open onOpenChange={() => {}} />);
    expect(screen.getByRole('dialog', { name: 'What to eat today' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    for (const h of screen.queryAllByRole('heading')) expect(h.className).toContain('sr-only');
  });

  it('the result is a small sticky note with the dish sticker and name, then Stick on today (Draw again in the foot)', () => {
    render(<FoodDrawSheet open onOpenChange={() => {}} random={() => 0} onStickToday={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Draw a stick' }));
    const note = screen.getByTestId('food-wheel-result-sticker');
    expect(note.textContent).toBe('Udon');
    // Owner (2026-12-19): "抽出来为啥没有贴纸" — the pick shows its dish sticker, the same one the Recap gets.
    expect(note.querySelector('[data-sticker="dish-udon"]')).not.toBeNull();
    expect(note.className).toContain('note-tone');
    // The cup and the big "Draw again" under it give way to the note.
    expect(screen.queryByTestId('food-cup')).toBeNull();
    expect(screen.queryByTestId('food-wheel-line')).toBeNull();
    // Owner (2026-12-20): the buttons after a draw were too many. One action by the note; Draw again is a foot link.
    const actions = screen.getByTestId('food-wheel-actions');
    expect(within(actions).getAllByRole('button').map((b) => b.textContent)).toEqual(['Stick on today']);
    expect(screen.getByRole('button', { name: 'Draw again' }).getAttribute('data-testid')).toBe('food-wheel-again');
    // Long names wrap on the note instead of being cut.
    expect(screen.getByTestId('food-wheel-result-name').className).toContain('break-words');
    expect(screen.getByTestId('food-wheel-result-name').className).not.toContain('truncate');
  });

  it('with random=0 and reduced motion, drawing shows the deterministic dish, with no emoji', () => {
    render(<FoodDrawSheet open onOpenChange={() => {}} random={() => 0} />);
    fireEvent.click(screen.getByRole('button', { name: 'Draw a stick' }));
    expect(screen.getByTestId('food-wheel-result-name').textContent).toBe('Udon');
    const card = screen.getByTestId('food-draw-card');
    expect(card.textContent).not.toMatch(/✨|\p{Extended_Pictographic}/u);
    expect(screen.getByTestId('food-wheel-result').closest('[aria-live="polite"]')).not.toBeNull();
  });

  it('Stick on today calls onStickToday once on a double click, then closes the card', async () => {
    const onStickToday = vi.fn().mockResolvedValue({ id: 'm1' });
    const onOpenChange = vi.fn();
    render(<FoodDrawSheet open onOpenChange={onOpenChange} random={() => 0} onStickToday={onStickToday} />);
    fireEvent.click(screen.getByRole('button', { name: 'Draw a stick' }));
    const stick = screen.getByTestId('food-wheel-stick');
    await act(async () => { fireEvent.doubleClick(stick); fireEvent.click(stick); fireEvent.click(stick); });
    expect(onStickToday).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('the Edit dishes foot link swaps the card body in place: no second dialog', () => {
    render(<FoodDrawSheet open onOpenChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit dishes' }));
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.getByTestId('food-edit')).toBeTruthy();
    expect(screen.getByLabelText('Add a dish')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByTestId('food-edit')).toBeNull();
  });
});
