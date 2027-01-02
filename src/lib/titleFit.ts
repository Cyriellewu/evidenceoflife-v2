/**
 * How many lines a block title wraps onto at a given width, so a timeline
 * block can grow to hold its whole title instead of cutting it with "…"
 * (pm audit #6, owner rule: no truncation).
 *
 * Uses a canvas to measure when one is available; otherwise (tests) a rough
 * per-character width. Latin text wraps at spaces, CJK at any character, and
 * a word wider than the line breaks anywhere (matching `overflow-wrap: anywhere`).
 */

const CJK_RANGES = '\\u2E80-\\u9FFF\\uAC00-\\uD7AF\\uF900-\\uFAFF\\uFF00-\\uFFEF';
const CJK = new RegExp(`[${CJK_RANGES}]`);
/** One CJK character, a word with its trailing spaces, or a run of spaces. */
const TOKENS = new RegExp(`[${CJK_RANGES}]|[^\\s${CJK_RANGES}]+\\s*|\\s+`, 'g');

let ctx: CanvasRenderingContext2D | null | undefined;
let family = '';
/** The font last set on the context: assigning ctx.font parses it, so skip it when unchanged. */
let ctxFont = '';
/**
 * Measured widths by "fontPx|text". titleLineCount measures every growing
 * prefix of every title on each render (262ms on a switch to Timeline in the
 * smoothness audit), and the same strings come back render after render.
 * Cleared when it fills up and whenever a web font finishes loading, since
 * widths measured in the fallback font are then stale.
 */
const WIDTH_CACHE_MAX = 20000;
const widthCache = new Map<string, number>();

function canvas(): CanvasRenderingContext2D | null {
  if (ctx !== undefined) return ctx;
  ctx = null;
  try {
    if (typeof document === 'undefined' || /jsdom/i.test(navigator.userAgent)) return ctx;
    ctx = document.createElement('canvas').getContext('2d');
    family = getComputedStyle(document.body).fontFamily || 'serif';
    document.fonts?.addEventListener?.('loadingdone', () => widthCache.clear());
  } catch {
    ctx = null;
  }
  return ctx;
}

function textWidth(text: string, fontPx: number): number {
  const c = canvas();
  if (c) {
    const key = `${fontPx}|${text}`;
    const cached = widthCache.get(key);
    if (cached !== undefined) return cached;
    const font = `500 ${fontPx}px ${family}`;
    if (font !== ctxFont) {
      c.font = font;
      ctxFont = font;
    }
    const w = c.measureText(text).width;
    if (widthCache.size >= WIDTH_CACHE_MAX) widthCache.clear();
    widthCache.set(key, w);
    return w;
  }
  let w = 0;
  for (const ch of text) w += CJK.test(ch) ? fontPx : fontPx * 0.56;
  return w;
}

/** Test helper: drop the canvas, font and width cache so a test can install its own canvas. */
export function __resetTitleFitForTests(): void {
  ctx = undefined;
  family = '';
  ctxFont = '';
  widthCache.clear();
}

/**
 * Wrapped line count of `text` in a box `widthPx` wide at `fontPx` (at least 1).
 * `indentPx` is taken by inline content before the text on the first line (an
 * icon or photo the title flows around).
 */
export function titleLineCount(text: string, widthPx: number, fontPx: number, indentPx = 0): number {
  const title = text.trim();
  if (!title || widthPx <= 0) return 1;
  // A little slack: canvas and layout round differently.
  const max = widthPx * 0.96;
  const tokens = title.match(TOKENS) ?? [title];
  let lines = 1;
  let line = '';
  let used = Math.min(indentPx, max);
  for (const token of tokens) {
    const next = line + token;
    if (used + textWidth(next.trimEnd(), fontPx) <= max) { line = next; continue; }
    if (line || used > 0) { lines += 1; line = ''; used = 0; }
    // A single word longer than the line breaks anywhere.
    let rest = token.trimEnd();
    while (rest && textWidth(rest, fontPx) > max) {
      let n = rest.length - 1;
      while (n > 1 && textWidth(rest.slice(0, n), fontPx) > max) n -= 1;
      // Always consume at least one character: a lane narrower than one glyph
      // (a narrow window) left a 1-char `rest` unchanged and froze the page.
      rest = rest.slice(Math.max(1, n));
      lines += 1;
    }
    line = rest ? rest + token.slice(token.trimEnd().length) : '';
  }
  return lines;
}

/** Tallest whole number of text lines that fit, so a title in a crowded spot is never cut through a line. */
export function wholeLinesPx(availablePx: number, linePx: number): number {
  return Math.max(linePx, Math.floor(availablePx / linePx) * linePx);
}

/**
 * Lays out timeline blocks so each can grow to hold its wrapped title.
 *
 * `place(grownPx)` runs the view's column packer, reserving `grownPx(id)` px of
 * height for a block (0 = its time-based height). A block's growth is reserved
 * (pushing an overlapped neighbour into a side column) only when that adds no
 * column anywhere: an extra column narrows every lane, every title then needs
 * more lines, and a dense morning cascades into slivers too thin for any title.
 * Otherwise the block grows into the free space below it, never onto a later
 * block that shares its width.
 */
export function fitTitlesInColumns<P>(
  place: (grownPx: (id: string) => number) => P[],
  info: (p: P) => { id: string; col: number; cols: number; topPx: number; needPx: number },
): { placed: P[]; grownPx: Map<string, number> } {
  const reserved = new Map<string, number>();
  let placed = place(() => 0);
  let rows = placed.map(info);
  const wanting = rows.filter(r => r.needPx > 0).sort((a, b) => a.topPx - b.topPx);
  for (const r of wanting) {
    reserved.set(r.id, r.needPx);
    const trial = place(id => reserved.get(id) ?? 0);
    const trialRows = trial.map(info);
    const colsBefore = new Map(rows.map(x => [x.id, x.cols]));
    if (trialRows.some(x => x.cols > (colsBefore.get(x.id) ?? x.cols))) {
      reserved.delete(r.id);
    } else {
      placed = trial;
      rows = trialRows;
    }
  }
  const grownPx = new Map<string, number>();
  for (const r of rows) {
    if (r.needPx <= 0) continue;
    let room = Infinity;
    for (const o of rows) {
      // Any later block sharing some of this one's width (its column, or a wider block below).
      const sharesWidth = o.col / o.cols < (r.col + 1) / r.cols && r.col / r.cols < (o.col + 1) / o.cols;
      if (sharesWidth && o.topPx > r.topPx) room = Math.min(room, o.topPx - r.topPx - 2);
    }
    grownPx.set(r.id, Math.max(reserved.get(r.id) ?? 0, Math.min(r.needPx, room)));
  }
  return { placed, grownPx };
}
