/**
 * The postcard's words, in the current UI language only. Pure: no zh/en mixing.
 * Place is left out when unknown; nothing here ever invents a place or a date.
 */
export type PostcardLang = 'zh' | 'en';

export function footerLine(lang: PostcardLang, dateText: string, place?: string | null): string {
  const p = place?.trim();
  if (lang === 'zh') return `${p ? `地点 · ${p}   ` : ''}日期 · ${dateText}`;
  return `${p ? `Place · ${p}   ` : ''}Date · ${dateText}`;
}

/** Clip long names for the postmark ring. */
export function clipText(s: string, max: number): string {
  const chars = Array.from(s);
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : s;
}
