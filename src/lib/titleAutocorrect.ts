/**
 * Local, free spelling fix for brand / proper-noun words in a new task or
 * moment, e.g. Chinese dictation's "回复linkedinin" -> "回复LinkedIn".
 * No network, no model: a short built-in list plus the person's own spellings
 * (from recent task titles and tags). Deliberately conservative — a wrong
 * "correction" is worse than none — so it only ever touches Latin-letter
 * words of 4+ letters, never Chinese, digits, acronyms, URLs or emails, and
 * leaves a word alone when two candidates are equally close.
 */

/**
 * Well-known names with their usual casing. Names that are also everyday
 * English words (Apple, Slack, Notion, Zoom, Meta, Stripe, Uber) are left out
 * on purpose so "apple pie" or "zoom in" never change; the person's own
 * capitalised spelling still teaches them through the vocabulary.
 */
const BUILT_IN: readonly string[] = [
  'LinkedIn', 'DoorDash', 'Amazon', 'Google', 'Microsoft', 'Netflix', 'Airbnb',
  'OpenAI', 'Anthropic', 'Claude', 'ChatGPT', 'GitHub', 'LeetCode', 'Figma',
  'YouTube', 'Instagram', 'WeChat', 'Starbucks', 'Costco', 'iPhone', 'Gmail',
  'NYU', 'Spotify', 'TikTok', 'WhatsApp', 'PayPal', 'Venmo', 'Facebook',
  'Xiaohongshu', 'Bilibili', 'Tesla', 'Nvidia',
];
/** Casing fixed on an exact match only: one letter off is a real word ("clause"). */
const EXACT_ONLY = new Set(['claude', 'tesla']);

const MIN_LEN = 4;
/** A Latin word inside any text, including one glued to Chinese characters. */
const WORD = /[A-Za-z0-9]+/g;
/** Characters that make a neighbouring word part of a URL, path, email or identifier. */
const JOINER = /[._\-/@:#=&?%~\\]/;
const CJK = /[\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/;
const URLISH = /(?:\w+:\/\/|www\.)\S*|\S+@\S+/gi;

/** Optimal-string-alignment (Damerau–Levenshtein with adjacent swaps) distance. */
export function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const d: number[][] = Array.from({ length: m + 1 }, (_, i) => [i, ...Array<number>(n).fill(0)]);
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[m][n];
}

/**
 * The person's own proper-noun spellings from their vocabulary entries: words
 * with a capital inside (LinkedIn, NYSC, iPhone), or a capitalised word that
 * is not the start of an English sentence (Chinese titles never capitalise a
 * sentence start, so "Doordash 面试" counts; "Call mom" does not).
 */
export function vocabularyCanonicals(vocabulary: readonly string[]): string[] {
  const out: string[] = [];
  for (const entry of vocabulary) {
    const text = entry.replace(URLISH, ' ');
    const hasCjk = CJK.test(text);
    for (const m of text.matchAll(WORD)) {
      const w = m[0];
      const at = m.index ?? 0;
      if (w.length < MIN_LEN || /\d/.test(w) || !/[A-Z]/.test(w)) continue;
      if (JOINER.test(text[at - 1] ?? '') || JOINER.test(text[at + w.length] ?? '')) continue;
      const innerCap = /[A-Z]/.test(w.slice(1));
      const sentenceStart = text.slice(0, at).trim() === '';
      if (innerCap || hasCjk || !sentenceStart) out.push(w);
    }
  }
  return out;
}

interface Lexicon {
  byLower: Map<string, string>;
  /** Candidates for fuzzy matching (curated, or distinctive enough not to hit everyday words). */
  fuzzy: string[];
}

function buildLexicon(vocabulary: readonly string[]): Lexicon {
  const byLower = new Map<string, string>();
  const fuzzy = new Set<string>();
  for (const w of BUILT_IN) {
    byLower.set(w.toLowerCase(), w);
    if (w.length >= 5 && !EXACT_ONLY.has(w.toLowerCase())) fuzzy.add(w.toLowerCase());
  }
  // The person's own spelling wins over the built-in casing.
  for (const w of vocabularyCanonicals(vocabulary)) {
    const lower = w.toLowerCase();
    byLower.set(lower, w);
    if (w.length >= 6 || /[A-Z]/.test(w.slice(1))) fuzzy.add(lower);
  }
  return { byLower, fuzzy: [...fuzzy] };
}

/** "linkedinin", "amazonon", "googlegoogle": a known word followed by a repeat of its tail or itself. */
function stutterMatch(lower: string, lex: Lexicon): string | null {
  for (const [key, canonical] of lex.byLower) {
    if (key.length < MIN_LEN || lower.length <= key.length || !lower.startsWith(key)) continue;
    const rest = lower.slice(key.length);
    if (rest === key || (rest.length >= 2 && key.endsWith(rest))) return canonical;
  }
  return null;
}

function fuzzyMatch(lower: string, lex: Lexicon): string | null {
  const limit = lower.length >= 8 ? 2 : lower.length >= 5 ? 1 : 0;
  if (limit === 0) return null;
  let best: string | null = null;
  let bestDist = Infinity;
  let tie = false;
  for (const key of lex.fuzzy) {
    if (key[0] !== lower[0] || Math.abs(key.length - lower.length) > limit) continue;
    const dist = editDistance(lower, key);
    if (dist > limit) continue;
    if (dist < bestDist) { best = key; bestDist = dist; tie = false; }
    else if (dist === bestDist) tie = true;
  }
  return best && !tie ? lex.byLower.get(best) ?? null : null;
}

function correctWord(word: string, lex: Lexicon): string {
  if (word.length < MIN_LEN || /\d/.test(word)) return word;
  if (word === word.toUpperCase()) return word; // acronyms and shouting stay as written
  const lower = word.toLowerCase();
  const exact = lex.byLower.get(lower);
  if (exact) return exact;
  return stutterMatch(lower, lex) ?? fuzzyMatch(lower, lex) ?? word;
}

/**
 * Fix misspelled / mis-cased brand and proper-noun words in a title. Chinese
 * and everything else in the text is returned exactly as given.
 */
export function autocorrectTitle(text: string, vocabulary: readonly string[] = []): string {
  if (!text || !/[A-Za-z]/.test(text)) return text;
  const lex = buildLexicon(vocabulary);
  // Leave URLs and emails whole: fix only the spans between them.
  let out = '';
  let last = 0;
  for (const m of text.matchAll(URLISH)) {
    const at = m.index ?? 0;
    out += fixSpan(text.slice(last, at), lex) + m[0];
    last = at + m[0].length;
  }
  return out + fixSpan(text.slice(last), lex);
}

function fixSpan(span: string, lex: Lexicon): string {
  return span.replace(WORD, (word, at: number) => {
    if (JOINER.test(span[at - 1] ?? '') || JOINER.test(span[at + word.length] ?? '')) return word;
    return correctWord(word, lex);
  });
}
