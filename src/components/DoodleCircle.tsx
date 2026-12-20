import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { cn } from '@/lib/utils';

// Hand-drawn feel: a few slightly different marker loops so neighbouring uses
// never look stamped. Each starts and ends near the same spot and overshoots a
// little, the way a real circle closes. viewBox is 40x40.
const CIRCLE_PATHS = [
  'M10 8 C17 2 31 3 35 12 C39 21 33 33 22 35 C11 37 3 29 4 19 C5 10 14 4 24 5 C29 6 33 9 35 14',
  'M8 11 C13 4 28 2 34 10 C40 18 36 31 25 35 C14 39 4 31 4 21 C4 12 11 5 21 4 C27 4 32 7 34 11',
  'M12 6 C21 1 34 6 36 16 C38 26 30 36 19 36 C9 36 3 27 5 17 C7 9 15 3 25 5 C30 6 34 10 35 15',
] as const;

const UNDERLINE_PATHS = [
  'M2 5 C10 2 18 7 28 3.5 C36 1.5 44 5 48 3',
  'M2 3 C12 6 20 1.5 30 4.5 C38 6.5 44 3 48 4.5',
] as const;

const CHECK_PATHS = [
  'M4 13 C6 14 8 17 10 19 C13 12 17 7 21 4',
  'M3.5 12 C6 13.5 8.5 16 9.5 19.5 C12 13 16.5 8 20.5 5',
] as const;

const STRIKE_PATHS = [
  'M1 5 C18 2 34 6.5 52 3.5 C70 1.5 86 5.5 99 3',
  'M1 3 C20 6 38 1.5 56 4.5 C74 6.5 88 2.5 99 4.5',
] as const;

const ARROW_PATHS = [
  'M11 2 C14 9 9 17 12 27 M6 21 C8 24 10 26 12 28 C14 25 16 23 19 21',
  'M13 2 C9 10 14 18 12 27 M5.5 22 C8 24 10.5 26 12 28.5 C13.5 25 16 23 18.5 20.5',
] as const;

const X_PATHS = [
  'M3 3.5 C7 7 12 12.5 17 16.5',
  'M16.5 3 C12.5 7.5 8 12 3.5 17',
] as const;

const PRIMARY = 'hsl(var(--primary))';

/** Completing a task: the tick draws first, then the strike draws across the title. */
export const DOODLE_TICK_MS = 300;
export const DOODLE_STRIKE_MS = 400;

/**
 * True from the moment `value` flips on while mounted until it flips off again,
 * never for something that mounts already on. Drives "draw it" only when the
 * user just did it, not for rows that load done.
 */
export function useJustTurnedOn(value: boolean): boolean {
  const prev = useRef(value);
  const justOn = useRef(false);
  if (prev.current !== value) {
    justOn.current = value;
    prev.current = value;
  }
  return justOn.current;
}

function pick<T>(list: readonly T[], variant: number): T {
  return list[((variant % list.length) + list.length) % list.length];
}

interface DoodlePathProps {
  d: string;
  color: string;
  strokeWidth: number;
  animate: boolean;
  opacity?: number;
  linejoin?: boolean;
  /**
   * For shapes stretched with preserveAspectRatio="none" (underline, strike).
   * Chrome measures dashes in screen pixels under non-scaling-stroke, so the
   * pathLength dash trick draws only part of a wide line. These skip the dash
   * and the parent <svg> wipes in with `.doodle-wipe` instead.
   */
  stretch?: boolean;
  /** Extra class on the animated path, e.g. the completion timing. */
  drawClass?: string;
}

/** The shared marker stroke: pathLength 1 so one dash animation fits any shape. */
function DoodlePath({ d, color, strokeWidth, animate, opacity, linejoin, stretch, drawClass }: DoodlePathProps) {
  return (
    <path
      d={d}
      pathLength={stretch ? undefined : 1}
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin={linejoin ? 'round' : undefined}
      vectorEffect="non-scaling-stroke"
      opacity={opacity}
      className={cn(animate && !stretch && 'doodle-draw', animate && !stretch && drawClass)}
      style={stretch ? undefined : { strokeDasharray: 1, strokeDashoffset: 0 }}
    />
  );
}

