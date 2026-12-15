import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FOOD_WHEEL_KEY, MAX_DISHES, SEED_DISHES, addDish, labelPlacement, loadDishes, pickIndex, removeDish, saveDishes, targetRotation,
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
