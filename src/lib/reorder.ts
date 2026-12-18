import { arrayMove } from '@dnd-kit/sortable';

/** Returns a new list with the item at `from` moved to `to`. Out-of-range or no-op moves return the input list. */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  return arrayMove(list, from, to);
}

/**
 * Moves one item out of `source` and into `target` at `toIndex` (clamped, so
 * `Infinity` appends). Neither input is mutated. A bad `from` returns both
 * lists unchanged.
 */
export function moveBetween<T>(
  source: T[],
  target: T[],
  from: number,
  toIndex: number,
): { source: T[]; target: T[] } {
  if (from < 0 || from >= source.length) return { source, target };
  const nextSource = source.filter((_, i) => i !== from);
  const at = Math.min(Math.max(toIndex, 0), target.length);
  const nextTarget = [...target.slice(0, at), source[from], ...target.slice(at)];
  return { source: nextSource, target: nextTarget };
}

/** Where a note lands: right before / right after another note, or (null) at the end of its category. */
export type PlaceAnchor = { before: string } | { after: string } | null;

/**
 * Puts the item `id` into `category`, next to `anchor`, keeping every other
 * item's relative order. Works on one flat list that holds several categories,
 * so the stored order stays a single total order. With no (or an unknown)
 * anchor the item goes after the last item of `category`, or the end of the
 * list if that category is empty. Returns the input when nothing changes.
 */
export function placeNote<T extends { id: string; category: string }>(
  items: T[],
  id: string,
  category: string,
  anchor: PlaceAnchor,
): T[] {
  const from = items.findIndex(item => item.id === id);
  if (from < 0) return items;

  const moved = items[from].category === category ? items[from] : { ...items[from], category };
  const rest = items.filter(item => item.id !== id);

  let at = -1;
  if (anchor) {
    const anchorId = 'before' in anchor ? anchor.before : anchor.after;
    if (anchorId === id && items[from].category === category) return items;
    const i = rest.findIndex(item => item.id === anchorId);
    if (i >= 0) at = 'before' in anchor ? i : i + 1;
  }
  if (at < 0) {
    let last = -1;
    rest.forEach((item, i) => { if (item.category === category) last = i; });
    at = last >= 0 ? last + 1 : rest.length;
  }

  const next = [...rest.slice(0, at), moved, ...rest.slice(at)];
  const unchanged = next.every((item, i) => item === items[i]);
  return unchanged ? items : next;
}