interface DoodleProps {
  /** Which stroke to draw; wraps around, so a day number works as a seed. */
  variant?: number;
  /** Draw the stroke on when it appears. Off under prefers-reduced-motion regardless. */
  animate?: boolean;
  className?: string;
  strokeWidth?: number;
  /** Any CSS colour. Defaults to the primary token (currentColor for the strike). */
  color?: string;
  /** Task-completion timing: the tick draws in 300ms, the strike follows for 400ms. */
  completion?: boolean;
}

/**
 * An imperfect ink circle, like someone circled a date with a marker. Absolutely
 * positioned: put it inside a `relative` box and it spills slightly past the
 * edges. The colour is the primary token.
 */
export function DoodleCircle({ variant = 0, animate = true, className, strokeWidth = 2.2, color = PRIMARY }: DoodleProps) {
  return (
    <svg
      aria-hidden
      data-testid="doodle-circle"
      viewBox="0 0 40 40"
      fill="none"
      className={cn('pointer-events-none absolute -inset-[3px] h-[calc(100%+6px)] w-[calc(100%+6px)] overflow-visible', className)}
    >
      <DoodlePath d={pick(CIRCLE_PATHS, variant)} color={color} strokeWidth={strokeWidth} animate={animate} linejoin />
    </svg>
  );
}

/** A short wobbly marker line for under a date. Same rules as DoodleCircle. */
export function DoodleUnderline({ variant = 0, animate = true, className, strokeWidth = 2, color = PRIMARY }: DoodleProps) {
  return (
    <svg
      aria-hidden
      data-testid="doodle-underline"
      viewBox="0 0 50 8"
      fill="none"
      preserveAspectRatio="none"
      // inset-x-0 + w-full last: an svg with `w-auto` falls back to its 300px intrinsic width and drifts off its date.
      className={cn('pointer-events-none absolute -bottom-1 h-1.5 overflow-visible', animate && 'doodle-wipe', className, 'inset-x-0 w-full max-w-full')}
    >
      <DoodlePath d={pick(UNDERLINE_PATHS, variant)} color={color} strokeWidth={strokeWidth} animate={animate} opacity={0.8} stretch />
    </svg>
  );
}

/** A small hand-inked X: two wobbly strokes. Inline, sized like an icon; for close buttons. */
export function DoodleX({ animate = false, className, strokeWidth = 2, color = 'currentColor' }: Omit<DoodleProps, 'variant'>) {
  return (
    <svg aria-hidden data-testid="doodle-x" viewBox="0 0 20 20" fill="none" className={cn('pointer-events-none h-5 w-5 overflow-visible', className)}>
      {X_PATHS.map(d => (
        <DoodlePath key={d} d={d} color={color} strokeWidth={strokeWidth} animate={animate} />
      ))}
    </svg>
  );
}

/** A hand-ticked check mark. Inline (not absolute), sized like an icon. */
export function DoodleCheck({ variant = 0, animate = true, className, strokeWidth = 2, color = PRIMARY, completion = false }: DoodleProps) {
  return (
    <svg
      aria-hidden
      data-testid="doodle-check"
      viewBox="0 0 24 24"
      fill="none"
      className={cn('pointer-events-none h-3.5 w-3.5 shrink-0 overflow-visible', className)}
    >
      <DoodlePath d={pick(CHECK_PATHS, variant)} color={color} strokeWidth={strokeWidth} animate={animate} linejoin drawClass={completion ? 'doodle-tick' : undefined} />
    </svg>
  );
}

/** A wobbly line struck through text. Put it in a `relative` box over the text. */
export function DoodleStrike({ variant = 0, animate = true, className, strokeWidth = 2, color = 'currentColor', completion = true }: DoodleProps) {
  return (
    <svg
      aria-hidden
      data-testid="doodle-strike"
      viewBox="0 0 100 8"
      fill="none"
      preserveAspectRatio="none"
      className={cn('pointer-events-none absolute inset-x-0 top-[55%] h-1.5 w-full -translate-y-1/2 overflow-visible', animate && 'doodle-wipe', animate && completion && 'doodle-strike-in', className)}
    >
      <DoodlePath d={pick(STRIKE_PATHS, variant)} color={color} strokeWidth={strokeWidth} animate={animate} stretch />
    </svg>
  );
}

