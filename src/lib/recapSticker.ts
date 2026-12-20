import { autoClassifyTag } from '@/lib/autoTag';
import type { WorkType } from '@/lib/workType';

/**
 * Which little hand-journal sticker an entry wears on the Recap page.
 * Pure (no React, no data fetching): the entry's tag / title / emoji in, one
 * sticker kind out. The colour is not decided here; the sticker takes the entry's
 * activity colour (activityColors), so the palette stays the one the app already has.
 */

export const RECAP_STICKER_KINDS = [
  'study', 'work', 'meal', 'coffee', 'gym', 'move', 'rest', 'errand', 'social',
  'commute', 'home', 'photo', 'event', 'star',
] as const;

/** The food wheel's dish doodles, worn by a meal moment stuck on today (tag `dish:<art>`). */
export const DISH_STICKER_ARTS = [
  'udon', 'pho', 'celery', 'eggplant', 'paofan', 'pasta', 'tomato-egg', 'kungpao', 'mapo', 'dumplings',
  'noodles', 'rice', 'fried-rice', 'baozi', 'hotpot', 'hongshaorou', 'greens', 'fish', 'bowl',
] as const;
export type DishStickerArt = (typeof DISH_STICKER_ARTS)[number];
export type DishStickerKind = `dish-${DishStickerArt}`;
export const DISH_TAG_PREFIX = 'dish:';

export type RecapStickerKind = (typeof RECAP_STICKER_KINDS)[number] | DishStickerKind;

export const isDishSticker = (kind: RecapStickerKind): kind is DishStickerKind => kind.startsWith('dish-');
export const dishArtOf = (kind: DishStickerKind): DishStickerArt => kind.slice(5) as DishStickerArt;

function dishStickerFromTags(tags?: string[]): DishStickerKind | undefined {
  const art = tags?.find(t => t.startsWith(DISH_TAG_PREFIX))?.slice(DISH_TAG_PREFIX.length);
  return art && (DISH_STICKER_ARTS as readonly string[]).includes(art) ? (`dish-${art}` as DishStickerKind) : undefined;
}

/** Category words (autoTag) to stickers. */
const CATEGORY_STICKER: Record<string, RecapStickerKind> = {
  study: 'study',
  work: 'work',
  admin: 'work',
  life: 'home',
  health: 'move',
  event: 'event',
  social: 'social',
  finance: 'errand',
  travel: 'commute',
  shopping: 'errand',
  // The tag the food wheel puts on the meal it adds to Today.
  meal: 'meal',
};

/**
 * Title keywords, checked in order. The autoTag categories have no meal / sleep /
 * exercise bucket, so these come first. Latin words match from a word start
 * ("walk" fires on "walked", not on "sidewalk"); CJK words match anywhere.
 */
const KEYWORDS: Array<[RecapStickerKind, string[]]> = [
  ['rest', ['sleep', 'slept', 'nap', 'bedtime', 'rest', 'relax', 'wind down', '睡', '午休', '休息', '小憩']],
  ['coffee', ['coffee', 'tea', 'cafe', 'latte', 'espresso', '咖啡', '奶茶', '下午茶']],
  ['meal', ['breakfast', 'brunch', 'lunch', 'dinner', 'supper', 'meal', 'snack', 'cook', 'bake', 'eat', 'ramen', 'pizza', 'udon', 'pho|', 'pao fan', 'noodle', 'pasta', 'spaghetti', 'bolognese', 'congee', 'dumpling', 'celery', 'eggplant', 'soup', '早饭', '早餐', '午饭', '午餐', '晚饭', '晚餐', '吃', '做饭', '乌冬', '越南粉', '米粉', '意面', '意式肉酱', '泡饭', '炒肉', '肉末', '饺子', '馄饨', '拉面', '粥']],
  // Owner: "gym这么常见都没有对应贴纸吗" — the gym gets a dumbbell, not the running shoe.
  ['gym', ['gym', 'workout', 'lift', 'weights', 'deadlift', 'squat', 'bench press', 'crossfit', '健身', '撸铁', '举铁', '力量', '练腿', '练背', '练胸', '练肩']],
  ['move', ['run', 'jog', 'exercise', 'yoga', 'swim', 'hike', 'walk', 'stretch', 'cycle', 'bike', 'pilates', '跑步', '运动', '散步', '游泳', '瑜伽']],
  ['commute', ['commute', 'bus', 'train', 'subway', 'metro', 'drive', 'flight', 'airport', 'taxi', 'uber', 'ride', '通勤', '地铁', '公交', '开车', '航班', '机场']],
  ['errand', ['grocery', 'groceries', 'errand', 'shop', 'pharmacy', 'laundry', 'post office', 'pick up', 'pickup', 'buy', '买', '超市', '快递', '洗衣']],
  ['photo', ['photo', 'picture', 'camera', 'selfie', '拍照', '照片']],
  ['social', ['call', 'phone', 'chat', 'friend', 'family', 'party', 'hang out', 'mom', 'dad', '打电话', '朋友', '聚会', '家人']],
];

