// Per-device dish list for the "What to eat" wheel. Lives in localStorage only
// (no backend); every access is guarded because storage can be blocked or corrupt.

export type DishArt = 'udon' | 'pho' | 'celery' | 'eggplant' | 'paofan' | 'pasta' | 'bowl';

export interface Dish {
  id: string;
  name: string;
  /** Chinese name, shown under the English one when present. */
  zh?: string;
  /** Short label for the wedge (the wheel has little room); falls back to `name`. */
  short?: string;
  art: DishArt;
}

export const FOOD_WHEEL_KEY = 'eol:food-wheel';
export const MAX_DISHES = 12;

export const SEED_DISHES: readonly Dish[] = [
  { id: 'udon', name: 'Udon', zh: '乌冬面', art: 'udon' },
  { id: 'pho', name: 'Vietnamese pho', short: 'Pho', zh: '越南粉', art: 'pho' },
  { id: 'celery', name: 'Celery & beef', short: 'Celery', zh: '芹菜炒肉', art: 'celery' },
  { id: 'eggplant', name: 'Eggplant & mince', short: 'Eggplant', zh: '茄丁肉末', art: 'eggplant' },
  { id: 'paofan', name: 'Pao fan', zh: '泡饭', art: 'paofan' },
  { id: 'pasta', name: 'Bolognese', zh: '意式肉酱意面', art: 'pasta' },
];

const ARTS: readonly string[] = ['udon', 'pho', 'celery', 'eggplant', 'paofan', 'pasta', 'bowl'];

function seed(): Dish[] {
  return SEED_DISHES.map((d) => ({ ...d }));
}

function isDish(v: unknown): v is Dish {
  if (!v || typeof v !== 'object') return false;
  const d = v as Record<string, unknown>;
  return (
    typeof d.id === 'string' && d.id !== '' &&
    typeof d.name === 'string' && d.name.trim() !== '' &&
    (d.zh === undefined || typeof d.zh === 'string') &&
    (d.short === undefined || typeof d.short === 'string') &&
    typeof d.art === 'string' && ARTS.includes(d.art)
  );
}

export function loadDishes(): Dish[] {
  try {
    const raw = localStorage.getItem(FOOD_WHEEL_KEY);
    if (raw == null) return seed();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return seed();
    const dishes = parsed.filter(isDish).slice(0, MAX_DISHES);
    // An empty wheel cannot spin; treat it as "nothing usable saved".
    return dishes.length >= 2 ? dishes : seed();
  } catch {
    return seed();
  }
}

export function saveDishes(dishes: readonly Dish[]): void {
  try {
    localStorage.setItem(FOOD_WHEEL_KEY, JSON.stringify(dishes));
  } catch {
    // Storage blocked or full: the list simply will not persist.
  }
}

/** Returns a new list with the dish appended; unchanged for blank, duplicate or over-limit names. */
export function addDish(dishes: readonly Dish[], rawName: string, makeId: () => string = defaultId): Dish[] {
  const name = rawName.trim().slice(0, 24);
  if (!name || dishes.length >= MAX_DISHES) return [...dishes];
  if (dishes.some((d) => d.name.toLowerCase() === name.toLowerCase() || d.zh === name)) return [...dishes];
  return [...dishes, { id: makeId(), name, art: 'bowl' }];
}

/** A wheel needs at least two wedges, so the last two dishes cannot be removed. */
export function removeDish(dishes: readonly Dish[], id: string): Dish[] {
  if (dishes.length <= 2) return [...dishes];
  return dishes.filter((d) => d.id !== id);
}

function defaultId(): string {
  return `c-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

/** Index of the winning wedge for a `random()` value in [0, 1). */
export function pickIndex(count: number, random: () => number = Math.random): number {
  if (count <= 0) return -1;
  const i = Math.floor(random() * count);
  return Math.min(count - 1, Math.max(0, i));
}

/**
 * Total clockwise rotation (degrees) that leaves wedge `index` under the top
 * pointer after `fromDeg`, with `turns` extra whole spins.
 */
export function targetRotation(fromDeg: number, index: number, count: number, turns = 5): number {
  const sweep = 360 / count;
  const centre = (index + 0.5) * sweep;
  const base = Math.ceil(fromDeg / 360) * 360;
  return base + turns * 360 + (360 - centre);
}

/**
 * Placement for a wedge label in the wheel's rest frame, where +x points from
 * the hub out through the wedge centre. Labels in the left half (centre angle
 * 180-360 degrees, clockwise from the top) would read upside-down, so they are
 * turned 180 degrees and run from the rim inward instead.
 * `x` is the label's anchor on the radial axis at distance `radius`.
 */
export function labelPlacement(centreDeg: number, radius: number): { flip: boolean; extraRotate: number; x: number; anchor: 'start' | 'end' } {
  const a = ((centreDeg % 360) + 360) % 360;
  const flip = a > 180;
  return flip
    ? { flip, extraRotate: 180, x: -radius, anchor: 'start' }
    : { flip, extraRotate: 0, x: radius, anchor: 'end' };
}