/** A hand-drawn arrow pointing down, for nudging towards what's below. */
export function DoodleArrow({ variant = 0, animate = true, className, strokeWidth = 2, color = PRIMARY }: DoodleProps) {
  return (
    <svg
      aria-hidden
      data-testid="doodle-arrow"
      viewBox="0 0 24 32"
      fill="none"
      className={cn('pointer-events-none h-6 w-5 shrink-0 overflow-visible', className)}
    >
      <DoodlePath d={pick(ARROW_PATHS, variant)} color={color} strokeWidth={strokeWidth} animate={animate} linejoin />
    </svg>
  );
}

const NODE_PATHS = [
  'M6 1.4 C9 1 11.2 3.2 10.8 6.2 C10.4 9.2 7.6 11 4.9 10.4 C2.2 9.8 1 7.2 1.5 4.7 C2 2.4 4 1.6 6.6 1.6',
  'M5.4 1.2 C8.4 0.8 11 3.4 10.6 6.4 C10.2 9.4 7.4 11.2 4.6 10.6 C1.9 10 0.9 7 1.6 4.4 C2.2 2.4 4.2 1.4 6.2 1.8',
] as const;

interface DoodleNodeProps extends Omit<DoodleProps, 'color'> {
  /** Fill and outline colour. Defaults to the muted-foreground token. */
  color?: string;
  /** An unfilled, dashed ring, for something planned rather than done. */
  hollow?: boolean;
  /** Position in a run of nodes; with `animate`, later nodes draw a beat later (60ms apiece, capped at 6). */
  staggerIndex?: number;
}

/** Draw delay for the nth node in a run: 60ms per step, no further delay after the 6th. */
export function nodeStaggerDelayMs(index: number): number {
  return Math.min(Math.max(Math.floor(index), 0), 6) * 60;
}

/**
 * A small hand-inked dot that marks one entry on a DoodleWavyLine. Inline, 10px;
 * the fill is solid so the line behind it never shows through.
 */
export function DoodleNode({ variant = 0, animate = false, className, strokeWidth = 1.6, color = 'hsl(var(--muted-foreground))', hollow = false, staggerIndex }: DoodleNodeProps) {
  return (
    <svg
      aria-hidden
      data-testid="doodle-node"
      viewBox="0 0 12 12"
      className={cn('pointer-events-none h-[11px] w-[11px] shrink-0 overflow-visible', className)}
    >
      <path
        d={pick(NODE_PATHS, variant)}
        fill={hollow ? 'hsl(var(--background))' : color}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={hollow ? '2 2' : undefined}
        vectorEffect="non-scaling-stroke"
        pathLength={hollow ? undefined : 1}
        className={cn(animate && !hollow && 'doodle-draw')}
        style={hollow ? undefined : { strokeDasharray: 1, strokeDashoffset: 0, ...(animate && staggerIndex !== undefined ? { animationDelay: `${nodeStaggerDelayMs(staggerIndex)}ms` } : null) }}
      />
    </svg>
  );
}

/** One S-curve of the vertical line; waves are stacked from this. */
function wavyPath(waves: number, variant: number): string {
  const lean = variant % 2 === 0 ? 1 : -1;
  let d = 'M4 0';
  for (let i = 0; i < waves; i++) {
    const y = i * 20;
    const a = (i % 2 === 0 ? 1 : -1) * lean * (2.4 + ((i * 7 + variant) % 3) * 0.5);
    d += ` C${4 + a} ${y + 5} ${4 - a} ${y + 15} 4 ${y + 20}`;
  }
  return d;
}

interface DoodleWavyLineProps {
  /** Wiggles to draw until the box has been measured (and where it can't be, as in tests). */
  waves?: number;
  /** Once measured, one wiggle per this many px of height, so a tall list isn't a lazy slope. */
  waveLength?: number;
  variant?: number;
  animate?: boolean;
  className?: string;
  strokeWidth?: number;
  color?: string;
}

