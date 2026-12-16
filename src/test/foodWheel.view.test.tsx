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
import { FOOD_WHEEL_KEY, stickDraft } from '@/lib/foodWheel';
import { pickRecapSticker } from '@/lib/recapSticker';
import { getMomentDisplayTags } from '@/lib/momentTags';
import { RecapSticker } from '@/components/views/today/RecapSticker';

const realMatchMedia = window.matchMedia;
const setReduced = (reduced: boolean) => {
  window.matchMedia = ((q: string) => ({
    matches: reduced && q.includes('reduce'), media: q, onchange: null,
    addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
};

beforeEach(() => { localStorage.clear(); toastSuccess.mockClear(); toastError.mockClear(); });
afterEach(() => { window.matchMedia = realMatchMedia; vi.useRealTimers(); });

const shuffleBtn = () => screen.getByRole('button', { name: 'Pick for me' });

describe('FoodWheelView', () => {
  it('lays every dish on the page as a die-cut sticker with its name', () => {
    render(<FoodWheelView />);
    const dishes = screen.getAllByTestId('food-dish');
    expect(dishes).toHaveLength(6);
    for (const name of ['Udon', 'Pho', 'Celery', 'Eggplant', 'Pao fan', 'Bolognese']) {
      expect(dishes.some((w) => w.textContent === name)).toBe(true);
    }
    expect(screen.getAllByTestId(/^dish-doodle-/).length).toBeGreaterThanOrEqual(6);
    expect(screen.queryByTestId('food-wheel-disc')).toBeNull();
  });

  it('with reduced motion, Pick for me jumps straight to the injected result', () => {
    setReduced(true);
    render(<FoodWheelView random={() => 0.5} />);
    fireEvent.click(shuffleBtn());
    // 0.5 * 6 -> index 3: Eggplant & mince.
    expect(within(screen.getByTestId('food-wheel-result')).getByTestId('food-wheel-result-name').textContent).toBe('Eggplant & mince');
    expect(screen.getAllByTestId('food-tape')).toHaveLength(2);
  });

  it('hops the tape from sticker to sticker, then settles on the pick', () => {
    vi.useFakeTimers();
    setReduced(false);
    render(<FoodWheelView random={() => 0} />);
    fireEvent.click(shuffleBtn());
    expect(screen.queryByTestId('food-wheel-result')).toBeNull();
    expect(screen.getByRole('button', { name: 'Picking…' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getAllByTestId('food-dish').filter((d) => d.dataset.hot === 'true')).toHaveLength(1);
    act(() => { vi.advanceTimersByTime(3000); });
    expect(screen.getByTestId('food-wheel-result-name').textContent).toBe('Udon');
    expect(screen.getAllByTestId('food-dish').filter((d) => d.dataset.hot === 'true').map((d) => d.textContent)).toEqual(['Udon']);
  });

  it('a dish tapped out of the draw is never picked, and two must stay in', () => {
    setReduced(true);
    render(<FoodWheelView random={() => 0} />);
    fireEvent.click(screen.getByRole('button', { name: 'Udon, in the draw' }));
    expect(screen.getByRole('button', { name: 'Udon, left out' }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(shuffleBtn());
    // Index 0 of the five that remain is now Pho.
    expect(screen.getByTestId('food-wheel-result-name').textContent).toBe('Vietnamese pho');
    for (const name of ['Vietnamese pho', 'Celery & beef', 'Eggplant & mince', 'Pao fan']) {
      fireEvent.click(screen.getByRole('button', { name: `${name}, in the draw` }));
    }
    expect(screen.getByText('Leave at least two dishes in')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Pick/ }).hasAttribute('disabled')).toBe(true);
  });

  it('the handwritten line only states what the page knows, and notices a repeat', () => {
    setReduced(true);
    render(<FoodWheelView random={() => 0} />);
    fireEvent.click(shuffleBtn());
    expect(screen.getByTestId('food-wheel-line').textContent).toMatch(/^Picked for (lunch|dinner), one of 6$/);
    fireEvent.click(screen.getByRole('button', { name: 'Pick again' }));
    expect(screen.getByTestId('food-wheel-line').textContent).toMatch(/^Again for (lunch|dinner), one of 6$/);
  });

  it('adds a dish as a new sticker with a generic bowl, and persists it', () => {
    render(<FoodWheelView />);
    fireEvent.change(screen.getByLabelText('Add a dish'), { target: { value: 'Dumplings' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/ }));
    expect(screen.getAllByTestId('food-dish')).toHaveLength(7);
    expect(screen.getAllByTestId('dish-doodle-bowl').length).toBeGreaterThanOrEqual(1);
    expect(localStorage.getItem(FOOD_WHEEL_KEY)).toContain('Dumplings');
  });

  it('removes a dish', () => {
    render(<FoodWheelView />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Udon' }));
    expect(screen.getAllByTestId('food-dish')).toHaveLength(5);
  });
});

describe('FoodWheelView journal look', () => {
  it('is a journal page: die-cut doodles, tape, no sparkle glyphs, no emoji, no card kit', () => {
    setReduced(true);
    render(<FoodWheelView random={() => 0} />);
    fireEvent.click(shuffleBtn());
    const root = screen.getByTestId('food-wheel');
    expect(screen.getAllByTestId('food-sticker')).toHaveLength(6);
    for (const doodle of root.querySelectorAll('[data-testid^="dish-doodle-"]')) {
      expect(doodle.querySelector('filter feMorphology')).not.toBeNull();
    }
    expect(screen.getByTestId('food-wheel-result-sticker').querySelector('[data-testid^="dish-doodle-"]')).not.toBeNull();
    expect(root.textContent).not.toMatch(/[✨✦✧⭐🌟]/u);
    expect(root.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(screen.getByRole('heading', { level: 1 }).className).toContain('font-handwriting');
    expect(screen.getByTestId('food-wheel-result').className).not.toContain('shadow');
    expect(screen.getByTestId('food-wheel-result').className).not.toContain('bg-card');
    // Tokens only: no hex or raw colour in the page chrome.
    expect(root.innerHTML).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  it('the landing sticker animation is switched off under prefers-reduced-motion', () => {
    const css = readFileSync('src/index.css', 'utf8');
    expect(css).toMatch(/\.food-stick \{\s*animation: foodStick 520ms/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.food-stick \{ animation: none;/);
  });

  it('renames a dish in place', () => {
    render(<FoodWheelView />);
    fireEvent.click(screen.getByRole('button', { name: 'Rename Udon' }));
    const input = screen.getByRole('textbox', { name: 'Rename Udon' });
    fireEvent.change(input, { target: { value: 'Cold udon' } });
    fireEvent.submit(input.closest('form')!);
    expect(screen.getAllByTestId('food-dish').some((w) => w.textContent === 'Cold udon')).toBe(true);
    expect(localStorage.getItem(FOOD_WHEEL_KEY)).toContain('Cold udon');
  });
});

describe('Stick on today', () => {
  const picked = (props: Partial<React.ComponentProps<typeof FoodWheelView>> = {}) => {
    setReduced(true);
    render(<FoodWheelView random={() => 0} {...props} />);
    fireEvent.click(shuffleBtn());
  };

  it('has no stick button until a dish is picked, then makes one moment titled with the dish, tagged meal + dish:udon', async () => {
    const onStickToday = vi.fn().mockResolvedValue({ id: 'm1' });
    setReduced(true);
    render(<FoodWheelView random={() => 0} onStickToday={onStickToday} onViewToday={() => {}} />);
    expect(screen.queryByTestId('food-wheel-stick')).toBeNull();
    fireEvent.click(shuffleBtn());
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stick on today' })); });
    expect(onStickToday).toHaveBeenCalledTimes(1);
    expect(onStickToday).toHaveBeenCalledWith({ text: 'Udon', photos: [], tags: ['meal', 'dish:udon'] });
    // The app jumps to the new sticker, so the toast has no "View in Today" action.
    expect(toastSuccess).toHaveBeenCalledWith('Stuck on today');
    expect(screen.getByTestId('food-wheel-stuck').textContent).toContain('Stuck on today');
  });

  it('a double tap makes one moment, and a new pick can be stuck again', async () => {
    let resolve!: (v: unknown) => void;
    const onStickToday = vi.fn(() => new Promise((r) => { resolve = r; }));
    picked({ onStickToday });
    const stick = screen.getByRole('button', { name: 'Stick on today' });
    fireEvent.click(stick);
    fireEvent.click(stick);
    await act(async () => { resolve({ id: 'm1' }); });
    expect(onStickToday).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Stick on today' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Pick again' }));
    expect(screen.getByRole('button', { name: 'Stick on today' })).toBeTruthy();
  });

  it('says so, and keeps the button, when the moment could not be created', async () => {
    picked({ onStickToday: vi.fn().mockResolvedValue(false) });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stick on today' })); });
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Stick on today' })).toBeTruthy();
  });

  it('the stuck dish wears its own doodle on the Recap, and the dish tag is not shown as a chip', () => {
    const { tags } = stickDraft('Pho', 'pho');
    expect(pickRecapSticker({ title: 'Pho', tags })).toBe('dish-pho');
    expect(pickRecapSticker({ title: 'Lunch with friends', tags: ['meal'] })).toBe('meal');
    expect(getMomentDisplayTags(tags)).toEqual(['meal']);
    render(<RecapSticker kind="dish-pho" color="hsl(0 0% 50%)" seed="m1" />);
    expect(screen.getByTestId('dish-doodle-pho')).toBeTruthy();
  });
});

describe('Plan it on today (timeline)', () => {
  const spun = (props: Partial<React.ComponentProps<typeof FoodWheelView>> = {}) => {
    setReduced(true);
    render(<FoodWheelView random={() => 0} {...props} />);
    fireEvent.click(shuffleBtn());
  };

  it('has no Eat button until there is a result, then adds the dish once with the next meal slot', async () => {
    const onEatToday = vi.fn().mockResolvedValue(true);
    setReduced(true);
    render(<FoodWheelView random={() => 0} onEatToday={onEatToday} onViewToday={() => {}} />);
    expect(screen.queryByTestId('food-wheel-eat')).toBeNull();
    fireEvent.click(shuffleBtn());
    const eat = screen.getByRole('button', { name: /Or plan it on today/ });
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
    const eat = screen.getByRole('button', { name: /Or plan it on today/ });
    fireEvent.click(eat);
    fireEvent.click(eat);
    await act(async () => { resolve(true); });
    expect(onEatToday).toHaveBeenCalledTimes(1);
    // Done: the button is gone, so a third tap cannot add it again either.
    expect(screen.queryByRole('button', { name: /Or plan it on today/ })).toBeNull();
    expect(screen.getByTestId('food-wheel-added').textContent).toMatch(/Planned for \d\d:\d\d/);
  });

  it('confirms with a toast whose "View in Today" action navigates', async () => {
    const onViewToday = vi.fn();
    spun({ onEatToday: vi.fn().mockResolvedValue(true), onViewToday });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Or plan it on today/ })); });
    expect(toastSuccess).toHaveBeenCalledTimes(1);
    const [message, options] = toastSuccess.mock.calls[0];
    expect(message).toMatch(/^Udon is on Today at \d\d:\d\d$/);
    expect(options.action.label).toBe('View in Today');
    options.action.onClick();
    expect(onViewToday).toHaveBeenCalledTimes(1);
  });

  it('keeps the button and says so when the todo could not be created', async () => {
    spun({ onEatToday: vi.fn().mockResolvedValue(false) });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Or plan it on today/ })); });
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Or plan it on today/ })).toBeTruthy();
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
