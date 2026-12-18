/**
 * How a place name goes on a small surface (a round postmark, a polaroid
 * caption): never cut a name that can be written whole, and never "…" after
 * a word.
 *
 * Rule, in order:
 * 1. One line at the largest size that fits ("New York").
 * 2. Two lines, the place first and its city second ("Columbia University" /
 *    "New York"), again at the largest size that fits. A place without a city
 *    wraps between words ("Truckee River" / "Whitewater Park"); Chinese wraps
 *    between characters.
 * 3. Only a very long name gets a short form: the city is dropped, then the
 *    place keeps its first whole words that fit, with no dangling "at" / "of"
 *    and no "…" ("Sand Harbor Beach at Lake Tahoe" → "Sand Harbor Beach").
 *    Only Chinese, cut between characters, and a single word wider than the
 *    surface end in "…".
 *
 * Pure: widths come from `measure` (default: an estimate in ems, so DOM
 * callers need no canvas); a canvas caller can pass `ctx.measureText`.
 */

export interface PlaceLabelOptions {
  /** Line width, in the units `measure` returns at scale 1 (ems for the default). */
  width: number;
  /** Most lines the surface has room for (default 2). */
  maxLines?: number;
  /** Relative type sizes to try, largest first (default [1]); the last is the floor. */
  scales?: number[];
  /** Width of a string at scale 1 (default `estimateEm`). */
  measure?: (s: string) => number;
}

export interface PlaceLabelFit {
  lines: string[];
  /** Index into `scales` of the size used. */
  step: number;
  /** True when part of the name was left out (city dropped or words cut). */
  shortened: boolean;
}

const CJK = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef\u3000-\u303f]/;

