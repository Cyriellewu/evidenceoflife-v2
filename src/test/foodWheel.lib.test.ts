import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FOOD_WHEEL_KEY, MAX_DISHES, SEED_DISHES, addDish, addMealToDay, labelPlacement, loadDishes, nextMealSlot, pickIndex, removeDish, renameDish, saveDishes, slotClock, targetRotation,
} from '@/lib/foodWheel';

beforeEach(() => localStorage.clear());

describe('foodWheel list', () => {
  it('seeds the six home dishes', () => {
    const dishes = loadDishes();
    expect(dishes.map((d) => d.zh)).toEqual(['乌冬面', '越南粉', '芹菜炒肉', '茄丁肉末', '泡饭', '意式肉酱意面']);
    expect(dishes).toHaveLength(SEED_DISHES.length);
  });

  it('adds with a generic bowl, rejects blanks and duplicates, and persists', () => {
    let dishes = addDish(loadDishes(), '  Dumplings ', () => 'c-1');
    expect(dishes).toHaveLength(7);
    expect(dishes[6]).toEqual({ id: 'c-1', name: 'Dumplings', art: 'bowl' });
    expect(addDish(dishes, '   ')).toHaveLength(7);
    expect(addDish(dishes, 'dumplings')).toHaveLength(7);
    saveDishes(dishes);
    expect(loadDishes().map((d) => d.name)).toContain('Dumplings');
    dishes = removeDish(dishes, 'c-1');
    saveDishes(dishes);
    expect(loadDishes()).toHaveLength(6);
  });

  it('caps the list and keeps at least two dishes', () => {
    let dishes = loadDishes();
    for (let i = 0; i < 20; i++) dishes = addDish(dishes, `Dish ${i}`, () => `x${i}`);
    expect(dishes).toHaveLength(MAX_DISHES);
    expect(removeDish(dishes.slice(0, 2), dishes[0].id)).toHaveLength(2);
  });

  it('falls back to the seed on corrupt or unusable storage', () => {
    for (const raw of ['{not json', '{"a":1}', '[]', '[{"id":"a"}]', 'null']) {
      localStorage.setItem(FOOD_WHEEL_KEY, raw);
      expect(loadDishes()).toHaveLength(6);
    }
  });

  it('survives a throwing localStorage', () => {
    const get = vi_spy('getItem');
    const set = vi_spy('setItem');
    expect(loadDishes()).toHaveLength(6);
    expect(() => saveDishes(loadDishes())).not.toThrow();
    get.mockRestore();
    set.mockRestore();
  });
});

describe('foodWheel pick', () => {
  it('maps the injected random onto the right wedge', () => {
    expect(pickIndex(6, () => 0)).toBe(0);
    expect(pickIndex(6, () => 0.17)).toBe(1);
    expect(pickIndex(6, () => 0.5)).toBe(3);
    expect(pickIndex(6, () => 0.999999)).toBe(5);
    expect(pickIndex(0)).toBe(-1);
  });

  it('rotates so the winning wedge centre ends under the top pointer', () => {
    for (const [from, idx] of [[0, 0], [0, 3], [725, 5], [91, 2]] as const) {
      const total = targetRotation(from, idx, 6);
      expect(total).toBeGreaterThan(from + 5 * 360 - 1);
      const centre = (idx + 0.5) * 60;
      expect((((total + centre) % 360) + 360) % 360).toBeCloseTo(0, 6);
    }
  });
});

function vi_spy(method: 'getItem' | 'setItem') {
  return vi.spyOn(Storage.prototype, method).mockImplementation(() => { throw new Error('blocked'); });
}

describe('foodWheel label placement', () => {
  it('keeps right-half labels as is and turns left-half labels so they read upright', () => {
    for (const centre of [30, 90, 150]) {
      expect(labelPlacement(centre, 86)).toEqual({ flip: false, extraRotate: 0, x: 86, anchor: 'end' });
    }
    for (const centre of [210, 270, 330]) {
      expect(labelPlacement(centre, 86)).toEqual({ flip: true, extraRotate: 180, x: -86, anchor: 'start' });
    }
  });

  it('flips exactly the wedges of the six-dish wheel on the left (Pao fan, Pho... by index 3-5)', () => {
    const flips = [0, 1, 2, 3, 4, 5].map((i) => labelPlacement((i + 0.5) * 60, 86).flip);
    expect(flips).toEqual([false, false, false, true, true, true]);
  });
});


