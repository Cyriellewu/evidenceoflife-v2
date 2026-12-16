// Per-device dish list for the "What to eat" wheel. Lives in localStorage only
// (no backend); every access is guarded because storage can be blocked or corrupt.

import { DISH_TAG_PREFIX } from '@/lib/recapSticker';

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

/** Returns a new list with one dish renamed; unchanged for blank or duplicate names. Edits `zh` or `name` (whichever the person sees). */
export function renameDish(dishes: readonly Dish[], id: string, rawName: string, field: 'name' | 'zh' = 'name'): Dish[] {
  const name = rawName.trim().slice(0, 24);
  const target = dishes.find((d) => d.id === id);
  if (!name || !target) return [...dishes];
  const clash = dishes.some((d) => d.id !== id && (d.name.toLowerCase() === name.toLowerCase() || d.zh === name));
  if (clash) return [...dishes];
  return dishes.map((d) => {
    if (d.id !== id) return d;
    if (field === 'zh' && d.zh) return { ...d, zh: name };
    // The wedge's short label belonged to the old name.
    const { short: _short, ...rest } = d;
    return { ...rest, name };
  });
}

/* ---- Eat this today: the meal that lands on the Today timeline ---- */

export interface MealSlot {
  kind: 'lunch' | 'dinner';
  /** Minutes after local midnight. */
  startMin: number;
  endMin: number;
}

export const MEAL_MINUTES = 45;
const LUNCH_AT = 12 * 60;
const DINNER_AT = 18 * 60 + 30;

const roundUp15 = (m: number) => Math.ceil(m / 15) * 15;

/**
 * The next sensible meal for `now`: lunch at 12:00 until then, lunch "now" while
 * it is still lunchtime (to 14:00), dinner at 18:30 in the afternoon, and dinner
 * "now" later in the evening (never past 22:30, so it stays on the same day).
 */
export function nextMealSlot(now: Date): MealSlot {
  const t = now.getHours() * 60 + now.getMinutes();
  if (t < LUNCH_AT) return { kind: 'lunch', startMin: LUNCH_AT, endMin: LUNCH_AT + MEAL_MINUTES };
  if (t < 14 * 60) { const s = roundUp15(t); return { kind: 'lunch', startMin: s, endMin: s + MEAL_MINUTES }; }
  if (t < DINNER_AT) return { kind: 'dinner', startMin: DINNER_AT, endMin: DINNER_AT + MEAL_MINUTES };
  const s = Math.min(roundUp15(t), 22 * 60 + 30);
  return { kind: 'dinner', startMin: s, endMin: s + MEAL_MINUTES };
}

export const slotClock = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

const atMinute = (day: Date, min: number) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(min / 60), min % 60, 0, 0);

/** The tag the meal carries; the Recap maps it to the bowl sticker whatever the dish is called. */
export const MEAL_TAG = 'meal';

/** The slice of the Today todo API the action needs (the app's own `useTodos` functions). */
export interface MealTodoApi {
  addTodo: (
    title: string,
    timeSegment: 'morning' | 'afternoon' | 'evening' | 'anytime',
    dueDate?: string,
    options?: { plan_started_at?: string | null; plan_ended_at?: string | null },
  ) => Promise<{ id: string } | null>;
  updateTodo: (id: string, updates: { tags: string[] }) => Promise<unknown>;
}

/**
 * Adds one meal to `day` through the same `addTodo` every task uses (a planned
 * time block, titled with the dish) and tags it `meal`. Returns false when the
 * todo could not be created (nothing is left half-made).
 */
export async function addMealToDay(api: MealTodoApi, title: string, day: Date, slot: MealSlot): Promise<boolean> {
  const hour = Math.floor(slot.startMin / 60);
  const segment = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
  const todo = await api.addTodo(title, segment, undefined, {
    plan_started_at: atMinute(day, slot.startMin).toISOString(),
    plan_ended_at: atMinute(day, slot.endMin).toISOString(),
  });
  if (!todo) return false;
  await api.updateTodo(todo.id, { tags: [MEAL_TAG] });
  return true;
}

/* ---- Stick on today: the dish as a moment on the Recap page ---- */

/** The moment a stuck dish becomes: the dish name as its title, tagged `meal` plus `dish:<art>` so the Recap shows the dish doodle. */
export function stickDraft(title: string, art: DishArt): { text: string; photos: string[]; tags: string[] } {
  return { text: title, photos: [], tags: [MEAL_TAG, `${DISH_TAG_PREFIX}${art}`] };
}

/**
 * The handwritten line under a pick. Only things the page really knows: which
 * meal it is, how many dishes were in the draw, and whether it is the same
 * dish as last time. Nothing about taste or nutrition.
 */
export function pickLine(opts: { lang: 'en' | 'zh'; kind: MealSlot['kind']; pool: number; repeat: boolean }): string {
  const { lang, kind, pool, repeat } = opts;
  if (lang === 'zh') {
    const meal = kind === 'lunch' ? '午饭' : '晚饭';
    return repeat ? `${meal}又是它，${pool} 选 1` : `${meal}就它了，${pool} 选 1`;
  }
  const meal = kind === 'lunch' ? 'lunch' : 'dinner';
  return repeat ? `Again for ${meal}, one of ${pool}` : `Picked for ${meal}, one of ${pool}`;
}