/** A rough glyph width in ems for proportional Latin and full-width CJK text. */
export function estimateEm(s: string): number {
  let w = 0;
  for (const ch of s) {
    if (CJK.test(ch)) w += 1;
    else if (ch === ' ') w += 0.27;
    else if (/[ijlftrI.,:;'!|·]/.test(ch)) w += 0.3;
    else if (/[mwMW]/.test(ch)) w += 0.82;
    else if (/[A-Z]/.test(ch)) w += 0.66;
    else w += 0.53;
  }
  return w;
}

/** A postcode, a bare number or a US state code ("10027", "NY 10013", "NY"). */
const isPostalPart = (s: string) => /^(?:[A-Z]{2}\s*)?\d[\d\s-]*$|^[A-Z]{2}$/.test(s);

/**
 * The place and its city from a saved name: "Columbia University, New York" →
 * place "Columbia University", city "New York". Postcodes and state codes are
 * skipped. "X in the City of Y" gives Y back as the city.
 */
export function placeParts(name: string): { primary: string; secondary?: string } {
  const parts = name.replace(/\s+/g, ' ').split(/\s*[,，、]\s*/).map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return { primary: '' };
  let primary = parts[0];
  let secondary: string | undefined;
  const official = /^(.+?)\s+(?:in|of) the city of\s+(.+)$/i.exec(primary);
  if (official) {
    primary = official[1];
    secondary = official[2];
  }
  secondary ??= parts.slice(1).find((p) => !isPostalPart(p) && p !== primary);
  return secondary ? { primary, secondary } : { primary };
}

/** Greedy word wrap (character wrap for Chinese) into at most `max` lines, or null if it does not fit. */
function wrap(text: string, fits: (s: string) => boolean, max: number): string[] | null {
  const sep = CJK.test(text) && !/[a-z]{2}/i.test(text) ? '' : ' ';
  const units = sep ? text.split(' ') : Array.from(text.replace(/\s+/g, ''));
  const lines: string[] = [];
  let line = '';
  for (const u of units) {
    const joined = line ? line + sep + u : u;
    if (fits(joined)) { line = joined; continue; }
    if (!line || !fits(u)) return null;
    lines.push(line);
    line = u;
    if (lines.length >= max) return null;
  }
  if (line) lines.push(line);
  return lines.length <= max ? lines : null;
}

/** Words a short form must not end on ("Beach at", "Museum of the"). */
const CONNECTOR = /^(?:at|of|in|on|the|and|&|by|for|to|de|du|la|le|del|-|–|·)$/i;
const trimConnectors = (words: string[]) => {
  let n = words.length;
  while (n > 0 && CONNECTOR.test(words[n - 1])) n--;
  return words.slice(0, n);
};

/** Lay a place name out on a small surface (see the rule at the top of this file). */
export function fitPlaceLabel(name: string, opts: PlaceLabelOptions): PlaceLabelFit {
  const measure = opts.measure ?? estimateEm;
  const scales = opts.scales?.length ? opts.scales : [1];
  const maxLines = Math.max(1, opts.maxLines ?? 2);
  const { primary, secondary } = placeParts(name);
  if (!primary) return { lines: [], step: 0, shortened: false };
  const full = secondary ? `${primary}, ${secondary}` : primary;
  const fitsAt = (step: number) => (s: string) => measure(s) * scales[step] <= opts.width;

  for (let lineCount = 1; lineCount <= maxLines; lineCount++) {
    for (let step = 0; step < scales.length; step++) {
      const fits = fitsAt(step);
      if (lineCount === 1) {
        if (fits(full)) return { lines: [full], step, shortened: false };
        continue;
      }
      if (secondary) {
        const head = fits(secondary) ? wrap(primary, fits, lineCount - 1) : null;
        if (head) return { lines: [...head, secondary], step, shortened: false };
      } else {
        const lines = wrap(primary, fits, lineCount);
        if (lines) return { lines, step, shortened: false };
      }
    }
  }

  // Very long: drop the city, then cut the place after its last whole word.
  const floor = scales.length - 1;
  const fits = fitsAt(floor);
  for (let step = 0; secondary && step < scales.length; step++) {
    const lines = wrap(primary, fitsAt(step), maxLines);
    if (lines) return { lines, step, shortened: true };
  }
  const cjk = CJK.test(primary) && !/[a-z]{2}/i.test(primary);
  const units = cjk ? Array.from(primary.replace(/\s+/g, '')) : primary.split(' ');
  const sep = cjk ? '' : ' ';
  for (let n = units.length - 1; n >= 1; n--) {
    const kept = cjk ? units.slice(0, n) : trimConnectors(units.slice(0, n));
    if (!kept.length) continue;
    const lines = wrap(kept.join(sep) + (cjk ? '…' : ''), fits, maxLines);
    if (lines) return { lines, step: floor, shortened: true };
  }
  // A single word wider than the surface: keep the characters that fit.
  const chars = Array.from(primary);
  let cut = chars.length - 1;
  while (cut > 1 && !fits(chars.slice(0, cut).join('') + '…')) cut--;
  return { lines: [chars.slice(0, cut).join('') + '…'], step: floor, shortened: true };
}

/**
 * The 88px round Recap postmark: caption2 serif inside the ring (about 70px of
 * line), the place on up to two lines above the date ("Joe Coffee" / "New
 * York"). A third line crowds the ring, and no smaller type token exists, so
 * a place too long for one line keeps the place and leaves the city out.
 */
export const POSTMARK_RING_LABEL: Required<Omit<PlaceLabelOptions, 'measure'>> = { width: 70 / 13, maxLines: 2, scales: [1] };

/**
 * The album stamp (SVG, 100 units): the place curves along the top arc, the
 * city along the bottom arc. Width is the usable arc length in ems at 11.5
 * units; the type can step down to 9 units.
 */
export const POSTMARK_ARC_FONT = [11.5, 10.25, 9] as const;
export const POSTMARK_ARC_LABEL: Required<Omit<PlaceLabelOptions, 'measure'>> = {
  width: 86 / 11.5,
  maxLines: 2,
  scales: POSTMARK_ARC_FONT.map((f) => f / 11.5),
};
