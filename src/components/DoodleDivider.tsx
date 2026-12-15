import { cn } from '@/lib/utils';

const WIDTH = 1200;
const cache = new Map<number, string>();

/** A long, slightly wavy hand-drawn line in a WIDTH x 4 box. Deterministic per seed. */
export function wavyDividerPath(seed: number): string {
  const hit = cache.get(seed);
  if (hit) return hit;
  const pts: string[] = [];
  for (let x = 0; x <= WIDTH; x += 8) {
    const y = 2 + 0.7 * Math.sin(x * 0.045 + seed) + 0.4 * Math.sin(x * 0.13 + seed * 2.1);
    pts.push(`${x === 0 ? 'M' : 'L'} ${x} ${y.toFixed(2)}`);
  }
  const d = pts.join(' ');
  cache.set(seed, d);
  return d;
}

interface DoodleDividerProps {
  /** Colour comes from the text colour (currentColor): pass e.g. `text-border/40`. */
  className?: string;
  /**
   * Draw over the top or bottom edge of a `relative` parent without taking
   * space (pair it with a transparent border so geometry stays put). Omit for
   * an in-flow 1px line (also a flex item: add `flex-1`).
   */
  edge?: 'top' | 'bottom';
  seed?: number;
}

/**
 * A hairline drawn by hand: the same 1px footprint as the border it replaces,
 * with a gentle wave that spills a pixel either way. Fixed wavelength, clipped
 * to its width. Decorative, static: aria-hidden.
 */
export function DoodleDivider({ className, edge, seed = 1 }: DoodleDividerProps) {
  return (
    <span
      aria-hidden
      data-testid="doodle-divider"
      className={cn(
        'pointer-events-none block h-px',
        edge ? 'absolute inset-x-0' : 'relative w-full',
        edge === 'top' && 'top-0',
        edge === 'bottom' && 'bottom-0',
        className,
      )}
      style={{ overflowX: 'clip' }}
    >
      <svg
        viewBox={`0 0 ${WIDTH} 4`}
        width={WIDTH}
        height={4}
        fill="none"
        className="absolute left-0 top-1/2 max-w-none -translate-y-1/2 overflow-visible"
      >
        <path d={wavyDividerPath(seed)} stroke="currentColor" strokeWidth={1} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
    </span>
  );
}

const RULE_PATHS = [
  'M2 5.2 C14 3.6 26 6.4 40 4.6 C54 3 66 6 80 4.4 C88 3.6 94 4.4 98 4.8',
  'M2 4.4 C12 6 24 3.4 38 5 C52 6.4 64 3.6 78 5.2 C86 6 93 4.6 98 4',
  'M2 5 C16 4 22 6.2 38 4.8 C50 3.6 62 5.8 76 4.6 C85 3.8 92 5.4 98 5.2',
] as const;

/**
 * A short hand-inked rule for section headings: one marker stroke with a
 * second, fainter pass, stretched to its width. Use in place of a hairline
 * `border-t` between nav groups. Decorative, static: aria-hidden.
 */
export function DoodleRule({ className, variant = 0 }: { className?: string; variant?: number }) {
  const d = RULE_PATHS[((variant % RULE_PATHS.length) + RULE_PATHS.length) % RULE_PATHS.length];
  return (
    <svg
      aria-hidden
      data-testid="doodle-rule"
      viewBox="0 0 100 8"
      preserveAspectRatio="none"
      fill="none"
      className={cn('pointer-events-none block h-2 w-full overflow-visible text-foreground/25', className)}
    >
      <path d={d} stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" vectorEffect="non-scaling-stroke" opacity={0.9} />
      <path d={d} stroke="currentColor" strokeWidth={0.9} strokeLinecap="round" vectorEffect="non-scaling-stroke" opacity={0.45} transform="translate(0 1.1)" />
    </svg>
  );
}
