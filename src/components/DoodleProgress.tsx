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
