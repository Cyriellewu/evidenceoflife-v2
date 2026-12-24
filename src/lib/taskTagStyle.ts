/**
 * How a task row draws its category tag and work type. Temporary, so the
 * owner can compare: `?tags=a|b|c` (default `b`, the closest to the earlier
 * coloured tags the owner liked). After the pick, the others are deleted.
 *
 * - `a`: small icon and word, both in the tag's colour, no background.
 * - `b`: small chip tinted with the tag's colour (icon + word in that colour).
 * - `c`: small dot in the tag's colour, word stays muted.
 */
export type TaskTagStyle = 'a' | 'b' | 'c';

export const DEFAULT_TASK_TAG_STYLE: TaskTagStyle = 'b';

export function getTaskTagStyle(search: string = typeof window !== 'undefined' ? window.location.search : ''): TaskTagStyle {
  try {
    const raw = new URLSearchParams(search).get('tags')?.toLowerCase();
    return raw === 'a' || raw === 'b' || raw === 'c' ? raw : DEFAULT_TASK_TAG_STYLE;
  } catch {
    return DEFAULT_TASK_TAG_STYLE;
  }
}
