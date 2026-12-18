import { format } from 'date-fns';
import type { DueWithStats } from '@/hooks/useDues';

/** Returns the habit with `dateKey`'s check-in count replaced, totals and streak recomputed. */
export function withHabitCount(habit: DueWithStats, dateKey: string, count: number): DueWithStats {
  const safe = Math.max(0, Math.floor(count));
  const dailyCounts = { ...(habit.dailyCounts || {}) };
  if (safe === 0) delete dailyCounts[dateKey];
  else dailyCounts[dateKey] = safe;
  const target = Math.max(1, habit.targetCount || 1);
  let currentStreak = 0;
  const cursor = new Date();
  while ((dailyCounts[format(cursor, 'yyyy-MM-dd')] || 0) >= target) {
    currentStreak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  const totalCount = Object.values(dailyCounts).reduce((a, b) => a + b, 0);
  return { ...habit, dailyCounts, totalCount, currentStreak };
}
