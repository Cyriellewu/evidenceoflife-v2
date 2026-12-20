// Per-device dish list for the "What to eat" wheel. Lives in localStorage only
// (no backend); every access is guarded because storage can be blocked or corrupt.

import { DISH_STICKER_ARTS, DISH_TAG_PREFIX, type DishStickerArt } from '@/lib/recapSticker';

export type DishArt = DishStickerArt;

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
  { id: 'celery', name: 'Celery & beef', short: 'Celery', zh: '芹菜炒牛肉', art: 'celery' },
  { id: 'eggplant', name: 'Eggplant & mince', short: 'Eggplant', zh: '茄丁肉末', art: 'eggplant' },
  { id: 'paofan', name: 'Pao fan', zh: '泡饭', art: 'paofan' },
  { id: 'pasta', name: 'Bolognese', zh: '意式肉酱意面', art: 'pasta' },
];

const ARTS: readonly string[] = DISH_STICKER_ARTS;

/**
 * Dish name words to stickers, checked in order (the more specific dish first, so
 * 番茄炒蛋 never falls to a generic one). `not` words veto a match: 鱼香肉丝 has no
 * fish in it, 面包 is bread. Latin words match from a word start; CJK words match
 * anywhere. A name with no match gets the plain lidded bowl, never a wrong dish.
 */
const DISH_WORDS: ReadonlyArray<{ art: DishArt; words: string[]; not?: string[] }> = [
  { art: 'celery', words: ['芹菜', 'celery'] },
  { art: 'eggplant', words: ['茄子', '茄丁', '茄盒', '鱼香茄', '烧茄', 'eggplant', 'aubergine', 'brinjal'] },
  { art: 'tomato-egg', words: ['番茄炒蛋', '番茄炒鸡蛋', '西红柿炒蛋', '西红柿炒鸡蛋', '西红柿鸡蛋', '番茄鸡蛋', 'tomato egg', 'tomato and egg', 'tomato & egg', 'egg and tomato', 'egg & tomato', 'eggs and tomato'] },
  { art: 'kungpao', words: ['宫保', '宮保', 'kung pao', 'kungpao', 'gong bao'] },
  { art: 'mapo', words: ['麻婆', 'mapo', 'ma po'] },
  { art: 'hongshaorou', words: ['红烧肉', '東坡肉', '东坡肉', '扣肉', 'braised pork', 'pork belly', 'hong shao rou'] },
  { art: 'hotpot', words: ['火锅', '火鍋', 'hot pot', 'hotpot', 'shabu'] },
  { art: 'fish', words: ['鱼', '魚', 'fish', 'sea bass', 'salmon', 'cod'], not: ['鱼香', '魚香', '鱿鱼', '墨鱼', '鱼丸', '鱼豆腐', 'fish ball', 'fishball', 'fish sauce'] },
  { art: 'dumplings', words: ['饺子', '水饺', '煎饺', '蒸饺', '锅贴', 'dumpling', 'gyoza', 'jiaozi', 'potsticker'] },
  { art: 'baozi', words: ['包子', '小笼包', '小籠包', '生煎', '馒头', '饅頭', 'baozi', 'bao bun', 'steamed bun', 'xiaolongbao', 'xiao long bao'] },
  { art: 'pho', words: ['越南粉', '越南河粉', 'pho', 'phở'] },
  { art: 'udon', words: ['乌冬', '烏冬', 'udon'] },
  { art: 'pasta', words: ['意面', '意大利面', '意粉', '肉酱面', 'pasta', 'spaghetti', 'bolognese', 'carbonara', 'linguine', 'penne'] },
  { art: 'fried-rice', words: ['炒饭', '炒飯', 'fried rice'] },
  { art: 'paofan', words: ['泡饭', '泡飯', 'pao fan', 'paofan'] },
  { art: 'noodles', words: ['拉面', '拉麵', '面条', '麵條', '牛肉面', '汤面', '湯麵', '面', '麵', 'ramen', 'noodle', 'lamian', 'mian'], not: ['面包', '麵包', '面膜', '面试', '见面'] },
  { art: 'rice', words: ['米饭', '米飯', '白饭', '白飯', '盖饭', '蓋飯', '盖浇饭', 'steamed rice', 'white rice', 'rice bowl', 'rice'] },
  { art: 'greens', words: ['青菜', '小白菜', '白菜', '菜心', '菠菜', '油麦菜', '生菜', '空心菜', '上海青', '油菜', 'bok choy', 'pak choi', 'greens', 'spinach', 'choy sum'] },
];

const LATIN = /^[a-z]/;

function hasWord(text: string, word: string): boolean {
  if (!LATIN.test(word)) return text.includes(word);
  // From a word start ("noodle" fires on "noodles"); a short word must also end there ("pho" fires on "pho bo", not on "phone" or "saxophone").
  let i = text.indexOf(word);
  while (i !== -1) {
    const before = i === 0 ? '' : text[i - 1];
    const after = text[i + word.length] ?? '';
    if (!/[a-z]/.test(before) && (word.length > 3 || !/[a-z]/.test(after))) return true;
    i = text.indexOf(word, i + 1);
  }
  return false;
}

/** The sticker a dish name earns, or null when no sticker draws it truthfully. */
export function matchDishArt(...names: Array<string | undefined>): DishArt | null {
  const text = names.filter(Boolean).join(' ').toLowerCase();
  if (!text.trim()) return null;
  for (const { art, words, not } of DISH_WORDS) {
    if (not?.some((w) => hasWord(text, w))) continue;
    if (words.some((w) => hasWord(text, w))) return art;
  }
  return null;
}

/** The sticker a dish wears: its names decide (so 芹菜炒牛肉末 is celery and beef whatever was saved), else the saved art. */
export function dishArt(dish: Pick<Dish, 'name' | 'zh' | 'art'>): DishArt {
  return matchDishArt(dish.zh, dish.name) ?? (ARTS.includes(dish.art) ? dish.art : 'bowl');
}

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
    typeof d.art === 'string'
  );
}

export function loadDishes(): Dish[] {
  try {
    const raw = localStorage.getItem(FOOD_WHEEL_KEY);
    if (raw == null) return seed();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return seed();
    // Older saves: every added dish was a plain bowl; the names now pick the sticker.
    const dishes = parsed.filter(isDish).slice(0, MAX_DISHES).map((d) => ({ ...d, art: dishArt(d) }));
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
  return [...dishes, { id: makeId(), name, art: matchDishArt(name) ?? 'bowl' }];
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
    // A new name can mean a new dish: the sticker follows the words (plain bowl when nothing matches).
    if (field === 'zh' && d.zh) return { ...d, zh: name, art: matchDishArt(name, d.name) ?? 'bowl' };
    // The wedge's short label belonged to the old name.
    const { short: _short, ...rest } = d;
    return { ...rest, name, art: matchDishArt(d.zh, name) ?? 'bowl' };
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

/** The tag the meal carries; the Recap maps it to the bowl sticker whatever the dish is called. */
export const MEAL_TAG = 'meal';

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