describe('renameDish', () => {
  it('renames the shown name, drops the stale short label, and rejects blanks and clashes', () => {
    const dishes = loadDishes();
    const renamed = renameDish(dishes, 'pho', 'Beef pho');
    expect(renamed.find((d) => d.id === 'pho')).toMatchObject({ name: 'Beef pho', zh: '越南粉' });
    expect(renamed.find((d) => d.id === 'pho')?.short).toBeUndefined();
    expect(renameDish(dishes, 'pho', '   ')).toEqual(dishes);
    expect(renameDish(dishes, 'pho', 'udon')).toEqual(dishes);
  });

  it('renames the Chinese name when that is the one on screen', () => {
    const renamed = renameDish(loadDishes(), 'udon', '炒乌冬', 'zh');
    expect(renamed.find((d) => d.id === 'udon')).toMatchObject({ name: 'Udon', zh: '炒乌冬' });
  });
});

describe('nextMealSlot', () => {
  const at = (h: number, m = 0) => new Date(2026, 5, 10, h, m);
  const clock = (d: Date) => { const s = nextMealSlot(d); return `${s.kind} ${slotClock(s.startMin)}-${slotClock(s.endMin)}`; };

  it('picks lunch at 12:00 before noon and dinner at 18:30 in the afternoon', () => {
    expect(clock(at(8, 5))).toBe('lunch 12:00-12:45');
    expect(clock(at(11, 59))).toBe('lunch 12:00-12:45');
    expect(clock(at(14, 0))).toBe('dinner 18:30-19:15');
    expect(clock(at(17, 40))).toBe('dinner 18:30-19:15');
  });

  it('while it is still lunchtime or already dinner, starts at the next quarter hour', () => {
    expect(clock(at(12, 10))).toBe('lunch 12:15-13:00');
    expect(clock(at(13, 50))).toBe('lunch 14:00-14:45');
    expect(clock(at(19, 7))).toBe('dinner 19:15-20:00');
    expect(clock(at(23, 50))).toBe('dinner 22:30-23:15');
  });
});

describe('addMealToDay', () => {
  const day = new Date(2026, 5, 10, 9, 0);

  it('creates one planned todo titled with the dish, then tags it meal', async () => {
    const addTodo = vi.fn().mockResolvedValue({ id: 't1' });
    const updateTodo = vi.fn().mockResolvedValue(true);
    const ok = await addMealToDay({ addTodo, updateTodo }, 'Udon', day, nextMealSlot(day));
    expect(ok).toBe(true);
    expect(addTodo).toHaveBeenCalledTimes(1);
    const [title, segment, due, options] = addTodo.mock.calls[0];
    expect(title).toBe('Udon');
    expect(segment).toBe('afternoon');
    expect(due).toBeUndefined();
    expect(new Date(options.plan_started_at).getHours()).toBe(12);
    expect(new Date(options.plan_started_at).getDate()).toBe(10);
    expect(new Date(options.plan_ended_at).getTime() - new Date(options.plan_started_at).getTime()).toBe(45 * 60_000);
    expect(updateTodo).toHaveBeenCalledWith('t1', { tags: ['meal'] });
  });

  it('puts an evening meal in the evening segment', async () => {
    const addTodo = vi.fn().mockResolvedValue({ id: 't2' });
    await addMealToDay({ addTodo, updateTodo: vi.fn() }, '乌冬面', new Date(2026, 5, 10, 15, 0), nextMealSlot(new Date(2026, 5, 10, 15, 0)));
    expect(addTodo.mock.calls[0][1]).toBe('evening');
  });

  it('reports failure and tags nothing when the todo was not created', async () => {
    const updateTodo = vi.fn();
    expect(await addMealToDay({ addTodo: vi.fn().mockResolvedValue(null), updateTodo }, 'Udon', day, nextMealSlot(day))).toBe(false);
    expect(updateTodo).not.toHaveBeenCalled();
  });
});
