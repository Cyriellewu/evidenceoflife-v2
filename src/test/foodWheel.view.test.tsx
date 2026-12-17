import { readFileSync } from 'node:fs';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k, setLang: () => {} }) }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));
vi.mock('@/hooks/useDues', () => ({ useDues: () => ({ dues: [] }) }));
const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock('sonner', () => ({ toast: { success: (...a: unknown[]) => toastSuccess(...a), error: (...a: unknown[]) => toastError(...a) } }));

import { FoodDrawSheet } from '@/components/views/FoodDrawSheet';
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

const R = (props: Partial<React.ComponentProps<typeof FoodDrawSheet>> = {}) => <FoodDrawSheet open onOpenChange={() => {}} {...props} />;
const drawBtn = () => screen.getByRole('button', { name: 'Draw a stick' });
const openEdit = () => fireEvent.click(screen.getByRole('button', { name: 'Edit dishes' }));

describe('FoodDrawSheet', () => {
  it('shows one stick cup as the centre, not a grid of every dish', () => {
    render(R());
    expect(screen.getByTestId('food-cup')).toBeTruthy();
    expect(screen.queryAllByTestId('food-sticker')).toHaveLength(0);
    expect(screen.queryAllByTestId(/^dish-doodle-/)).toHaveLength(0);
    expect(screen.queryByTestId('food-wheel-result')).toBeNull();
  });

  it('with reduced motion, drawing jumps straight to the injected result as a small taped note with only the name', () => {
    setReduced(true);
    render(R({ random: () => 0.5 }));
    fireEvent.click(drawBtn());
    // 0.5 * 6 -> index 3: Eggplant & mince, shown in full.
    expect(within(screen.getByTestId('food-wheel-result')).getByTestId('food-wheel-result-name').textContent).toBe('Eggplant & mince');
    expect(screen.getAllByTestId('food-tape')).toHaveLength(1);
    expect(screen.getByTestId('food-wheel-result-sticker').textContent).toBe('Eggplant & mince');
    expect(screen.queryAllByTestId(/^dish-doodle-/)).toHaveLength(0);
  });

  it('shakes the cup, then a stick comes out and the slip settles on the pick', () => {
    vi.useFakeTimers();
    setReduced(false);
    render(R({ random: () => 0 }));
    fireEvent.click(drawBtn());
    expect(screen.queryByTestId('food-wheel-result')).toBeNull();
    expect(screen.getByRole('button', { name: 'Shaking…' }).hasAttribute('disabled')).toBe(true);
    expect(document.querySelector('.food-cup-rattle')).not.toBeNull();
    act(() => { vi.advanceTimersByTime(700); });
    // The cup gives way to the note.
    expect(document.querySelector('.food-cup-rattle')).toBeNull();
    expect(screen.queryByTestId('food-cup')).toBeNull();
    expect(screen.getByTestId('food-wheel-result-name').textContent).toBe('Udon');
  });

  it('a dish left out in Edit dishes is never drawn, and two must stay in', () => {
    setReduced(true);
    render(R({ random: () => 0 }));
    openEdit();
    fireEvent.click(screen.getByRole('button', { name: 'Udon, in the draw' }));
    expect(screen.getByRole('button', { name: 'Udon, left out' }).getAttribute('aria-pressed')).toBe('false');
    for (const name of ['Vietnamese pho', 'Celery & beef', 'Eggplant & mince']) {
      fireEvent.click(screen.getByRole('button', { name: `${name}, in the draw` }));
    }
    // Two left in (Pao fan, Bolognese): a third cannot be left out.
    fireEvent.click(screen.getByRole('button', { name: 'Pao fan, in the draw' }));
    expect(screen.getByRole('button', { name: 'Pao fan, in the draw' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(drawBtn());
    expect(screen.getByTestId('food-wheel-result-name').textContent).toBe('Pao fan');
  });

  it('Draw again, under the note, draws a new pick onto the same small note', () => {
    setReduced(true);
    const picks = [0, 0.5];
    render(R({ random: () => picks.shift() ?? 0 }));
    fireEvent.click(drawBtn());
    expect(screen.getByTestId('food-wheel-result-name').textContent).toBe('Udon');
    fireEvent.click(screen.getByRole('button', { name: 'Draw again' }));
    expect(screen.getByTestId('food-wheel-result-name').textContent).toBe('Eggplant & mince');
    expect(screen.getAllByTestId('food-wheel-result-sticker')).toHaveLength(1);
  });

  it('adds a dish with a generic bowl, and persists it', () => {
    render(R());
    openEdit();
    fireEvent.change(screen.getByLabelText('Add a dish'), { target: { value: 'Dumplings' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/ }));
    expect(screen.getAllByTestId('food-dish')).toHaveLength(7);
    expect(localStorage.getItem(FOOD_WHEEL_KEY)).toContain('Dumplings');
  });

  it('removes a dish', () => {
    render(R());
    openEdit();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Udon' }));
    expect(screen.getAllByTestId('food-dish')).toHaveLength(5);
  });
});

describe('FoodDrawSheet journal look', () => {
  it('is hand-made: a doodled cup, a taped sticky note, no sparkle glyphs, no emoji, no card kit', () => {
    setReduced(true);
    render(R({ random: () => 0 }));
    expect(screen.getByTestId('food-cup').querySelector('filter feTurbulence')).not.toBeNull();
    fireEvent.click(drawBtn());
    const root = screen.getByTestId('food-wheel');
    const note = screen.getByTestId('food-wheel-result-sticker');
    expect(note.className).toContain('note-tone');
    expect(note.querySelector('[data-testid="food-tape"]')).not.toBeNull();
    expect(root.textContent).not.toMatch(/[✨✦✧⭐🌟]/u);
    expect(root.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
    // The card's name is for screen readers only.
    expect(screen.getByRole('heading', { level: 2, name: 'What to eat today' }).className).toContain('sr-only');
    expect(screen.getByTestId('food-wheel-result').className).not.toContain('shadow');
    expect(screen.getByTestId('food-wheel-result').className).not.toContain('bg-card');
    // Tokens only: no hex or raw colour in the card chrome.
    expect(root.innerHTML).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(root.innerHTML).not.toMatch(/gradient/i);
  });

  it('shows one language only: the dish name is not repeated in the other', () => {
    setReduced(true);
    render(R({ random: () => 0 }));
    fireEvent.click(drawBtn());
    expect(screen.queryByText('乌冬面')).toBeNull();
  });

  it('the cup, stick and slip animations are switched off under prefers-reduced-motion', () => {
    const css = readFileSync('src/index.css', 'utf8');
    expect(css).toMatch(/\.food-stick \{\s*animation: foodStick 520ms/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.food-stick \{ animation: none;[^}]*\}\s*\.food-cup-rattle, \.food-stick-rise \{ animation: none; \}/);
  });

  it('renames a dish in place', () => {
    render(R());
    openEdit();
    fireEvent.click(screen.getByRole('button', { name: 'Rename Udon' }));
    const input = screen.getByRole('textbox', { name: 'Rename Udon' });
    fireEvent.change(input, { target: { value: 'Cold udon' } });
    fireEvent.submit(input.closest('form')!);
    expect(screen.getByRole('button', { name: 'Rename Cold udon' })).toBeTruthy();
    expect(localStorage.getItem(FOOD_WHEEL_KEY)).toContain('Cold udon');
  });
});

describe('Stick on today', () => {
  const picked = (props: Partial<React.ComponentProps<typeof FoodDrawSheet>> = {}) => {
    setReduced(true);
    render(R({ random: () => 0, ...props }));
    fireEvent.click(drawBtn());
  };

  it('has no stick button until a dish is picked, then makes one moment titled with the dish, tagged meal + dish:udon', async () => {
    const onStickToday = vi.fn().mockResolvedValue({ id: 'm1' });
    const onOpenChange = vi.fn();
    setReduced(true);
    render(R({ random: () => 0, onStickToday, onOpenChange }));
    expect(screen.queryByTestId('food-wheel-stick')).toBeNull();
    fireEvent.click(drawBtn());
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stick on today' })); });
    expect(onStickToday).toHaveBeenCalledTimes(1);
    expect(onStickToday).toHaveBeenCalledWith({ text: 'Udon', photos: [], tags: ['meal', 'dish:udon'] });
    // The card closes onto the Recap, where the sticker has landed, so the toast has no "View in Today" action.
    expect(toastSuccess).toHaveBeenCalledWith('Stuck on today');
    expect(onOpenChange).toHaveBeenCalledWith(false);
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
    fireEvent.click(screen.getByRole('button', { name: 'Draw again' }));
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
  const spun = (props: Partial<React.ComponentProps<typeof FoodDrawSheet>> = {}) => {
    setReduced(true);
    render(R({ random: () => 0, ...props }));
    fireEvent.click(drawBtn());
  };

  it('has no Eat button until there is a result, then adds the dish once with the next meal slot', async () => {
    const onEatToday = vi.fn().mockResolvedValue(true);
    setReduced(true);
    render(R({ random: () => 0, onEatToday }));
    expect(screen.queryByTestId('food-wheel-eat')).toBeNull();
    fireEvent.click(drawBtn());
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

  it('confirms with a plain toast (no "View in Today": the card stays over the Recap)', async () => {
    spun({ onEatToday: vi.fn().mockResolvedValue(true) });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Or plan it on today/ })); });
    expect(toastSuccess).toHaveBeenCalledTimes(1);
    expect(toastSuccess.mock.calls[0]).toHaveLength(1);
    expect(toastSuccess.mock.calls[0][0]).toMatch(/^Udon is on Today at \d\d:\d\d$/);
  });

  it('keeps the button and says so when the todo could not be created', async () => {
    spun({ onEatToday: vi.fn().mockResolvedValue(false) });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Or plan it on today/ })); });
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Or plan it on today/ })).toBeTruthy();
  });
});

describe('SideNav second group', () => {
  it('holds only Notes: What to eat is a card opened from the Recap, not a rail row', () => {
    const onTabChange = vi.fn();
    render(<SideNav activeTab="today" onTabChange={onTabChange} variant="panel" />);
    fireEvent.click(screen.getByRole('button', { name: 'Notes' }));
    expect(onTabChange).toHaveBeenCalledWith('notes');
    for (const name of ['What to eat', 'Upcoming', 'Postmarks']) expect(screen.queryByRole('button', { name })).toBeNull();
    expect(screen.queryByRole('button', { name: /Sticker maker/ })).toBeNull();
    expect(screen.queryByText('Spin for a meal')).toBeNull();
  });
});
