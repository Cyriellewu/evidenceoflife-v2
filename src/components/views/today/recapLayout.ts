/**
 * Pure layout rules for the Recap "journal page": which entries become paper
 * cards (highlights), which fold into one small line, how a photo collage is
 * laid out, and the deterministic tilt of a card. No React, no data fetching.
 */

/** A moment that ran at least this long is a highlight even without a photo or note. */
export const HIGHLIGHT_MIN_MINUTES = 20;
/** The longest few timed entries of the day are highlights too. */
export const TOP_DURATION_COUNT = 3;
/** Shortest run that can earn a "top by duration" spot. */
export const TOP_DURATION_FLOOR_MINUTES = 10;
/** At most this many cards per section; the rest fold into the small line. */
export const MAX_CARDS_PER_SECTION = 6;
/** Compact line shows this many entries, the rest hide behind "+N". */
export const COMPACT_VISIBLE = 3;

export type CollageVariant = 'none' | 'single' | 'pair' | 'trio';

/** 1 = one polaroid, 2 = side by side, 3+ = a large one with two small (the rest is "+N"). */
export function collageVariant(photoCount: number): CollageVariant {
  if (photoCount <= 0) return 'none';
  if (photoCount === 1) return 'single';
  if (photoCount === 2) return 'pair';
  return 'trio';
}

/** How many photos the collage actually draws, and how many are hidden behind "+N". */
export function collageShown(photoCount: number): { shown: number; more: number } {
  const shown = Math.min(photoCount, 3);
  return { shown, more: Math.max(0, photoCount - shown) };
}

export interface RecapLayoutInput {
  id: string;
  photoCount: number;
  durationMin: number;
  hasNote: boolean;
  hasLinks?: boolean;
  /** Title plus note length: long text needs the full page width to stay readable. */
  textLength?: number;
  /** A kept moment, a merged run of same-title entries, or anything being edited. */
  pinned?: boolean;
}

/** True when the entry earns a paper card (before the per-section cap). */
export function isHighlight(input: RecapLayoutInput): boolean {
  return input.photoCount > 0
    || input.hasNote
    || !!input.hasLinks
    || !!input.pinned
    || input.durationMin >= HIGHLIGHT_MIN_MINUTES;
}

export type RecapBlock =
  | { kind: 'card'; index: number; wide: boolean }
  | { kind: 'compact'; indices: number[] };

/**
 * Turns one section's entries (in time order) into cards and compact runs.
 * - Highlights: photo / note / link / pinned / long, plus the longest few timed ones.
 * - Over MAX_CARDS_PER_SECTION, the lowest-value extras fold into the compact line.
 * - Neighbouring non-highlights share one compact run.
 * - Photo cards and text-heavy cards span both columns (a single print sits
 *   beside its caption); the rest pair up in two loose columns.
 * `forceCard` ids (opened from the compact line) always stay cards.
 */
export function planRecapBlocks(
  inputs: readonly RecapLayoutInput[],
  forceCard: ReadonlySet<string> = new Set(),
): RecapBlock[] {
  const longest = inputs
    .map((it, index) => ({ index, min: it.durationMin }))
    .filter(it => it.min >= TOP_DURATION_FLOOR_MINUTES)
    .sort((a, b) => b.min - a.min || a.index - b.index)
    .slice(0, TOP_DURATION_COUNT)
    .map(it => it.index);

  const wanted = inputs.map((it, i) => forceCard.has(it.id) || it.pinned || isHighlight(it) || longest.includes(i));
  // Cap: keep forced/pinned, then the richest (photos, then duration), drop the rest.
  const cardIdx = wanted.flatMap((w, i) => (w ? [i] : []));
  if (cardIdx.length > MAX_CARDS_PER_SECTION) {
    const keep = new Set(
      [...cardIdx]
        .sort((a, b) => {
          const sa = forceCard.has(inputs[a].id) || inputs[a].pinned ? 1 : 0;
          const sb = forceCard.has(inputs[b].id) || inputs[b].pinned ? 1 : 0;
          return sb - sa || inputs[b].photoCount - inputs[a].photoCount || inputs[b].durationMin - inputs[a].durationMin || a - b;
        })
        .slice(0, MAX_CARDS_PER_SECTION),
    );
    cardIdx.forEach(i => { if (!keep.has(i)) wanted[i] = false; });
  }

  const blocks: RecapBlock[] = [];
  inputs.forEach((it, index) => {
    if (wanted[index]) {
      const variant = collageVariant(it.photoCount);
      // A photo card spans the page: one print beside its caption, or a collage above it.
      const wide = variant !== 'none' || (it.textLength ?? 0) > TEXT_HEAVY_CHARS;
      blocks.push({ kind: 'card', index, wide });
      return;
    }
    const last = blocks[blocks.length - 1];
    if (last && last.kind === 'compact') last.indices.push(index);
    else blocks.push({ kind: 'compact', indices: [index] });
  });
  // Half cards pair up two to a row. One left without a partner (before a wide
  // card, a compact line or the end) takes the whole row instead of squeezing
  // its title into half the page next to empty space.
  let run: Extract<RecapBlock, { kind: 'card' }>[] = [];
  const closeRun = () => {
    if (run.length % 2 === 1) run[run.length - 1].wide = true;
    run = [];
  };
  for (const block of blocks) {
    if (block.kind === 'card' && !block.wide) run.push(block);
    else closeRun();
  }
  closeRun();
  return blocks;
}

/** Entries a collapsed compact run shows, and how many sit behind "+N". */
export function foldCompactRun<T>(items: readonly T[], expanded: boolean, visible = COMPACT_VISIBLE): { shown: T[]; hidden: number } {
  if (expanded || items.length <= visible) return { shown: [...items], hidden: 0 };
  return { shown: items.slice(0, visible), hidden: items.length - visible };
}

function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const TILTS = [-2.5, -1.5, -0.8, 0.8, 1.5, 2.5] as const;

/**
 * A fixed small tilt per id, never random per render. Text-heavy cards stay
 * level (`textLength` over ~2 lines of a half-width card).
 */
export function tiltFor(id: string, textLength = 0): number {
  if (textLength > TEXT_HEAVY_CHARS) return 0;
  return TILTS[hashId(id) % TILTS.length];
}
/** About two lines of a half-width card. */
export const TEXT_HEAVY_CHARS = 44;

/** Tape strip tilt: a touch stronger than the card, same sign convention, up to 6 degrees. */
export function tapeTiltFor(id: string): number {
  const t = [-6, -4, 4, 6][(hashId(`${id}:tape`)) % 4];
  return t;
}

/** Which corner the tape sits on, alternating by hash. */
export function tapeCornerFor(id: string): 'left' | 'right' {
  return hashId(`${id}:corner`) % 2 === 0 ? 'left' : 'right';
}

/** Tape only on the first photo cards of the day (accent budget). */
export const MAX_TAPE_STRIPS = 2;

/** Minutes as "5m", "1h", "1h 20m". */
export function formatMinutes(min: number): string {
  if (min >= 60) {
    const h = Math.floor(min / 60);
    const m = min % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return `${min}m`;
}

/** Ruler labels for one section: every 3rd hour that its entries span (at least one). */
export function rulerHours(startHour: number, endHour: number): string[] {
  const first = Math.floor(startHour / 3) * 3;
  const last = Math.max(first, Math.floor(endHour / 3) * 3);
  const out: string[] = [];
  for (let h = first; h <= last; h += 3) out.push(String(h).padStart(2, '0'));
  return out;
}
