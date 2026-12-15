import { readFileSync } from 'node:fs';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k, setLang: () => {} }) }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));
vi.mock('@/hooks/useDues', () => ({ useDues: () => ({ dues: [] }) }));
const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock('sonner', () => ({ toast: { success: (...a: unknown[]) => toastSuccess(...a), error: (...a: unknown[]) => toastError(...a) } }));

import { FoodWheelView } from '@/components/views/FoodWheelView';
import { SideNav } from '@/components/SideNav';
import { FOOD_WHEEL_KEY } from '@/lib/foodWheel';

const realMatchMedia = window.matchMedia;
const setReduced = (reduced: boolean) => {
  window.matchMedia = ((q: string) => ({
    matches: reduced && q.includes('reduce'), media: q, onchange: null,
    addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
};

beforeEach(() => { localStorage.clear(); toastSuccess.mockClear(); toastError.mockClear(); });
afterEach(() => { window.matchMedia = realMatchMedia; vi.useRealTimers(); });

describe('FoodWheelView', () => {
  it('renders six wedges with their names', () => {
    render(<FoodWheelView />);
    const wedges = screen.getAllByTestId('food-wedge');
    expect(wedges).toHaveLength(6);
    for (const name of ['Udon', 'Pho', 'Celery', 'Eggplant', 'Pao fan', 'Bolognese']) {
      expect(wedges.some((w) => w.textContent === name)).toBe(true);
    }
    expect(screen.getAllByTestId(/^dish-doodle-/).length).toBeGreaterThanOrEqual(6);
  });

  it('with reduced motion, Spin jumps straight to the injected result', () => {
    setReduced(true);
    render(<FoodWheelView random={() => 0.5} />);
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    // 0.5 * 6 -> index 3: Eggplant & mince.
    expect(within(screen.getByTestId('food-wheel-result')).getByTestId('food-wheel-result-name').textContent).toBe('Eggplant & mince');
    expect(screen.getByTestId('food-wheel-disc').style.transition).toBe('none');
  });

  it('animates, then reveals the result after the spin', () => {
    vi.useFakeTimers();
    setReduced(false);
    render(<FoodWheelView random={() => 0} />);
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(screen.queryByTestId('food-wheel-result')).toBeNull();
    expect(screen.getByTestId('food-wheel-disc').style.transition).toContain('2600ms');
    act(() => { vi.advanceTimersByTime(2800); });
    expect(screen.getByTestId('food-wheel-result-name').textContent).toBe('Udon');
  });

  it('adds a dish as a new wedge with a generic bowl, and persists it', () => {
    render(<FoodWheelView />);
    fireEvent.change(screen.getByLabelText('Add a dish'), { target: { value: 'Dumplings' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/ }));
    expect(screen.getAllByTestId('food-wedge')).toHaveLength(7);
    expect(screen.getAllByTestId('dish-doodle-bowl').length).toBeGreaterThanOrEqual(1);
    expect(localStorage.getItem(FOOD_WHEEL_KEY)).toContain('Dumplings');
  });

  it('removes a dish', () => {
    render(<FoodWheelView />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Udon' }));
    expect(screen.getAllByTestId('food-wedge')).toHaveLength(5);
  });
});

describe('FoodWheelView redesign', () => {
  it('is a hand-drawn plate: die-cut dish stickers, no sparkle glyphs, no emoji icons', () => {
    setReduced(true);
    render(<FoodWheelView random={() => 0} />);
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    const root = screen.getByTestId('food-wheel');
    // One sticker per wedge, plus the large landed one, each with the white die-cut filter.
    expect(screen.getAllByTestId('food-sticker')).toHaveLength(6);
    for (const doodle of root.querySelectorAll('[data-testid^="dish-doodle-"]')) {
      expect(doodle.querySelector('filter feMorphology')).not.toBeNull();
    }
    expect(screen.getByTestId('food-wheel-result-sticker').querySelector('[data-testid^="dish-doodle-"]')).not.toBeNull();
    // No sparkles (the old result card drew a plus/star row) and no emoji as icons.
    expect(root.textContent).not.toMatch(/[✨✦✧⭐🌟]/u);
    expect(root.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
    // The caption uses the journal hand, not a generic card.
    expect(screen.getByRole('heading', { level: 1 }).className).toContain('font-handwriting');
    expect(screen.getByTestId('food-wheel-result').className).not.toContain('shadow');
    expect(screen.getByTestId('food-wheel-result').className).not.toContain('bg-card');
  });

  it('with reduced motion the result appears at once and the disc never transitions', () => {
    setReduced(true);
    render(<FoodWheelView random={() => 0} />);
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    expect(screen.getByTestId('food-wheel-disc').style.transition).toBe('none');
    expect(screen.getByTestId('food-wheel-result-name').textContent).toBe('Udon');
  });

  it('the landing sticker animation is switched off under prefers-reduced-motion', () => {
    const css = readFileSync('src/index.css', 'utf8');
    expect(css).toMatch(/\.food-stick \{\s*animation: foodStick 520ms/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.food-stick \{ animation: none;/);
  });

  it('renames a dish in place without moving the plate', () => {
    render(<FoodWheelView />);
    fireEvent.click(screen.getByRole('button', { name: 'Rename Udon' }));
    const input = screen.getByRole('textbox', { name: 'Rename Udon' });
    fireEvent.change(input, { target: { value: 'Cold udon' } });
    fireEvent.submit(input.closest('form')!);
    expect(screen.getAllByTestId('food-wedge').some((w) => w.textContent === 'Cold udon')).toBe(true);
    expect(localStorage.getItem(FOOD_WHEEL_KEY)).toContain('Cold udon');
  });
});

describe('Eat this today', () => {
  const spun = (props: Partial<React.ComponentProps<typeof FoodWheelView>> = {}) => {
    setReduced(true);
    render(<FoodWheelView random={() => 0} {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
  };

  it('has no Eat button until there is a result, then adds the dish once with the next meal slot', async () => {
    const onEatToday = vi.fn().mockResolvedValue(true);
    setReduced(true);
    render(<FoodWheelView random={() => 0} onEatToday={onEatToday} onViewToday={() => {}} />);
    expect(screen.queryByTestId('food-wheel-eat')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
    const eat = screen.getByRole('button', { name: /Eat this today/ });
    expect(eat.textContent).toMatch(/(Lunch|Dinner) \d\d:\d\d/);
    await act(async () => { fireEvent.click(eat); });
    expect(onEatToday).toHaveBeenCalledTimes(1);
    const [title, slot] = onEatToday.mock.calls[0];
    expect(title).toBe('Udon');
    expect(['lunch', 'dinner']).toContain(slot.kind);
    expect(slot.endMin - slot.startMin).toBe(45);
  });

  it('a double tap makes one entry', async () => {
    let resolve!: (ok: boolean) => void;
    const onEatToday = vi.fn(() => new Promise<boolean>((r) => { resolve = r; }));
    spun({ onEatToday });
    const eat = screen.getByRole('button', { name: /Eat this today/ });
    fireEvent.click(eat);
    fireEvent.click(eat);
    await act(async () => { resolve(true); });
    expect(onEatToday).toHaveBeenCalledTimes(1);
    // Done: the button is gone, so a third tap cannot add it again either.
    expect(screen.queryByRole('button', { name: /Eat this today/ })).toBeNull();
    expect(screen.getByTestId('food-wheel-added').textContent).toMatch(/On Today at \d\d:\d\d/);
  });

  it('confirms with a toast whose "View in Today" action navigates', async () => {
    const onViewToday = vi.fn();
    spun({ onEatToday: vi.fn().mockResolvedValue(true), onViewToday });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Eat this today/ })); });
    expect(toastSuccess).toHaveBeenCalledTimes(1);
    const [message, options] = toastSuccess.mock.calls[0];
    expect(message).toMatch(/^Udon is on Today at \d\d:\d\d$/);
    expect(options.action.label).toBe('View in Today');
    options.action.onClick();
    expect(onViewToday).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Open Today' }));
    expect(onViewToday).toHaveBeenCalledTimes(2);
  });

  it('keeps the button and says so when the todo could not be created', async () => {
    spun({ onEatToday: vi.fn().mockResolvedValue(false) });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Eat this today/ })); });
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Eat this today/ })).toBeTruthy();
  });
});

describe('SideNav More group', () => {
  it('lists What to eat after Notes and Upcoming and opens the food sheet', () => {
    const onTabChange = vi.fn();
    render(<SideNav activeTab="today" onTabChange={onTabChange} variant="panel" />);
    const labels = ['Notes', 'Upcoming', 'What to eat', 'Postmarks'];
    const items = labels.map((name) => screen.getByRole('button', { name }));
    expect(screen.queryByRole('button', { name: /Sticker maker/ })).toBeNull();
    expect(screen.queryByText('Spin for a meal')).toBeNull();
    // document order: Notes, Upcoming, What to eat, Postmarks
    const all = screen.getAllByRole('button');
    expect(items.map((i) => all.indexOf(i))).toEqual([...items.map((i) => all.indexOf(i))].sort((x, y) => x - y));
    fireEvent.click(items[2]);
    expect(onTabChange).toHaveBeenCalledWith('food');
  });
});
