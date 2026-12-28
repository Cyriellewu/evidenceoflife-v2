import { autoClassifyTag, TAG_CATEGORY_COLORS } from '@/lib/autoTag';
import { resolveWorkType, WORK_TYPE_META } from '@/lib/workType';

/**
 * The focus timer's one ink, for the pill on every page and the card it opens:
 * the task's tag colour, else its work type's colour (what Plan already used
 * for the card and the journal bubble). Before, the pill was the activity
 * accent on Day › Tasks (grey for an interview task) and a fixed indigo on every
 * other page (pm audit #4).
 */
export function timerInkFor(todo: { id: string; title: string; tags?: string[] | null }): string {
  const tag = todo.tags?.[0] || autoClassifyTag(todo.title);
  const tagColor = tag ? TAG_CATEGORY_COLORS[tag.toLowerCase()] : undefined;
  if (tagColor) return tagColor;
  const workType = resolveWorkType({ entity: 'todo', id: todo.id, title: todo.title, tags: todo.tags ?? undefined });
  return WORK_TYPE_META[workType].color;
}
