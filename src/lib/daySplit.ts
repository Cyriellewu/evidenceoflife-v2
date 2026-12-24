/**
 * "About today": one free-text description of the day, split into a caption
 * per proposed photo moment.
 *
 * The server path (edge function `day-split`) gets only the text and, per
 * moment, its index, start/end clock time, place name and photo count: never
 * photos or coordinates. Its answer is validated here before anything is
 * shown. The demo, and any failed call, use `localSplit`, a deterministic
 * splitter that cuts the text at sentence ends and words like "then" / 然后
 * and hands the pieces out in order. Nothing is ever saved automatically: the
 * captions land in the review sheet's inputs for the person to edit.
 */

/** Same caps as the edge function. */
export const MAX_DAY_TEXT = 2000;
export const MAX_SPLIT_GROUPS = 30;
export const MAX_CAPTION = 200;

export interface DaySplitGroup {
  index: number;
  start: string | null;
  end: string | null;
  place: string | null;
  photos: number;
}

export interface DaySplitRequest {
  text: string;
  lang: 'zh' | 'en';
  groups: DaySplitGroup[];
}

export interface DaySplitResult {
  captions: (string | null)[];
  /** A place the person named for a moment, when it differs from the one shown. */
  places: (string | null)[];
}

/** Trim and cap what is sent: text ≤ 2000 chars, ≤ 30 moments, place names ≤ 80. */
export function buildDaySplitRequest(text: string, lang: 'zh' | 'en', groups: DaySplitGroup[]): DaySplitRequest {
  return {
    text: text.trim().slice(0, MAX_DAY_TEXT),
    lang,
    groups: groups.slice(0, MAX_SPLIT_GROUPS).map((g, index) => ({
      index,
      start: g.start,
      end: g.end,
      place: g.place ? g.place.slice(0, 80) : null,
      photos: Math.max(0, Math.floor(g.photos)),
    })),
  };
}

const cap = (s: string) => s.trim().slice(0, MAX_CAPTION);

/**
 * Accept the server's answer only when it has exactly one entry per moment,
 * each index once, and every caption / place a short string or null.
 * Anything else is null, and the caller falls back to `localSplit`.
 */
export function validateDaySplitResponse(raw: unknown, groupCount: number): DaySplitResult | null {
  let data = raw;
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch { return null; }
  }
  const list = (data as { captions?: unknown } | null)?.captions;
  if (!Array.isArray(list) || list.length !== groupCount) return null;
  const captions: (string | null)[] = Array(groupCount).fill(null);
  const places: (string | null)[] = Array(groupCount).fill(null);
  const seen = new Set<number>();
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') return null;
    const { index, caption, place } = entry as { index?: unknown; caption?: unknown; place?: unknown };
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= groupCount || seen.has(index)) return null;
    seen.add(index);
    if (caption !== null && caption !== undefined && typeof caption !== 'string') return null;
    if (place !== null && place !== undefined && typeof place !== 'string') return null;
    if (typeof caption === 'string' && caption.length > MAX_CAPTION * 2) return null; // runaway output
    captions[index] = typeof caption === 'string' && caption.trim() ? cap(caption) : null;
    places[index] = typeof place === 'string' && place.trim() ? place.trim().slice(0, 80) : null;
  }
  return { captions, places };
}

// Hard sentence ends, then "then"-like words. 再 only after a pause mark
// (so 再见 / 再来 inside a phrase are left alone).
const HARD_BREAK = /[。！？!?；;\n]+|\.(?=\s|$)/;
// A time-of-day word after a comma starts a new piece too (the word is kept).
const ZH_THEN = /(?:[，,、]\s*)?(?:然后|之后|接着|后来|最后|随后)|[，,、]\s*再|[，,、]\s*(?=早上|上午|中午|下午|傍晚|晚上|夜里)/;
const EN_THEN = /(?:,\s*)?\b(?:and then|then|after that|afterwards|finally)\b/i;

/** Cut a day's description into its pieces, in the order told. */
export function splitDayText(text: string): string[] {
  const out: string[] = [];
  for (const sentence of text.split(HARD_BREAK)) {
    for (const zhPart of sentence.split(ZH_THEN)) {
      for (const part of zhPart.split(EN_THEN)) {
        const piece = part.replace(/^[\s,，、]+|[\s,，、]+$/g, '');
        if (piece) out.push(piece);
      }
    }
  }
  return out;
}

/**
 * Hand the pieces to the moments in order. Same count: one each. Fewer
 * pieces: the first moments get one each, the rest stay empty. More pieces:
 * spread evenly, neighbours joined, so the order is kept.
 */
export function localSplit(text: string, groupCount: number, lang: 'zh' | 'en'): DaySplitResult {
  const pieces = splitDayText(text.slice(0, MAX_DAY_TEXT));
  const captions: (string | null)[] = Array(groupCount).fill(null);
  if (groupCount > 0 && pieces.length > 0) {
    const join = lang === 'zh' ? '，' : ', ';
    if (pieces.length <= groupCount) {
      pieces.forEach((p, i) => { captions[i] = cap(p); });
    } else {
      const buckets: string[][] = Array.from({ length: groupCount }, () => []);
      pieces.forEach((p, i) => buckets[Math.floor((i * groupCount) / pieces.length)].push(p));
      buckets.forEach((b, i) => { captions[i] = b.length ? cap(b.join(join)) : null; });
    }
  }
  return { captions, places: Array(groupCount).fill(null) };
}

export interface DaySplitDeps {
  isDemo: boolean;
  /** Calls the edge function; resolves to its JSON body. */
  invoke: (body: DaySplitRequest) => Promise<{ data: unknown; error: unknown }>;
}

/** One call per button press. `fallback` says the local splitter was used after a failed call. */
export async function requestDaySplit(
  req: DaySplitRequest,
  deps: DaySplitDeps,
): Promise<DaySplitResult & { source: 'server' | 'local'; fallback: boolean }> {
  const n = req.groups.length;
  if (deps.isDemo) return { ...localSplit(req.text, n, req.lang), source: 'local', fallback: false };
  try {
    const { data, error } = await deps.invoke(req);
    const ok = !error ? validateDaySplitResponse(data, n) : null;
    if (ok) return { ...ok, source: 'server', fallback: false };
  } catch {
    /* fall through to the local splitter */
  }
  return { ...localSplit(req.text, n, req.lang), source: 'local', fallback: true };
}
