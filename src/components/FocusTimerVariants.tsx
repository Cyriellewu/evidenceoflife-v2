import type { CSSProperties, ReactNode } from 'react';
import { ChevronDown, Pause, Play, Square } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DOODLE_WOBBLE_FILTER_ID, DoodleCircle, DoodleWobbleDefs } from '@/components/DoodleCircle';
import { DoodleTree } from '@/components/DoodleTree';
import { DoodleLoopUnderline } from '@/components/doodles';
import { wobblyArc } from '@/lib/timeRing';
import type { TimerDesign } from '@/lib/timerLayout';

// Prototype: three calm directions for the phone focus timer, shown only with
// `?timerDesign=a|b|c` so the owner can pick one. Each keeps one big hand-drawn
// ring that holds the time, the progress and the plant; Pause and Finish are
// the only controls; the work type sits in a corner. No "tap to minimise" text
// and no "focusing" label; the blurred backdrop circle is gone (an opaque page).

const VB = '40 40 184 184';
const TRACK = wobblyArc(-90, 270, 5);
const TRACK_2 = wobblyArc(-80, 280, 11);

interface InkRingProps {
  size: number;
  progressPct: number;
  color: string;
  trackColor: string;
  trackWidth: number;
  fillWidth: number;
  /** A second, offset pencil pass for the track, like a circle drawn twice. */
  sketch?: boolean;
  fillOpacity?: number;
  /** Shake the marker edge; off for thin lines, which the filter breaks into dashes. */
  wobble?: boolean;
  children?: ReactNode;
  testId?: string;
}