/**
 * A hand-drawn wavy vertical line that stretches to its box. Absolutely
 * positioned: put it in a `relative` box and give it left/top/bottom. It wipes
 * in top to bottom (`.doodle-wipe-y`), and just appears under reduced motion.
 */
export function DoodleWavyLine({ waves = 6, waveLength = 44, variant = 0, animate = true, className, strokeWidth = 1.5, color = 'hsl(var(--muted-foreground) / 0.45)' }: DoodleWavyLineProps) {
  const boxRef = useRef<HTMLSpanElement>(null);
  const [measured, setMeasured] = useState<number | null>(null);
  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      const h = el.clientHeight;
      if (h > 0) setMeasured(Math.round(h / waveLength));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [waveLength]);
  const n = Math.min(120, Math.max(1, Math.round(measured ?? waves)));
  // An <svg> won't stretch between top and bottom insets, so a box does that and the svg fills it.
  return (
    <span ref={boxRef} aria-hidden className={cn('pointer-events-none absolute w-3 -translate-x-1/2', className)}>
      <svg
        data-testid="doodle-wavy-line"
        viewBox={`0 0 8 ${n * 20}`}
        fill="none"
        preserveAspectRatio="none"
        className={cn('block h-full w-full overflow-visible', animate && 'doodle-wipe-y')}
      >
        <DoodlePath d={wavyPath(n, variant)} color={color} strokeWidth={strokeWidth} animate={animate} stretch />
      </svg>
    </span>
  );
}

interface DoodleCheckboxProps {
  checked: boolean;
  /** Box edge in px. */
  size?: number;
  variant?: number;
  className?: string;
  /** A hand-inked ring (the DoodleCircle stroke) instead of the rounded square. */
  round?: boolean;
}

/**
 * A small square box; when checked, a hand-drawn tick that spills out of its
 * top-right corner, like ticking a box on paper. The tick draws itself only
 * when `checked` flips on while mounted, never for rows that load already done.
 * Decorative: the surrounding button carries the label and state.
 */
export function DoodleCheckbox({ checked, size = 18, variant = 0, className, round }: DoodleCheckboxProps) {
  const justChecked = useJustTurnedOn(checked);
  return (
    <span
      aria-hidden
      data-testid="doodle-checkbox"
      data-checked={checked ? 'true' : 'false'}
      data-round={round ? 'true' : undefined}
      className={cn(
        'relative inline-flex shrink-0 transition-colors',
        !round && 'rounded-[28%] border-[1.5px]',
        !round && (checked ? 'border-muted-foreground/30' : 'border-muted-foreground/45'),
        checked && justChecked && 'doodle-pop',
        className,
      )}
      style={{ width: size, height: size }}
    >
      {round && (
        <DoodleCircle
          variant={variant}
          animate={false}
          strokeWidth={1.6}
          color={checked ? 'hsl(var(--muted-foreground) / 0.35)' : 'hsl(var(--muted-foreground) / 0.6)'}
          className="-inset-[1px] h-[calc(100%+2px)] w-[calc(100%+2px)]"
        />
      )}
      {checked && (
        <DoodleCheck
          variant={variant}
          animate={justChecked}
          completion
          strokeWidth={2.2}
          className="absolute -right-[30%] -top-[38%] h-[130%] w-[130%]"
        />
      )}
    </span>
  );
}

interface DoodleTickProps {
  /** Whether the tick is shown. It draws on only when this flips on while mounted. */
  done: boolean;
  variant?: number;
  className?: string;
  color?: string;
  strokeWidth?: number;
}

/** A bare hand-drawn tick for a "done" marker; draws on (300ms) when `done` flips on. */
export function DoodleTick({ done, variant = 0, className, color, strokeWidth = 2.4 }: DoodleTickProps) {
  const justDone = useJustTurnedOn(done);
  if (!done) return null;
  return <DoodleCheck variant={variant} animate={justDone} completion strokeWidth={strokeWidth} color={color} className={className} />;
}