/** Emoji the user (or the demo) typed on a moment. */
const EMOJI_STICKER: Array<[RecapStickerKind, string]> = [
  ['photo', '📸📷'],
  ['coffee', '☕🍵🧋'],
  ['meal', '🍜🍔🍕🍳🥗🍱🍚🍝🥐🍰'],
  ['gym', '🏋💪'],
  ['move', '🏃🚴🧘⚽🚶🏊🥾'],
  ['rest', '😴🛌🌙'],
  ['errand', '🛒🛍'],
  ['commute', '🚌🚇🚗✈🚆🚲🚕'],
  ['study', '📚📖✏📝'],
  ['work', '💻💼'],
  ['social', '☎📞💬👯'],
  ['home', '🏠🧹'],
  ['event', '📅🗓'],
  ['errand', '💸💰'],
];

function matches(text: string, word: string): boolean {
  if (!/^[a-z0-9]/.test(word)) return text.includes(word);
  // A trailing "|" asks for a whole word ("pho" must not fire on "photo").
  const whole = word.endsWith('|');
  const body = whole ? word.slice(0, -1) : word;
  const re = new RegExp(`(?<![a-z0-9])${body.replace(/\s+/g, '\\s+')}${whole ? '(?![a-z0-9])' : ''}`);
  return re.test(text);
}

export interface RecapStickerInput {
  title?: string;
  tags?: string[];
  emoji?: string;
  /** The entry's Deep / Admin / ... type (the label shown on the timeline). */
  workType?: WorkType;
}

/**
 * Order: a Deep / Admin work type, then title keywords, then the entry's own tag, then the auto-classified
 * category, then a typed emoji, then the generic star. Never returns undefined,
 * so every entry has exactly one sticker.
 */
export function pickRecapSticker({ title, tags, emoji, workType }: RecapStickerInput): RecapStickerKind {
  // A dish stuck on from the food wheel wears its own doodle.
  const dish = dishStickerFromTags(tags);
  if (dish) return dish;
  // Deep and Admin are work, whatever words the title has ("Payments to
  // reconcile" is not shopping). Study keeps its own sticker.
  if (workType === 'deep' || workType === 'admin') {
    const isStudy = tags?.some(t => t.toLowerCase() === 'study') || (title ? autoClassifyTag(title) === 'study' : false);
    return isStudy ? 'study' : 'work';
  }
  const text = (title ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (text) {
    for (const [kind, words] of KEYWORDS) {
      if (words.some(w => matches(text, w))) return kind;
    }
  }
  const meaningful = tags?.map(t => t.toLowerCase()).find(t => CATEGORY_STICKER[t]);
  if (meaningful) return CATEGORY_STICKER[meaningful];
  const auto = title ? autoClassifyTag(title) : undefined;
  if (auto && CATEGORY_STICKER[auto]) return CATEGORY_STICKER[auto];
  const glyph = emoji?.replace(/️/g, '').trim();
  if (glyph) {
    const hit = EMOJI_STICKER.find(([, set]) => Array.from(set).some(e => glyph.includes(e)));
    if (hit) return hit[0];
  }
  return 'star';
}

function hash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A hand-placed tilt in degrees, from the entry id: the same every render, never flat. */
export function stickerTiltFor(seed: string): number {
  const steps = (hash(`sticker:${seed}`) % 7) - 3; // -3..3
  return (steps === 0 ? 4 : steps) * 2.5; // -10..10, never flat
}
