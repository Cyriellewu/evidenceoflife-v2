/**
 * Small, dependency-free text helpers for matching what was typed against
 * place names: accent/case folding and typo-tolerant word matching
 * ("rockerfeler" → Rockefeller, "butlr" → Butler). Pure.
 */

export const foldText = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Folded, with spaces and punctuation removed: "Butler  Library" → "butlerlibrary". */
export const compactText = (v: string) => foldText(v).replace(/[^\p{L}\p{N}]+/gu, '');
export const textWords = (v: string) => foldText(v).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

export const CJK_RE = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;

/** Optimal-string-alignment distance (Levenshtein + adjacent swaps), capped at max + 1. */
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev2: number[] = new Array(b.length + 1).fill(0);
  let prev: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur: number[] = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v);
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
    prev2.splice(0, prev2.length, ...prev);
    prev = cur;
  }
  return prev[b.length];
}

/** Typos allowed for a typed word of this length: none under 5 letters. */
const allowedTypos = (len: number) => (len >= 8 ? 2 : len >= 5 ? 1 : 0);

/**
 * Does a typed word (folded, Latin, 5+ letters) match one of the name's words
 * despite a typo — either the whole word or its beginning (the person stopped
 * typing: "rockerfe" → "rockefeller")?
 */
export function fuzzyWordMatch(typed: string, nameWords: string[]): boolean {
  const max = allowedTypos(typed.length);
  if (max === 0 || CJK_RE.test(typed)) return false;
  return nameWords.some((w) => {
    if (w.length < 4) return false;
    if (editDistance(typed, w, max) <= max) return true;
    // Prefix: compare with the start of the name word at about the typed length.
    for (let len = typed.length - 1; len <= typed.length + 1; len++) {
      if (len < 4 || len >= w.length) continue;
      if (editDistance(typed, w.slice(0, len), max) <= max) return true;
    }
    return false;
  });
}
