/**
 * Pure layout rules for the Recap "journal page": which entries become full
 * paper cards (highlights), which become small mini cards, how a photo collage
 * is laid out, and the deterministic tilt of a card. No React, no data fetching.
 */

/** A moment that ran at least this long is a highlight even without a photo or note. */
export const HIGHLIGHT_MIN_MINUTES = 20;
/** The longest few timed entries of the day are highlights too. */
export const TOP_DURATION_COUNT = 3;
/** Shortest run that can earn a "top by duration" spot. */
export const TOP_DURATION_FLOOR_MINUTES = 10;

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

/** True when the entry earns a full paper card (otherwise it is a mini card). */
export function isHighlight(input: RecapLayoutInput): boolean {
  return input.photoCount > 0
    || input.hasNote
    || !!input.hasLinks
    || !!input.pinned
    || input.durationMin >= HIGHLIGHT_MIN_MINUTES;
}

export type RecapBlock =
  | { kind: 'card'; index: number; wide: boolean }
  | { kind: 'mini'; indices: number[] };

/**
 * Turns one section's entries (in time order) into full cards and mini-card runs.
 * - Highlights: photo / note / link / pinned / long, plus the longest few timed
 *   ones, are full cards. There is no cap: every entry is a card of some size.
 * - Neighbouring plain entries share one run of mini cards, packed several to a row.
 * - Photo cards and text-heavy cards span both columns (a single print sits
 *   beside its caption); the rest pair up in two loose columns.
 * `lifted` ids (a mini card opened in place) always become full cards.
 */
export function planRecapBlocks(
  inputs: readonly RecapLayoutInput[],
  lifted: ReadonlySet<string> = new Set(),
): RecapBlock[] {
  const longest = inputs
    .map((it, index) => ({ index, min: it.durationMin }))
    .filter(it => it.min >= TOP_DURATION_FLOOR_MINUTES)
    .sort((a, b) => b.min - a.min || a.index - b.index)
    .slice(0, TOP_DURATION_COUNT)
    .map(it => it.index);

  const blocks: RecapBlock[] = [];
  inputs.forEach((it, index) => {
    if (lifted.has(it.id) || isHighlight(it) || longest.includes(index)) {
      const variant = collageVariant(it.photoCount);
      // A photo card spans the page: one print beside its caption, or a collage above it.
      const wide = variant !== 'none' || (it.textLength ?? 0) > TEXT_HEAVY_CHARS;
      blocks.push({ kind: 'card', index, wide });
      return;
    }
    const last = blocks[blocks.length - 1];
    if (last && last.kind === 'mini') last.indices.push(index);
    else blocks.push({ kind: 'mini', indices: [index] });
  });
  // Half cards pair up two to a row. One left without a partner (before a wide
  // card, a mini run or the end) takes the whole row instead of squeezing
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

/** Titles and notes shorter than this are "short": two of them may share a row on a phone. */
export const SHORT_NOTE_CHARS = 40;

export interface RecapRowInput {
  /** Drawn with a photo beside its text (the print sets the block's size). */
  photo: boolean;
  /** A small paper note short enough to share a phone row with another. */
  short: boolean;
  /** Needs the page width (being edited, a merged run): always a row of its own. */
  solo?: boolean;
}

export type RecapRowKind = 'photo' | 'duo' | 'mixed' | 'pair' | 'small' | 'solo';

export interface RecapRow {
  /** Indices into the input, in time order. */
  cells: number[];
  kind: RecapRowKind;
  /** Which side the anchor block (the photo, else the first note) sits on; rows alternate. */
  side: 'left' | 'right';
}

/**
 * Packs one section's blocks into spread rows, like a journal page: a photo
 * block shares its row with the small note next to it, two photo blocks sit
 * staggered side by side (print over text), two small notes share a
 * row, and nothing is stretched to fill a row. Rows alternate sides so the eye
 * moves diagonally. Order is kept: cells are always consecutive entries.
 */
export function planRecapRows(items: readonly RecapRowInput[]): RecapRow[] {
  const rows: Omit<RecapRow, 'side'>[] = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const next = items[i + 1];
    if (it.solo) { rows.push({ cells: [i], kind: 'solo' }); continue; }
    if (next && !next.solo) {
      if (it.photo && !next.photo) { rows.push({ cells: [i, i + 1], kind: 'mixed' }); i++; continue; }
      if (!it.photo && next.photo) { rows.push({ cells: [i, i + 1], kind: 'mixed' }); i++; continue; }
      if (it.photo && next.photo) { rows.push({ cells: [i, i + 1], kind: 'duo' }); i++; continue; }
      if (!it.photo && !next.photo) { rows.push({ cells: [i, i + 1], kind: 'pair' }); i++; continue; }
    }
    rows.push({ cells: [i], kind: it.photo ? 'photo' : 'small' });
  }
  return rows.map((r, n) => ({ ...r, side: n % 2 === 0 ? 'left' : 'right' }));
}