interface DoodleStrikeTextProps {
  /** Struck through when true. The strike draws on only when this flips on while mounted. */
  done: boolean;
  variant?: number;
  children: React.ReactNode;
  className?: string;
}

/**
 * A title with a hand-drawn strike across it once `done`. One line (truncated),
 * so the strike runs through the words and not through a taller box. Replaces
 * the browser text-decoration strike everywhere a task is completed.
 */
export function DoodleStrikeText({ done, variant = 0, children, className }: DoodleStrikeTextProps) {
  const justDone = useJustTurnedOn(done);
  if (!done) return <>{children}</>;
  return (
    <span
      data-testid="doodle-strike-text"
      className={cn('relative inline-block max-w-full truncate align-top opacity-[0.72]', justDone && 'doodle-settle', className)}
    >
      {children}
      <DoodleStrike variant={variant} animate={justDone} />
    </span>
  );
}

// Closed, slightly lopsided marker blobs for calendar days. viewBox 40x40.
export const BLOB_PATHS = [
  'M20 4 C29 3 37 10 36 20 C35 30 28 37 19 36 C10 35 4 28 4 19 C4 10 11 5 20 4 Z',
  'M22 3 C31 5 37 13 35 22 C33 31 26 38 17 36 C8 34 3 26 5 17 C7 8 14 2 22 3 Z',
  'M18 4 C27 2 36 9 37 19 C38 29 30 36 21 37 C11 38 3 30 4 21 C5 11 10 5 18 4 Z',
  'M21 5 C30 4 36 12 36 21 C36 30 28 36 19 35 C10 34 5 27 4 18 C4 10 12 6 21 5 Z',
] as const;

/** Fill opacity per intensity step 1..4 (how much was logged that day). */
export const BLOB_OPACITY = [0.3, 0.45, 0.6, 0.78] as const;

/** Map a day's record count to a 0..4 intensity step (0 = nothing logged). */
export function blobLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count === 2) return 2;
  if (count <= 4) return 3;
  return 4;
}

interface DoodleBlobProps {
  /** Seed for the shape; a day of the month works. */
  variant?: number;
  /** 0 draws a faint dashed empty ring; 1..4 fills the blob, darker with each step. */
  level?: 0 | 1 | 2 | 3 | 4;
  /** Any CSS colour. Defaults to the primary token. */
  color?: string;
  className?: string;
  /** Stretch the blob to fill a non-square box (a patch behind a day tile) instead of centring a square. */
  stretch?: boolean;
}

/**
 * A soft hand-drawn marker blob, like a day coloured in with a felt pen. Fills
 * its box (use a sized, `relative` wrapper); put the number beside or over it.
 * Decorative: aria-hidden, no animation.
 */
export function DoodleBlob({ variant = 0, level = 1, color = PRIMARY, className, stretch = false }: DoodleBlobProps) {
  const d = pick(BLOB_PATHS, variant);
  return (
    <svg
      aria-hidden
      data-testid="doodle-blob"
      data-level={level}
      viewBox="0 0 40 40"
      preserveAspectRatio={stretch ? 'none' : undefined}
      className={cn('pointer-events-none absolute inset-0 h-full w-full overflow-visible', className)}
    >
      {level === 0 ? (
        <path
          d={d}
          fill="none"
          stroke="hsl(var(--muted-foreground))"
          strokeOpacity={0.35}
          strokeWidth={1.2}
          strokeDasharray="2.5 3"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      ) : (
        <path
          d={d}
          fill={color}
          fillOpacity={BLOB_OPACITY[level - 1]}
          stroke={color}
          strokeOpacity={0.55}
          strokeWidth={1.2}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  );
}

/** Gap between hatch lines (viewBox units) and ink opacity for levels 1..4: denser and darker as more is logged. */
export const HATCH_SPACING = [5, 4.2, 3.5, 2.9] as const;
export const HATCH_OPACITY = [0.55, 0.7, 0.85, 1] as const;

/**
 * A day shaded in with pencil hatching: thin parallel diagonal strokes (an SVG
 * pattern) inside a wobbly circle with a thin outline, all in `color`. Level 0
 * is the faint dashed empty ring. Same box rules as DoodleBlob; decorative.
 */
export function DoodleHatch({ variant = 0, level = 1, color = PRIMARY, className }: DoodleBlobProps) {
  const d = pick(BLOB_PATHS, variant);
  const patternId = `hatch-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <svg
      aria-hidden
      data-testid="doodle-hatch"
      data-level={level}
      viewBox="0 0 40 40"
      className={cn('pointer-events-none absolute inset-0 h-full w-full overflow-visible', className)}
    >
      {level === 0 ? (
        <path
          d={d}
          fill="none"
          stroke="hsl(var(--muted-foreground))"
          strokeOpacity={0.35}
          strokeWidth={1.2}
          strokeDasharray="2.5 3"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      ) : (
        <>
          <defs>
            <pattern id={patternId} data-testid="hatch-pattern" patternUnits="userSpaceOnUse" width={HATCH_SPACING[level - 1]} height={HATCH_SPACING[level - 1]} patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2={HATCH_SPACING[level - 1]} stroke={color} strokeWidth={1.25} strokeOpacity={HATCH_OPACITY[level - 1]} />
            </pattern>
          </defs>
          <path d={d} fill={`url(#${patternId})`} stroke={color} strokeOpacity={0.7} strokeWidth={1.1} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </>
      )}
    </svg>
  );
}