/** A hand-drawn ring (same wobbly line as the timer) whose marker stroke fills with progress. */
export function InkRing({ size, progressPct, color, trackColor, trackWidth, fillWidth, sketch, fillOpacity = 1, wobble = true, children, testId = 'focus-ring' }: InkRingProps) {
  const scale = 184 / size;
  return (
    <div data-testid={testId} className="relative flex flex-shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg viewBox={VB} className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden>
        <path d={TRACK} fill="none" stroke={trackColor} strokeWidth={trackWidth * scale} strokeLinecap="round" strokeLinejoin="round" />
        {sketch && (
          <path d={TRACK_2} fill="none" stroke={trackColor} strokeWidth={trackWidth * scale * 0.7} strokeLinecap="round" strokeLinejoin="round" opacity={0.6} transform="rotate(4 132 132)" />
        )}
        <path
          data-testid="focus-ring-progress"
          data-progress={Math.round(progressPct)}
          d={TRACK}
          pathLength={100}
          fill="none"
          stroke={color}
          strokeWidth={fillWidth * scale}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={100}
          strokeDashoffset={100 - Math.round(progressPct * 10) / 10}
          opacity={progressPct > 0 ? fillOpacity : 0}
          style={wobble ? { filter: `url(#${DOODLE_WOBBLE_FILTER_ID})` } : undefined}
          className="transition-[stroke-dashoffset] duration-1000 ease-out motion-reduce:transition-none"
        />
      </svg>
      <div className="relative z-10 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}

const DOT_GRID: CSSProperties = {
  backgroundImage: 'radial-gradient(hsl(var(--dot-grid)) 1px, transparent 1.3px)',
  backgroundSize: '18px 18px',
};

export interface FocusVariantProps {
  design: TimerDesign;
  title: string;
  tag: string;
  color: string;
  clock: string;
  progressPct: number;
  stage: number;
  isPaused: boolean;
  /** "On a break · 3m …" or "Left running?"; null when there is nothing to say. */
  quietLine: string | null;
  zh: boolean;
  onPauseResume: () => void;
  onFinish: () => void;
  onMinimize: () => void;
}

/** The running step of the full phone timer, in one of the three prototype designs. */
export function FocusRunningVariant(p: FocusVariantProps) {
  const ink = p.isPaused ? 'hsl(var(--muted-foreground))' : p.color;
  const pauseLabel = p.isPaused ? (p.zh ? '继续' : 'Resume') : (p.zh ? '暂停' : 'Pause');
  const finishLabel = p.zh ? '结束' : 'Finish';

  const corner = (
    <div className="flex items-center justify-between px-4 pt-[max(0.5rem,env(safe-area-inset-top))]">
      <span data-testid="focus-tag" className="font-handwriting text-footnote capitalize" style={{ color: ink }}>{p.tag}</span>
      <button
        type="button"
        onClick={p.onMinimize}
        aria-label={p.zh ? '收起' : 'Minimize'}
        className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronDown size={20} />
      </button>
    </div>
  );

  const quiet = p.quietLine && (
    <p className="mt-2 px-6 text-center font-handwriting text-footnote text-muted-foreground">{p.quietLine}</p>
  );

  const shell = (children: ReactNode, style?: CSSProperties) => (
    <div
      role="dialog"
      aria-label={p.title}
      data-testid="focus-panel"
      data-layout={`design-${p.design}`}
      data-step="running"
      className="fixed inset-0 z-[80] flex flex-col bg-background animate-fade-in motion-reduce:animate-none"
      style={style}
    >
      <DoodleWobbleDefs />
      {corner}
      {children}
    </div>
  );

  const bottomPad = 'pb-[max(1.5rem,calc(1rem+env(safe-area-inset-bottom)))]';

  if (p.design === 'a') {
    // Ring-centred, very quiet: one big marker ring, plant + time inside, title under it.
    return shell(
      <>
        <div className="flex flex-1 flex-col items-center justify-center px-4">
          <InkRing size={300} progressPct={p.progressPct} color={ink} trackColor="hsl(var(--focus-track))" trackWidth={9} fillWidth={9}>
            <DoodleTree stage={p.stage} color={ink} size={84} muted={p.isPaused} className="[stroke-width:1.6px]" />
            <span data-testid="focus-clock" className={cn('mt-2 font-serif text-display font-normal tabular-nums', p.isPaused ? 'text-muted-foreground' : 'text-foreground')}>
              {p.clock}
            </span>
          </InkRing>
          <h2 className="mt-6 max-w-[300px] text-center font-serif text-body leading-snug text-foreground/80 break-words">{p.title}</h2>
          {quiet}
        </div>
        <div className={cn('mx-auto flex w-full max-w-[320px] items-center gap-3 px-4', bottomPad)}>
          <button type="button" onClick={p.onPauseResume} className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-full text-subhead font-medium text-foreground/75 transition-colors hover:bg-foreground/5 hover:text-foreground">
            {p.isPaused ? <Play size={16} /> : <Pause size={16} />}
            {pauseLabel}
          </button>
          <button type="button" data-testid="focus-finish" onClick={p.onFinish} className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-full bg-primary text-subhead font-semibold text-primary-foreground transition-[filter] hover:brightness-105">
            <Square size={13} className="fill-current" />
            {finishLabel}
          </button>
        </div>
      </>,
    );
  }

  if (p.design === 'b') {
    // A journal page: dot grid, a pencil circle drawn twice, the time written by hand
    // with the plant growing beside it, and the task written underneath like an entry.
    return shell(
      <>
        <div className="flex flex-1 flex-col items-center justify-center px-4">
          <InkRing size={310} progressPct={p.progressPct} color={ink} trackColor="hsl(var(--foreground) / 0.28)" trackWidth={2} fillWidth={8} fillOpacity={0.7} sketch>
            <div className="flex items-end gap-1">
              <DoodleTree stage={p.stage} color={ink} size={64} muted={p.isPaused} className="-mb-1" />
              <span className="flex flex-col items-center">
                <span data-testid="focus-clock" className={cn('font-handwriting text-display font-normal tabular-nums', p.isPaused ? 'text-muted-foreground' : 'text-foreground')}>
                  {p.clock}
                </span>
                <DoodleLoopUnderline size={10} className="text-muted-foreground" />
              </span>
            </div>
          </InkRing>
          <p className="mt-6 max-w-[300px] text-center font-handwriting text-title3 font-normal leading-snug text-foreground/85 break-words">{p.title}</p>
          {quiet}
        </div>
        <div className={cn('flex items-center justify-center gap-10 px-4', bottomPad)}>
          <button type="button" onClick={p.onPauseResume} className="relative flex h-12 min-w-[88px] items-center justify-center font-handwriting text-title3 font-normal text-muted-foreground transition-colors hover:text-foreground">
            {pauseLabel}
          </button>
          <button type="button" data-testid="focus-finish" onClick={p.onFinish} className="relative flex h-12 min-w-[88px] items-center justify-center font-handwriting text-title3 font-normal text-foreground">
            <span className="flex flex-col items-center">
              {finishLabel}
              <DoodleLoopUnderline size={10} className="-mt-1 text-primary" />
            </span>
          </button>
        </div>
      </>,
      DOT_GRID,
    );
  }

  // c: the plant is the picture; a thin ink circle around it fills as time passes.
  return shell(
    <>
      <div className="flex flex-1 flex-col items-center justify-center px-4">
        <InkRing size={336} progressPct={p.progressPct} color={ink} trackColor="hsl(var(--foreground) / 0.22)" trackWidth={1.6} fillWidth={3.2} wobble={false}>
          <DoodleTree stage={p.stage} color={ink} size={176} muted={p.isPaused} wobble={false} className="-mt-4 [stroke-width:1.1px]" />
          <span data-testid="focus-clock" className={cn('mt-1 font-serif text-title2 font-normal tabular-nums', p.isPaused ? 'text-muted-foreground' : 'text-foreground/85')}>
            {p.clock}
          </span>
        </InkRing>
        <h2 className="mt-5 max-w-[300px] text-center font-serif text-footnote leading-snug text-muted-foreground break-words">{p.title}</h2>
        {quiet}
      </div>
      <div className={cn('flex items-center justify-center gap-8 px-4', bottomPad)}>
        <button type="button" onClick={p.onPauseResume} aria-label={pauseLabel} className="relative flex h-14 w-14 items-center justify-center text-foreground/75 transition-colors hover:text-foreground">
          {p.isPaused ? <Play size={20} /> : <Pause size={20} />}
          <DoodleCircle animate={false} color="hsl(var(--foreground) / 0.35)" strokeWidth={1.6} />
        </button>
        <button type="button" data-testid="focus-finish" onClick={p.onFinish} aria-label={finishLabel} className="relative flex h-14 w-14 items-center justify-center text-foreground">
          <Square size={16} className="fill-current" />
          <DoodleCircle animate={false} strokeWidth={2} />
        </button>
      </div>
    </>,
  );
}

export interface TimerBubbleProps {
  design: TimerDesign;
  color: string;
  stage: number;
  progressPct: number;
  isPaused: boolean;
  /** "12m" / "break 3m". */
  label: string;
}

/** The phone's minimised timer on other pages: a small round bubble in the chosen design. */
export function TimerBubble({ design, color, stage, progressPct, isPaused, label }: TimerBubbleProps) {
  const ink = isPaused ? 'hsl(var(--muted-foreground))' : color;
  if (design === 'b') {
    return (
      <span className="relative flex h-16 w-16 items-center justify-center rounded-full bg-background shadow-[0_6px_18px_hsl(var(--foreground)/0.12)]" style={DOT_GRID}>
        <InkRing size={64} progressPct={progressPct} color={ink} trackColor="hsl(var(--foreground) / 0.28)" trackWidth={1.2} fillWidth={4} fillOpacity={0.7} testId="timer-bubble-ring">
          <span className="flex items-end">
            <DoodleTree stage={stage} color={ink} size={18} muted={isPaused} wobble={false} />
            <span className="font-handwriting text-caption tabular-nums text-foreground">{label}</span>
          </span>
        </InkRing>
      </span>
    );
  }
  if (design === 'c') {
    return (
      <span className="flex flex-col items-center gap-0.5">
        <span className="relative flex h-14 w-14 items-center justify-center rounded-full bg-background shadow-[0_6px_18px_hsl(var(--foreground)/0.12)]">
          <InkRing size={56} progressPct={progressPct} color={ink} trackColor="hsl(var(--foreground) / 0.22)" trackWidth={1} fillWidth={2.4} wobble={false} testId="timer-bubble-ring">
            <DoodleTree stage={stage} color={ink} size={34} muted={isPaused} wobble={false} />
          </InkRing>
        </span>
        <span className="rounded-full bg-background/90 px-1.5 font-serif text-caption2 tabular-nums text-muted-foreground">{label}</span>
      </span>
    );
  }
  return (
    <span className="relative flex h-16 w-16 items-center justify-center rounded-full bg-[hsl(var(--surface-contrast))] shadow-[0_6px_18px_hsl(var(--foreground)/0.14)]">
      <InkRing size={64} progressPct={progressPct} color={ink} trackColor="hsl(var(--focus-track))" trackWidth={3.5} fillWidth={3.5} testId="timer-bubble-ring">
        <DoodleTree stage={stage} color={ink} size={22} muted={isPaused} wobble={false} />
        <span className="-mt-0.5 font-serif text-caption2 tabular-nums leading-none text-foreground/85">{label}</span>
      </InkRing>
    </span>
  );
}
