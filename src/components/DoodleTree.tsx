import { cn } from '@/lib/utils';
import { DOODLE_WOBBLE_FILTER_ID } from '@/components/DoodleCircle';

/**
 * The focus timer's growing plant, drawn like a doodle in a margin: loose
 * marker strokes that thicken from a seedling to a full tree as the session
 * fills. Stage 0..3 matches the timer's seed / sprout / tree / big tree stages.
 * Decorative (aria-hidden) and static: growth is a swap of stage, never a loop.
 * Needs <DoodleWobbleDefs /> somewhere on the page for the hand-shaken edge;
 * without it the strokes simply render clean.
 */

const GROUND = 'M6 41 C12 39.5 17 42 24 40.5 C31 39 37 42 42 40.5';

const STAGES: readonly { strokes: readonly string[]; wash?: string }[] = [
  {
    strokes: [
      'M24 40 C23.5 35 24.5 32 24 28',
      'M24 31 C19 31 15.5 27.5 16 23.5 C21 23.5 24 26.5 24 31',
      'M24 29 C28.5 28 32 24.5 32 20.5 C27 20.5 24 24 24 29',
    ],
  },
  {
    strokes: [
      'M24 40 C23 33 25 26 24 18',
      'M24 33 C18.5 33.5 14.5 30 14.5 25.5 C20 25.5 24 28.5 24 33',
      'M24 28 C29.5 28 33.5 24.5 33.5 20 C28 20 24 23 24 28',
      'M24 21 C20 20 17.5 17 18 13 C22 13.5 24 16.5 24 21',
      'M24 19 C27.5 18 30 15 30 11.5 C26 12 24 14.5 24 19',
    ],
  },
  {
    strokes: [
      'M23 41 C23.5 36 22.5 32 23.5 27',
      'M25 41 C24.5 36 25.5 32 24.5 28',
      'M24 5 C33 4 40 11 38.5 19 C37 27 30 29 24 27.5 C17 29.5 9.5 26 9.5 18 C9.5 10 16 5.5 24 5',
      'M17 16 C19 13.5 22 13 24 14',
    ],
    wash: 'M24 5 C33 4 40 11 38.5 19 C37 27 30 29 24 27.5 C17 29.5 9.5 26 9.5 18 C9.5 10 16 5.5 24 5 Z',
  },
  {
    strokes: [
      'M23 41 C23.5 38 23 36 24 34',
      'M24 3.5 C27 9 29.5 11 33 15.5 C30.5 15.5 29.5 15.5 28 16 C32 20 35 23 39 27 C35.5 26.5 32 26.5 29 27 C32 31 34 33 37 36 C32 35.5 28 35.5 24 36 C20 35.5 16 35.5 11 36 C14 33 16 31 19 27 C16 26.5 12.5 26.5 9 27 C13 23 16 20 20 16 C18.5 15.5 17.5 15.5 15 15.5 C18.5 11 21 9 24 3.5',
    ],
    wash: 'M24 3.5 C27 9 29.5 11 33 15.5 C30.5 15.5 29.5 15.5 28 16 C32 20 35 23 39 27 C35.5 26.5 32 26.5 29 27 C32 31 34 33 37 36 C32 35.5 28 35.5 24 36 C20 35.5 16 35.5 11 36 C14 33 16 31 19 27 C16 26.5 12.5 26.5 9 27 C13 23 16 20 20 16 C18.5 15.5 17.5 15.5 15 15.5 C18.5 11 21 9 24 3.5 Z',
  },
];

/** A small second sprout beside a full tree: a session that ran well past its target. */
const BONUS_SPROUT = [
  'M40 40.5 C40 38.5 40.3 36.5 40 34.5',
  'M40 37.5 C37.5 37.5 36 36 36.2 34 C38.5 34 40 35.5 40 37.5',
  'M40 36 C42.3 35.7 43.6 34 43.5 32.2 C41.4 32.4 40 34 40 36',
] as const;

/** Exposed so tests and callers agree on how many growth stages exist. */
export const DOODLE_TREE_STAGES = STAGES.length;

interface DoodleTreeProps {
  /** 0 seed, 1 sprout, 2 tree, 3 big tree. Out-of-range values are clamped. */
  stage: number;
  /** Any CSS colour; the strokes and the soft wash follow it. */
  color: string;
  /** Rendered edge length in px. */
  size?: number;
  /** Faded and still, for a paused session. */
  muted?: boolean;
  /** Shake the edge with the shared wobble filter. Off for tiny glyphs, where the strokes are hand-bent enough. */
  wobble?: boolean;
  /** Past the target by half as long again: a small extra sprout (overtime is never punished). */
  bonus?: boolean;
  className?: string;
}

export function DoodleTree({ stage, color, size = 48, muted = false, wobble = true, bonus = false, className }: DoodleTreeProps) {
  const s = Math.min(STAGES.length - 1, Math.max(0, Math.floor(stage)));
  const { strokes, wash } = STAGES[s];
  return (
    <svg
      aria-hidden
      data-testid="doodle-tree"
      data-stage={s}
      data-bonus={bonus ? 'true' : undefined}
      viewBox="0 0 48 48"
      width={size}
      height={size}
      className={cn('shrink-0 overflow-visible', muted && 'opacity-45', className)}
      style={wobble ? { filter: `url(#${DOODLE_WOBBLE_FILTER_ID})` } : undefined}
      fill="none"
      stroke={color}
      strokeWidth={2.1}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {wash && <path d={wash} fill={color} fillOpacity={0.22} stroke="none" />}
      <path d={GROUND} strokeOpacity={0.55} strokeWidth={1.6} />
      {strokes.map((d) => (
        <path key={d} d={d} />
      ))}
      {bonus && BONUS_SPROUT.map((d) => <path key={d} d={d} strokeWidth={1.7} />)}
    </svg>
  );
}
