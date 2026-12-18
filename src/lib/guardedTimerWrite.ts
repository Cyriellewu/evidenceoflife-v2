import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Result of a guarded stop write.
 *  applied: this device stopped the session
 *  stale:   the row is no longer the same running session (stopped or restarted
 *           elsewhere, e.g. another tab or the Claude connector); nothing written
 *  error:   the write failed
 */
export type GuardedStopResult = 'applied' | 'stale' | 'error';

/**
 * Stop or complete a running focus timer only if the row is still the session
 * this device saw: same timer_started_at and not yet ended. Same guard as the
 * forgotten-timer auto-stop, so a stale tab cannot overwrite a newer stop.
 */
export async function guardedTimerWrite(
  client: Pick<SupabaseClient, 'from'>,
  id: string,
  snapStart: string,
  patch: Record<string, unknown>,
): Promise<GuardedStopResult> {
  const { data, error } = await client
    .from('todos')
    .update(patch)
    .eq('id', id)
    .eq('timer_started_at', snapStart)
    .is('timer_ended_at', null)
    .select('id');
  if (error) return 'error';
  return data && data.length > 0 ? 'applied' : 'stale';
}