const NOW_LINE_PATHS = [
  'M0 3 C20 1 38 5 62 3 C86 1 110 5 136 3 C160 1 182 4.5 200 3',
  'M0 3.5 C22 5.5 44 1 70 3.2 C94 5 116 1.5 140 3.4 C164 5 184 2 200 3',
] as const;

/**
 * The "now" marker on a timeline: a small filled doodle dot and a wobbly marker
 * line running right. Absolutely positioned by the caller (give it left/right/top);
 * the line stretches to its box. Colour defaults to the destructive token.
 */
export function DoodleNowLine({ variant = 0, className, style, color = 'hsl(var(--destructive))' }: { variant?: number; className?: string; style?: CSSProperties; color?: string }) {
  return (
    <div data-testid="doodle-now-line" aria-hidden className={cn('pointer-events-none flex items-center', className)} style={style}>
      <DoodleNode color={color} variant={variant} className="-ml-1.5 h-3 w-3" />
      <svg viewBox="0 0 200 6" preserveAspectRatio="none" fill="none" className="-ml-px h-1.5 min-w-0 flex-1 overflow-visible">
        <DoodlePath d={pick(NOW_LINE_PATHS, variant)} color={color} strokeWidth={2} animate={false} stretch />
      </svg>
    </div>
  );
}

export const DOODLE_WOBBLE_FILTER_ID = 'doodle-block-wobble';

/**
 * Shared SVG filter for hand-drawn outlines: nudges whatever it is applied to by
 * a pixel or two, so edges look pencilled while the fill stays solid. Render once
 * per surface; `DoodleBlockOutline` references it by id.
 */
export function DoodleWobbleDefs() {
  return (
    <svg width="0" height="0" aria-hidden className="absolute pointer-events-none" data-testid="doodle-wobble-defs">
      <defs>
        <filter id={DOODLE_WOBBLE_FILTER_ID} x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="1" seed="7" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.4" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
    </svg>
  );
}

/**
 * A thin, slightly wobbly outline laid over a block (absolutely positioned to its
 * parent, pointer-transparent). Purely decorative: the block keeps its own solid
 * fill. Pass the stroke colour so it follows the block's task colour.
 */
