/**
 * Note categories (the tab bar in Library > Notes). Notes already carry a
 * `category` string in the database; the category list itself (names, colours,
 * order) is cached per user in localStorage and, for signed-in non-demo users,
 * synced to one `note_categories` row (see useNoteCategories).
 */

export type NoteCategory = { id: string; name: string; colorIndex: number };

/** Notes whose category is not in the user's list (or any note when the list is empty) land here. */
export const UNSORTED_ID = 'unsorted';

export const DEFAULT_CATEGORIES: NoteCategory[] = [
  { id: 'free-time', name: "When I'm Free", colorIndex: 0 },
  { id: 'reminder', name: 'Reminders', colorIndex: 1 },
];

export const CATEGORIES_KEY = 'sticky-tabs-v1';
const LEGACY_ORDER_KEY = 'sticky-note-category-order';
const PALETTE_SIZE = 6;
/** Keeps the synced jsonb comfortably under its 16 KB check. */
export const MAX_CATEGORY_NAME = 60;
export const MAX_CATEGORIES = 50;
const clipName = (name: string) => name.trim().slice(0, MAX_CATEGORY_NAME);

/** Signed-out users keep the original shared key so existing data is found. */
export function categoriesKey(userId?: string | null): string {
  return userId ? `${CATEGORIES_KEY}:${userId}` : CATEGORIES_KEY;
}

function parseCategories(raw: string | null): NoteCategory[] | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const seen = new Set<string>();
    const list: NoteCategory[] = [];
    for (const entry of parsed) {
      const c = entry as Partial<NoteCategory> | null;
      if (!c || typeof c.id !== 'string' || !c.id || seen.has(c.id)) continue;
      seen.add(c.id);
      list.push({
        id: c.id,
        name: typeof c.name === 'string' && c.name.trim() ? c.name : c.id,
        colorIndex: typeof c.colorIndex === 'number' && c.colorIndex >= 0 ? c.colorIndex % PALETTE_SIZE : 0,
      });
    }
    return list;
  } catch {
    return null;
  }
}

/**
 * Per-user list first; otherwise the pre-existing shared list (so nobody loses
 * their tabs), then the old order-only key, then the defaults. A stored empty
 * list is respected: the user deleted every category on purpose.
 */
export function loadCategories(userId?: string | null): NoteCategory[] {
  try {
    const own = parseCategories(localStorage.getItem(categoriesKey(userId)));
    if (own) return own;
    if (userId) {
      const shared = parseCategories(localStorage.getItem(CATEGORIES_KEY));
      if (shared && shared.length > 0) return shared;
    }
    const legacy: unknown = JSON.parse(localStorage.getItem(LEGACY_ORDER_KEY) || 'null');
    if (Array.isArray(legacy) && legacy.length > 0) {
      return legacy.filter((id): id is string => typeof id === 'string' && !!id).map((id, i) => (
        DEFAULT_CATEGORIES.find(c => c.id === id) ?? { id, name: id, colorIndex: i % PALETTE_SIZE }
      ));
    }
  } catch {
    /* storage unavailable or corrupt: fall through to defaults */
  }
  return DEFAULT_CATEGORIES;
}

export function saveCategories(key: string, list: NoteCategory[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch {
    /* ignore: categories just won't persist */
  }
}

export function addCategory(list: NoteCategory[], id: string, name: string): NoteCategory[] {
  const trimmed = clipName(name);
  if (!trimmed || list.some(c => c.id === id) || list.length >= MAX_CATEGORIES) return list;
  return [...list, { id, name: trimmed, colorIndex: list.length % PALETTE_SIZE }];
}

export function renameCategory(list: NoteCategory[], id: string, name: string): NoteCategory[] {
  const trimmed = clipName(name);
  if (!trimmed) return list;
  return list.map(c => (c.id === id ? { ...c, name: trimmed } : c));
}

export function removeCategory(list: NoteCategory[], id: string): NoteCategory[] {
  return list.filter(c => c.id !== id);
}

export function cycleCategoryColor(list: NoteCategory[], id: string): NoteCategory[] {
  return list.map(c => (c.id === id ? { ...c, colorIndex: (c.colorIndex + 1) % PALETTE_SIZE } : c));
}

/** Where a deleted category's notes go: the first remaining category, else Unsorted. */
export function fallbackCategoryId(list: NoteCategory[], removedId: string): string {
  return list.find(c => c.id !== removedId)?.id ?? UNSORTED_ID;
}

/** The category a note is shown under; unknown ids fall into Unsorted. */
export function effectiveCategory(categoryId: string, list: NoteCategory[]): string {
  return list.some(c => c.id === categoryId) ? categoryId : UNSORTED_ID;
}

/** Shape stored in note_categories.categories (jsonb array, array order = display order). */
export type RemoteCategory = { id: string; name: string; color: number; order: number };

export function toRemoteCategories(list: NoteCategory[]): RemoteCategory[] {
  return list.map((c, order) => ({ id: c.id, name: c.name, color: c.colorIndex, order }));
}

/** Tolerant parse of the jsonb value; null when it is not an array at all. */
export function fromRemoteCategories(raw: unknown): NoteCategory[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  const rows: RemoteCategory[] = [];
  raw.forEach((entry, i) => {
    const c = entry as Partial<RemoteCategory> | null;
    if (!c || typeof c.id !== 'string' || !c.id || seen.has(c.id)) return;
    seen.add(c.id);
    rows.push({
      id: c.id,
      name: typeof c.name === 'string' && c.name.trim() ? clipName(c.name) : c.id,
      color: typeof c.color === 'number' && c.color >= 0 ? c.color % PALETTE_SIZE : 0,
      order: typeof c.order === 'number' ? c.order : i,
    });
  });
  rows.sort((a, b) => a.order - b.order);
  return rows.slice(0, MAX_CATEGORIES).map(r => ({ id: r.id, name: r.name, colorIndex: r.color }));
}

/** First sync with both sides present: the database wins, local-only ids are appended (union by id). */
export function mergeCategories(remote: NoteCategory[], local: NoteCategory[]): NoteCategory[] {
  // An untouched default list is just the seed on a fresh device, not something the user made.
  if (JSON.stringify(local) === JSON.stringify(DEFAULT_CATEGORIES)) return remote;
  const ids = new Set(remote.map(c => c.id));
  return [...remote, ...local.filter(c => !ids.has(c.id))].slice(0, MAX_CATEGORIES);
}

/** True when the table is not deployed yet (production lags migrations): PostgREST PGRST205 / Postgres 42P01. */
export function isMissingTableError(error: { code?: string } | null | undefined): boolean {
  if (!error) return false;
  return error.code === '42P01' || error.code === 'PGRST205';
}
