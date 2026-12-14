import { cn } from '@/lib/utils';
import { wobblyArc } from '@/lib/timeRing';

/** viewBox of the shared ring geometry: wobblyArc's radius 84 plus its jitter and a stroke's room. */
const RING_VB = { x: 132 - 94, y: 132 - 94, size: 188 };

interface DoodleRingProps {
  /** 0..1 */
  ratio: number;
  /** Rendered edge in px. */
  size: number;
  /** Stroke width in rendered px. */
  strokeWidth?: number;
  color: string;
  trackColor: string;
  /** Different seeds give each ring its own hand-drawn line. */
  seed?: number;
  className?: string;
  /** data-testid prefix for the svg and its -track / -fill paths. */
  testId?: string;
}

/**
 * A hand-drawn progress ring: a wobbly loop (same line as the focus timer ring)
 * with a marker stroke that fills it via pathLength, so any wobble fills evenly
 * 0..1. Starts at 12 o'clock. Decorative: aria-hidden; the caller labels the control.
 */
export function DoodleRing({ ratio, size, strokeWidth = 3, color, trackColor, seed = 2, className, testId = 'doodle-ring' }: DoodleRingProps) {
  const d = wobblyArc(-90, 270, seed);
  const clamped = Math.min(1, Math.max(0, ratio));
  const sw = strokeWidth * (RING_VB.size / size);
  return (
    <svg
      aria-hidden
      data-testid={testId}
      data-progress={Math.round(clamped * 100)}
      width={size}
      height={size}
      viewBox={`${RING_VB.x} ${RING_VB.y} ${RING_VB.size} ${RING_VB.size}`}
      className={cn('overflow-visible', className)}
    >
      <path d={d} pathLength={100} fill="none" stroke={trackColor} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" data-testid={`${testId}-track`} />
      <path
        d={d}
        pathLength={100}
        fill="none"
        stroke={color}
        strokeWidth={sw}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={100}
        strokeDashoffset={100 - clamped * 100}
        data-testid={`${testId}-fill`}
        className="transition-[stroke-dashoffset] duration-300 ease-out motion-reduce:transition-none"
        style={{ opacity: clamped > 0 ? 1 : 0 }}
      />
    </svg>
  );
}

const BAR_STEP = 5;

/** Slightly wobbly horizontal line across a 100x4 box, from x=0 to x=`to`. Deterministic per seed. */
export function wobblyBar(to: number, seed: number): string {
  const end = Math.min(100, Math.max(0, to));
  const pts: number[] = [];
  for (let x = 0; x < end; x += BAR_STEP) pts.push(x);
  pts.push(end);
  return pts
    .map((x, i) => {
      const y = 2 + 0.55 * Math.sin(x * 0.19 + seed) + 0.3 * Math.sin(x * 0.51 + seed * 2.3);
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join(' ');
}

interface DoodleBarProps {
  /** 0..100 */
  pct: number;
  /** Line thickness in px: the same as the plain bar's height it replaces. */
  thickness: number;
  /** Any CSS colour for the marker fill. */
  color: string;
  /** Any CSS colour for the faint track. */
  trackColor: string;
  seed?: number;
  className?: string;
}

/**
 * A hand-drawn progress bar: a faint, slightly wobbly track with a marker-pen
 * fill, drawn as non-scaling strokes so thickness stays exactly `thickness` px.
 * Fills its (relative) parent, which keeps the old bar's size and any handlers.
 * Decorative and static: aria-hidden; the number beside it carries the value.
 */
export function DoodleBar({ pct, thickness, color, trackColor, seed = 1, className }: DoodleBarProps) {
  const clamped = Math.min(100, Math.max(0, Number.isFinite(pct) ? pct : 0));
  const inset = thickness / 2;
  return (
    <svg
      aria-hidden
      data-testid="doodle-bar"
      data-progress={Math.round(clamped)}
      viewBox="0 0 100 4"
      preserveAspectRatio="none"
      className={cn('pointer-events-none absolute inset-y-0 h-full overflow-visible', className)}
      style={{ left: inset, width: `calc(100% - ${thickness}px)` }}
    >
      <path data-testid="doodle-bar-track" d={wobblyBar(100, seed)} fill="none" stroke={trackColor} strokeWidth={thickness} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      {clamped > 0 && (
        <path data-testid="doodle-bar-fill" d={wobblyBar(clamped, seed)} fill="none" stroke={color} strokeWidth={thickness} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      )}
    </svg>
  );
}