/** A section with this many entries or fewer is "small": on a wide page it shares a row of columns with its neighbours. */
export const SMALL_SECTION_MAX = 2;
/** At most this many sections side by side. */
export const MAX_SECTION_COLUMNS = 3;

export interface SectionGroup {
  /** Section indices (time-of-day order) that share one row of columns. */
  sections: number[];
  /** True when two or more small sections share the row. */
  packed: boolean;
}

/**
 * Wide pages only: runs of consecutive small sections (Midday, Afternoon,
 * Evening with one or two moments each) sit side by side, like several entries
 * on one spread, each under its own heading. A run is split evenly (never
 * leaving a lone straggler when two columns would do); big sections keep a row
 * of their own. Reading order stays left to right, then down.
 */
export function planSectionGroups(counts: readonly number[]): SectionGroup[] {
  const out: SectionGroup[] = [];
  let i = 0;
  while (i < counts.length) {
    if (counts[i] > SMALL_SECTION_MAX) { out.push({ sections: [i], packed: false }); i++; continue; }
    let j = i;
    while (j < counts.length && counts[j] <= SMALL_SECTION_MAX) j++;
    const run = j - i;
    const groups = Math.ceil(run / MAX_SECTION_COLUMNS);
    let at = i;
    for (let g = 0; g < groups; g++) {
      const size = Math.floor(run / groups) + (g < run % groups ? 1 : 0);
      const sections = Array.from({ length: size }, (_, k) => at + k);
      out.push({ sections, packed: size > 1 });
      at += size;
    }
    i = j;
  }
  return out;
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

/**
 * Ruler labels for one section: the hour of its first entry, then every 3rd
 * hour after it that its entries reach. Never an hour earlier than the first
 * entry (a 17:40 entry under a "15" read as wrong).
 */
export function rulerHours(startHour: number, endHour: number): string[] {
  const pad = (h: number) => String(h).padStart(2, '0');
  const out = [pad(startHour)];
  // Skip a 3-hour mark that sits within an hour of the first label, so labels never crowd.
  for (let h = (Math.floor(startHour / 3) + 1) * 3; h <= endHour; h += 3) if (h - startHour >= 2) out.push(pad(h));
  return out;
}

export interface CascadeCell {
  /** A print's side of the page; null for an entry without a print (written in the margin). */
  side: 'left' | 'right' | null;
  /** The print tucks up into the entry before it (only ever another print, so it never covers words). */
  overlap: boolean;
}

/** One entry of a section, as the cascade sees it: no print, a single print, or several prints together. */
export type CascadePrint = 'none' | 'single' | 'stack';

/**
 * Phone Recap, layout C: prints step down the page diagonally, alternating
 * sides, a single print tucked slightly under the single print before it
 * (a stack of several prints is wide, so it would cover the caption above:
 * it never tucks, nor does anything tuck under it). Entries without a print
 * are margin notes and take no side. `photosBefore` carries the alternation
 * on from earlier sections; `photos` is the new running count.
 */
export function planCascade(prints: readonly CascadePrint[], photosBefore = 0): { cells: CascadeCell[]; photos: number } {
  let n = photosBefore;
  const cells = prints.map((p, i): CascadeCell => {
    if (p === 'none') return { side: null, overlap: false };
    const side = n % 2 === 0 ? 'left' : 'right';
    n += 1;
    return { side, overlap: p === 'single' && i > 0 && prints[i - 1] === 'single' };
  });
  return { cells, photos: n };
}

/**
 * A cascade print's tilt: 0.8 to 2 degrees, fixed per id (never random per
 * render). Left prints turn anticlockwise, right ones clockwise, so the prints zigzag.
 */
export function cascadeTiltFor(id: string, side: 'left' | 'right'): number {
  const mag = [0.8, 1.2, 1.6, 2][hashId(`${id}:cascade`) % 4];
  return side === 'left' ? -mag : mag;
}
