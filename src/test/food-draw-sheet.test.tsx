import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k, setLang: () => {} }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const mobile = { on: false };
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => mobile.on }));
vi.mock('@/components/ui/drawer', () => ({
  Drawer: ({ children, open }: { children: ReactNode; open: boolean }) => (open ? <div role="dialog" aria-label="What to eat today">{children}</div> : null),
  DrawerContent: ({ children }: { children: ReactNode }) => <div data-testid="food-draw-card">{children}</div>,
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

  it('desktop: a dialog named "What to eat today"; Esc and the close button close it', () => {
    const onOpenChange = vi.fn();
    render(<FoodDrawSheet open onOpenChange={onOpenChange} />);
    const dialog = screen.getByRole('dialog', { name: 'What to eat today' });
    expect(dialog.getAttribute('data-testid')).toBe('food-draw-card');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    onOpenChange.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('phone: the same card in a bottom drawer, with a visible Close button', () => {
    mobile.on = true;
    const onOpenChange = vi.fn();
    render(<FoodDrawSheet open onOpenChange={onOpenChange} />);
    expect(screen.getByRole('dialog', { name: 'What to eat today' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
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
