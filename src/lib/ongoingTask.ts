/**
 * The one task that reads "Ongoing" in the list (pm-15): of every running
 * task timer and every task with a running step, the one started last. With
 * several timers running, the other rows keep their lit timer icon but no
 * second "Ongoing" marker.
 */
export function pickOngoingTaskId(
  runningTodos: ReadonlyArray<{ id: string; timer_started_at: string | null }>,
  runningSteps: ReadonlyArray<{ parentId: string; step: { timer_started_at?: string | null } }>,
): string | null {
  let best: { id: string; at: number } | null = null;
  const consider = (id: string, iso: string | null | undefined) => {
    const at = iso ? new Date(iso).getTime() : NaN;
    const score = Number.isFinite(at) ? at : -Infinity;
    if (!best || score > best.at) best = { id, at: score };
  };
  runningTodos.forEach(t => consider(t.id, t.timer_started_at));
  runningSteps.forEach(s => consider(s.parentId, s.step.timer_started_at));
  return (best as { id: string; at: number } | null)?.id ?? null;
}
