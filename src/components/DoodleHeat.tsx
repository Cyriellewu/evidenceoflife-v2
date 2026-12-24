import { cn } from '@/lib/utils';

// Wobbly rounded squares in a 10x10 box, inset 1 so the stroke never clips.
const CELL_PATHS = [
  'M2.2 1.2 C4 0.8 6.4 1.2 7.8 1.1 C8.8 2.6 8.7 6 8.9 7.9 C6.7 8.9 4 8.5 2 8.8 C1.1 7 1.3 4 1.1 2.3 C1.4 1.8 1.8 1.4 2.2 1.2 Z',
  'M2 1.1 C4.2 1.4 6 0.9 8 1.3 C8.6 3 9 5.4 8.8 8 C6.4 8.6 4.2 9 2.3 8.7 C1.4 7.2 0.9 4.6 1.2 2.1 C1.4 1.6 1.7 1.3 2 1.1 Z',
  'M2.4 0.9 C4.4 1.2 6.2 1.4 7.9 1 C9 2.8 8.6 5.6 9 7.7 C6.8 8.7 4.4 8.8 2.1 9 C1.2 6.9 1.4 4.4 0.9 2.5 C1.2 1.9 1.8 1.2 2.4 0.9 Z',
  'M1.9 1.3 C4 0.9 6.5 1.3 8.1 1.2 C8.7 3.2 8.9 5.8 8.7 8.1 C6.6 8.8 4.1 8.7 2.2 9 C1.3 7.3 1.1 4.7 1.3 2.2 C1.5 1.8 1.7 1.5 1.9 1.3 Z',
] as const;

/** Diagonal pencil strokes (x + y = c) clipped to the cell, from sparse to dense. */
const HATCH_OFFSETS = [[10], [7.5, 12.5], [6, 10, 14], [5, 8, 11, 14]] as const;

export function hatchPath(level: 1 | 2 | 3 | 4): string {
  return HATCH_OFFSETS[level - 1]
    .map(c => {
      const x0 = Math.max(1.6, c - 8.4);
      const x1 = Math.min(8.4, c - 1.6);
      return `M ${x0} ${c - x0} L ${x1} ${c - x1}`;
    })
    .join(' ');
}

interface DoodleHeatCellProps {
  /** 0 = nothing (a faint dot); 1..4 = pencil hatching that gets denser (4 also tints the cell). */
  level: 0 | 1 | 2 | 3 | 4;
  /** Any CSS colour: the activity colour or the primary token. */
  color: string;
  /** Seeds the shape; a day index works. */
  variant?: number;
  className?: string;
}

/**
 * One heatmap cell drawn by hand: a wobbly rounded square, shaded with pencil
 * hatching in `color` the more there is. Fills its (sized) parent. Static and
 * decorative: aria-hidden, the parent carries the label / tooltip.
 */
export function DoodleHeatCell({ level, color, variant = 0, className }: DoodleHeatCellProps) {
  const d = CELL_PATHS[Math.abs(Math.round(variant)) % CELL_PATHS.length];
  return (
    <svg
      aria-hidden
      data-testid="doodle-heat-cell"
      data-level={level}
      viewBox="0 0 10 10"
      className={cn('pointer-events-none block h-full w-full overflow-visible', className)}
    >
      {level === 0 ? (
        // An empty day is a faint dot, not a grey box: nothing to read as "missed".
        <circle cx={5} cy={5} r={1.1} fill="hsl(var(--muted-foreground))" fillOpacity={0.22} data-testid="doodle-heat-empty" />
      ) : (
        <>
          <path d={d} fill={color} fillOpacity={level === 4 ? 0.4 : 0.1} stroke={color} strokeOpacity={0.6} strokeWidth={0.8} strokeLinejoin="round" />
          <path d={hatchPath(level)} fill="none" stroke={color} strokeOpacity={0.9} strokeWidth={0.9} strokeLinecap="round" data-testid="doodle-heat-hatch" />
        </>
      )}
    </svg>
  );
}
