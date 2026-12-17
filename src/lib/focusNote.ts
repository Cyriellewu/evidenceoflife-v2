/**
 * The one line typed under "What did you do?" when a focus session ends.
 *
 * A session that stays on its task (the usual case) keeps the line in the
 * task's note, which Recap already shows under the task. A session logged as
 * its own moment (it ended on another day) puts the line in that moment's
 * text, as the older recap prompt did. A stale stop (another device already
 * stopped it) writes nothing.
 */
export interface SaveFocusNoteArgs {
  note?: string;
  title: string;
  todoId: string;
  existingNote?: string | null;
  result: { momentId: string | null; stale?: boolean };
  editMoment?: (id: string, updates: { text: string }) => unknown;
  updateTodo: (id: string, patch: { note: string }) => unknown;
}

export function focusNoteText(existing: string | null | undefined, line: string): string {
  const prev = (existing ?? '').trim();
  return prev ? `${prev}\n${line}` : line;
}

export async function saveFocusNote({ note, title, todoId, existingNote, result, editMoment, updateTodo }: SaveFocusNoteArgs): Promise<boolean> {
  const line = (note ?? '').trim();
  if (!line || result.stale) return false;
  try {
    if (result.momentId && editMoment) {
      await editMoment(result.momentId, { text: `${title} · ${line}` });
    } else {
      await updateTodo(todoId, { note: focusNoteText(existingNote, line) });
    }
    return true;
  } catch {
    return false;
  }
}

/** The quiet confirmation after Save, so "did it save?" never needs guessing (pm-14). */
export function focusSavedText(workingSec: number, lang: string, completed: boolean): string {
  const min = Math.max(1, Math.round(workingSec / 60));
  if (lang === 'zh') return completed ? `已保存 ${min} 分钟，任务完成` : `已保存 ${min} 分钟`;
  return completed ? `Saved ${min} min · task done` : `Saved ${min} min`;
}