export function DoodleBlockOutline({
  color,
  radius = 8,
  className,
  dash,
  width = 1.5,
}: {
  color: string;
  radius?: number;
  className?: string;
  /** SVG dash pattern (e.g. "7 5"). Omit for a solid outline. */
  dash?: string;
  /** Stroke width in px. */
  width?: number;
}) {
  if (dash) {
    // Dashed/dotted outlines are an SVG rect (CSS dashes are too dense at this
    // width). The stroke is centred on the edge, so draw at 2x and let the SVG
    // clip the outer half: the inner half keeps the rounded corners.
    return (
      <svg
        data-testid="doodle-block-outline"
        aria-hidden
        className={cn('pointer-events-none absolute inset-0 h-full w-full', className)}
        style={{ filter: `url(#${DOODLE_WOBBLE_FILTER_ID})` }}
      >
        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          rx={radius}
          ry={radius}
          fill="none"
          stroke={color}
          strokeWidth={width * 2}
          strokeDasharray={dash}
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <div
      data-testid="doodle-block-outline"
      aria-hidden
      className={cn('pointer-events-none absolute inset-0', className)}
      style={{
        border: `${width}px solid ${color}`,
        borderRadius: `${radius}px`,
        filter: `url(#${DOODLE_WOBBLE_FILTER_ID})`,
        boxSizing: 'border-box',
      }}
    />
  );
}

/**
 * Completed timeline blocks: thin 45-degree pencil hatching, the same mark the
 * Month calendar and the Recap chart use for "done". Plain CSS (no SVG pattern,
 * filter or animation), sits behind the title and never crosses text out.
 * Pass the block's own edge colour at a low alpha.
 */
export const doodleHatchBackground = (color: string) =>
  `repeating-linear-gradient(135deg, ${color} 0, ${color} 1px, transparent 1px, transparent 6px)`;

export function DoodleHatchOverlay({ color, radius = 8, className }: { color: string; radius?: number | string; className?: string }) {
  return (
    <div
      data-testid="timeline-done-hatch"
      aria-hidden
      className={cn('pointer-events-none absolute inset-0 z-0', className)}
      style={{
        backgroundImage: doodleHatchBackground(color),
        borderRadius: typeof radius === 'number' ? `${radius}px` : radius,
      }}
    />
  );
}

/**
 * Logged timeline blocks (moments, focus sessions, calendar events, a started
 * timer): a soft coloured-pencil grain instead of a flat fill, so every block
 * reads hand-drawn (owner, 2026-12-18). Fine near-vertical strokes at two
 * uneven spacings and angles, so it never looks like the 135° "done" hatch.
 * Plain CSS, no filter or animation; pass the block's own colour at a low alpha.
 */
export const doodleCrayonBackground = (color: string) =>
  `repeating-linear-gradient(78deg, ${color} 0, ${color} 0.8px, transparent 0.8px, transparent 3.2px), ` +
  `repeating-linear-gradient(98deg, ${color} 0, ${color} 0.6px, transparent 0.6px, transparent 5.4px)`;

/**
 * Owner, 2026-12-19: likes the diagonal "done" hatch, not the crayon grain on the
 * other blocks. Style trial, picked with `?grain=`:
 *   wash   — wide, soft hatch the other way (45°), so logged ≠ done at a glance (default)
 *   hatch  — the same fine 135° hatch as done, lighter
 *   plain  — flat fill, no texture
 *   crayon — the previous coloured-pencil grain
 */
export type LoggedGrainStyle = 'wash' | 'hatch' | 'plain' | 'crayon';
export function loggedGrainStyle(): LoggedGrainStyle {
  if (typeof window === 'undefined') return 'wash';
  const v = new URLSearchParams(window.location.search).get('grain');
  return v === 'hatch' || v === 'plain' || v === 'crayon' ? v : 'wash';
}
export const doodleWashBackground = (color: string) =>
  `repeating-linear-gradient(45deg, ${color} 0, ${color} 1px, transparent 1px, transparent 9px)`;

export function loggedGrainBackground(color: string, style: LoggedGrainStyle = loggedGrainStyle()): string | undefined {
  if (style === 'plain') return undefined;
  if (style === 'crayon') return doodleCrayonBackground(color);
  if (style === 'hatch') return doodleHatchBackground(color);
  return doodleWashBackground(color);
}

export function DoodleCrayonOverlay({ color, radius = 8, className }: { color: string; radius?: number | string; className?: string }) {
  return (
    <div
      data-testid="timeline-logged-grain"
      aria-hidden
      className={cn('pointer-events-none absolute inset-0 z-0', className)}
      style={{
        backgroundImage: loggedGrainBackground(color),
        borderRadius: typeof radius === 'number' ? `${radius}px` : radius,
      }}
    />
  );
}
