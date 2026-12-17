/** Bring a task row into view (the timer pill's tap; pm-15). No-op when the row is not on screen. */
export function scrollToTask(todoId: string): void {
  if (typeof document === 'undefined') return;
  const row = document.querySelector(`[data-task-id="${typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(todoId) : todoId}"]`);
  if (!row) return;
  const reduce = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  row.scrollIntoView?.({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
}
