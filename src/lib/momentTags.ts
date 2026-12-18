// Internal/system tags that are plumbing only — never shown to the user as
// evidence labels. Keeps meaningful category tags (e.g. "thought", "study").
/** Marks a moment whose photo is a cut-out keepsake (drawn as a sticker with a postmark). */
export const KEEPSAKE_TAG = 'keepsake';

const HIDDEN_MOMENT_TAGS = new Set([
  KEEPSAKE_TAG,
  'focus-session',
  'step-session',
  'capture-note',
  'daily-reflection',
  '__recap_daily__',
]);

function isHiddenMomentTag(tag: string): boolean {
  return (
    HIDDEN_MOMENT_TAGS.has(tag) ||
    tag.startsWith('todo-session:') ||
    tag.startsWith('mood:') ||
    tag.startsWith('dish:')
  );
}

/** Meaningful category tags for a moment, used to render small "evidence" chips. */
export function getMomentDisplayTags(tags?: string[] | null): string[] {
  if (!tags) return [];
  return tags.filter(tag => !isHiddenMomentTag(tag));
}

export function isKeepsakeMoment(tags?: string[] | null): boolean {
  return !!tags?.includes(KEEPSAKE_TAG);
}

/** Tags for category/colour lookups: the keepsake marker says how a photo is drawn, not what the moment was. */
export function withoutKeepsakeTag<T extends string[] | undefined>(tags: T): T {
  return (tags ? tags.filter(tag => tag !== KEEPSAKE_TAG) : tags) as T;
}
