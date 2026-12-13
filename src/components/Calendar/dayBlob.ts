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
