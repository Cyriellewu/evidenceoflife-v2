import { blobLevel } from '@/components/DoodleCircle';

/**
 * How a day is coloured in: intensity from how much was logged, hue from the
 * most common activity colour (first one wins a tie), the accent when none.
 */
export function dayBlobStyle(items: { color: string }[]): { level: 0 | 1 | 2 | 3 | 4; color: string } {
  const counts = new Map<string, number>();
  for (const it of items) counts.set(it.color, (counts.get(it.color) ?? 0) + 1);
  let color = 'hsl(var(--primary))';
  let best = 0;
  for (const [c, n] of counts) if (n > best) { best = n; color = c; }
  return { level: blobLevel(items.length), color };
}

/** The day's most common category words (up to `max`), most frequent first; ties keep first-seen order. */
export function dayCategories(items: { category?: string }[], max = 3): string[] {
  const counts = new Map<string, number>();
  for (const it of items) if (it.category) counts.set(it.category, (counts.get(it.category) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map(([c]) => c);
}

/** A small stable tilt per date (-2 to +2 degrees, never flat), so prints look pinned by hand. */
export function printTilt(dayOfMonth: number): number {
  return [-2, 1.5, -1, 2, -1.5, 1, 2, -2][dayOfMonth % 8];
}
