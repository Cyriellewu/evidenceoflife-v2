import { cn } from '@/lib/utils';

// Hand-drawn feel: a few slightly different marker loops so neighbouring uses
// never look stamped. Each starts and ends near the same spot and overshoots a
// little, the way a real circle closes. viewBox is 40x40.
const CIRCLE_PATHS = [
  'M10 8 C17 2 31 3 35 12 C39 21 33 33 22 35 C11 37 3 29 4 19 C5 10 14 4 24 5 C29 6 33 9 35 14',
  'M8 11 C13 4 28 2 34 10 C40 18 36 31 25 35 C14 39 4 31 4 21 C4 12 11 5 21 4 C27 4 32 7 34 11',
  'M12 6 C21 1 34 6 36 16 C38 26 30 36 19 36 C9 36 3 27 5 17 C7 9 15 3 25 5 C30 6 34 10 35 15',
] as const;

interface DoodleCircleProps {
  /** Which loop to draw (0 to 2); wraps around, so a day number works as a seed. */
  variant?: number;
  /** Draw the stroke on when it appears. Off under prefers-reduced-motion regardless. */
  animate?: boolean;
  className?: string;
  strokeWidth?: number;
}

/**
 * An imperfect ink circle, like someone circled a date with a marker. Absolutely
 * positioned: put it inside a `relative` box and it spills slightly past the
 * edges. The colour is the primary token.
 */
export function DoodleCircle({ variant = 0, animate = true, className, strokeWidth = 2.2 }: DoodleCircleProps) {
  const d = CIRCLE_PATHS[((variant % CIRCLE_PATHS.length) + CIRCLE_PATHS.length) % CIRCLE_PATHS.length];
  return (
    <svg
      aria-hidden
      data-testid="doodle-circle"
      viewBox="0 0 40 40"
      fill="none"
      className={cn('pointer-events-none absolute -inset-[3px] h-[calc(100%+6px)] w-[calc(100%+6px)] overflow-visible', className)}
    >
      <path
        d={d}
        pathLength={1}
        stroke="hsl(var(--primary))"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        className={cn(animate && 'doodle-draw')}
        style={{ strokeDasharray: 1, strokeDashoffset: 0 }}
      />
    </svg>
  );
}

const UNDERLINE_PATHS = [
  'M2 5 C10 2 18 7 28 3.5 C36 1.5 44 5 48 3',
  'M2 3 C12 6 20 1.5 30 4.5 C38 6.5 44 3 48 4.5',
] as const;

/** A short wobbly marker line for under a date. Same rules as DoodleCircle. */
export function DoodleUnderline({ variant = 0, animate = true, className, strokeWidth = 2 }: DoodleCircleProps) {
  const d = UNDERLINE_PATHS[((variant % UNDERLINE_PATHS.length) + UNDERLINE_PATHS.length) % UNDERLINE_PATHS.length];
  return (
    <svg
      aria-hidden
      data-testid="doodle-underline"
      viewBox="0 0 50 8"
      fill="none"
      preserveAspectRatio="none"
      className={cn('pointer-events-none absolute inset-x-0 -bottom-1 h-1.5 w-full overflow-visible', className)}
    >
      <path
        d={d}
        pathLength={1}
        stroke="hsl(var(--primary))"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        opacity={0.8}
        className={cn(animate && 'doodle-draw')}
        style={{ strokeDasharray: 1, strokeDashoffset: 0 }}
      />
    </svg>
  );
}
