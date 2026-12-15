import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k, setLang: () => {} }) }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));
vi.mock('@/hooks/useDues', () => ({ useDues: () => ({ dues: [] }) }));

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

beforeEach(() => localStorage.clear());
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

describe('SideNav More group', () => {
  it('lists What to eat after Notes and Upcoming and opens the food sheet', () => {
    const onTabChange = vi.fn();
    render(<SideNav activeTab="today" onTabChange={onTabChange} variant="panel" />);
    const items = screen.getAllByRole('button').filter((b) => /: /.test(b.getAttribute('aria-label') ?? ''));
    expect(items.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Notes: Lists & things to remember',
      'Upcoming: Deadlines & habits',
      'What to eat: Spin for a meal',
    ]);
    fireEvent.click(items[2]);
    expect(onTabChange).toHaveBeenCalledWith('food');
  });
});
