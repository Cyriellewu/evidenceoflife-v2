import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DOODLE_WOBBLE_FILTER_ID, DoodleWobbleDefs } from '@/components/DoodleCircle';
import { DoodleTree } from '@/components/DoodleTree';
import { DoodleLoopUnderline } from '@/components/doodles';
import { SketchOutline, sketchRadiusCss } from '@/components/doodles/SketchOutline';
import { wobblyArc } from '@/lib/timeRing';

// The phone's focus timer as a journal page (owner's pick, design B): a dot
// grid, a pencil circle drawn twice whose marker stroke fills with progress,
// the time written by hand with the plant growing beside it, and the task
// written underneath like an entry. Pause and Finish are the only controls,
// each a pencilled oval so they read as buttons; the work type sits in a corner.
// Minimised, it is a small round dot-grid bubble with the same ring.

const VB = '40 40 184 184';
const TRACK = wobblyArc(-90, 270, 5);
const TRACK_2 = wobblyArc(-80, 280, 11);
const PENCIL = 'hsl(var(--foreground) / 0.28)';

interface InkRingProps {
  size: number;
  progressPct: number;
  color: string;
  trackWidth: number;
  fillWidth: number;
  children?: ReactNode;
  testId?: string;
}

/** A pencil circle drawn twice whose wobbly marker stroke fills with progress. */
function InkRing({ size, progressPct, color, trackWidth, fillWidth, children, testId = 'focus-ring' }: InkRingProps) {
  const scale = 184 / size;
  return (
    <div data-testid={testId} className="relative flex flex-shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg viewBox={VB} className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden>
        <path d={TRACK} fill="none" stroke={PENCIL} strokeWidth={trackWidth * scale} strokeLinecap="round" strokeLinejoin="round" />
        <path d={TRACK_2} fill="none" stroke={PENCIL} strokeWidth={trackWidth * scale * 0.7} strokeLinecap="round" strokeLinejoin="round" opacity={0.6} transform="rotate(4 132 132)" />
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
          opacity={progressPct > 0 ? 0.7 : 0}
          style={{ filter: `url(#${DOODLE_WOBBLE_FILTER_ID})` }}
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

/** A handwritten word inside a pencilled oval: a button that still looks written. */
const INK_BUTTON_RADIUS = 18;
const INK_BUTTON_RADIUS_SM = 14;

type InkButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean; small?: boolean };

function InkButton({ primary, small, className, style, children, ...rest }: InkButtonProps) {
  // Seeds picked so neither end pinches into a point (corner radii stay under half the height).
  const seed = primary ? 'finish' : 'focus-pause-ink';
  const radius = small ? INK_BUTTON_RADIUS_SM : INK_BUTTON_RADIUS;
  return (
    <button
      type="button"
      data-ink-button={primary ? 'primary' : 'quiet'}
      // The fill and focus ring follow the pencilled corners, not a perfect pill.
      style={{ borderRadius: sketchRadiusCss(seed, radius), ...style }}
      className={cn(
        'relative flex items-center justify-center font-handwriting font-normal transition-colors',
        small ? 'h-11 min-w-[72px] px-4 text-body' : 'h-12 min-w-[112px] px-7 text-title3',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        primary
          ? 'bg-primary/15 text-foreground hover:bg-primary/25'
          : 'text-foreground/75 hover:bg-foreground/5 hover:text-foreground',
        className,
      )}
      {...rest}
    >
      <SketchOutline
        seed={seed}
        color={primary ? 'hsl(var(--primary))' : 'hsl(var(--foreground) / 0.4)'}
        radius={radius}
        width={primary ? 1.8 : 1.3}
      />
      <span className="relative">{children}</span>
    </button>
  );
}

export interface FocusJournalPageProps {
  title: string;
  tag: string;
  color: string;
  clock: string;
  progressPct: number;
  stage: number;
  isPaused: boolean;
  /** "On a break · 3m …" or "Left running?"; null when there is nothing to say. */
  quietLine: string | null;
  /** The quiet "Started 15:30 ›" line (and its time picker) under the title. */
  startSlot?: ReactNode;
  zh: boolean;
  onPauseResume: () => void;
  onFinish: () => void;
  onMinimize: () => void;
}

/** The running step of the full phone timer: one journal page. */
export function FocusJournalPage(p: FocusJournalPageProps) {
  const ink = p.isPaused ? 'hsl(var(--muted-foreground))' : p.color;
  const pauseLabel = p.isPaused ? (p.zh ? '继续' : 'Resume') : (p.zh ? '暂停' : 'Pause');
  const finishLabel = p.zh ? '结束' : 'Finish';

  return (
    <div
      role="dialog"
      aria-label={p.title}
      data-testid="focus-panel"
      data-layout="journal"
      data-step="running"
      className="fixed inset-0 z-[80] flex flex-col bg-background animate-fade-in motion-reduce:animate-none"
      style={DOT_GRID}
    >
      <DoodleWobbleDefs />
      <div className="flex items-center justify-between px-4 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <span data-testid="focus-tag" className="font-handwriting text-footnote capitalize" style={{ color: ink }}>{p.tag}</span>
        <button
          type="button"
          onClick={p.onMinimize}
          aria-label={p.zh ? '收起' : 'Minimize'}
          className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronDown size={20} />
        </button>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center px-4">
        <InkRing size={310} progressPct={p.progressPct} color={ink} trackWidth={2} fillWidth={8}>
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
        <h2 className="mt-6 max-w-[300px] text-center font-handwriting text-title3 font-normal leading-snug text-foreground/85 break-words">{p.title}</h2>
        {p.startSlot}
        {p.quietLine && (
          <p className="mt-2 px-6 text-center font-handwriting text-footnote text-muted-foreground">{p.quietLine}</p>
        )}
      </div>
      <div className="flex items-center justify-center gap-6 px-4 pb-[max(1.5rem,calc(1rem+env(safe-area-inset-bottom)))]">
        <InkButton onClick={p.onPauseResume}>{pauseLabel}</InkButton>
        <InkButton primary data-testid="focus-finish" onClick={p.onFinish}>{finishLabel}</InkButton>
      </div>
    </div>
  );
}

export interface TimerJournalBubbleProps {
  color: string;
  stage: number;
  progressPct: number;
  isPaused: boolean;
  /** "12m" / "break 3m". */
  label: string;
}

/** The phone's minimised timer: a small round dot-grid bubble with the same ring. */
export function TimerJournalBubble({ color, stage, progressPct, isPaused, label }: TimerJournalBubbleProps) {
  const ink = isPaused ? 'hsl(var(--muted-foreground))' : color;
  return (
    <span className="relative flex h-16 w-16 items-center justify-center rounded-full bg-background shadow-[0_6px_18px_hsl(var(--foreground)/0.12)]" style={DOT_GRID}>
      <InkRing size={64} progressPct={progressPct} color={ink} trackWidth={1.2} fillWidth={4} testId="timer-bubble-ring">
        <span className="flex items-end">
          <DoodleTree stage={stage} color={ink} size={18} muted={isPaused} wobble={false} />
          <span className="font-handwriting text-caption tabular-nums text-foreground">{label}</span>
        </span>
      </InkRing>
    </span>
  );
}

export interface TimerBubbleFinishProps {
  title: string;
  zh: boolean;
  onFinish: () => void;
}

/**
 * The small Finish beside the phone's bubble (owner: "可以加 finish"): the full
 * page's primary pencilled oval, smaller but still a 44px tap target. It opens
 * the timer straight on "What did you do?" + Save, and never also opens the bubble.
 */
export function TimerBubbleFinish({ title, zh, onFinish }: TimerBubbleFinishProps) {
  const word = zh ? '结束' : 'Finish';
  return (
    <InkButton
      primary
      small
      data-testid="floating-timer-finish"
      data-block-action="true"
      aria-label={`${word} · ${title}`}
      onClick={e => { e.preventDefault(); e.stopPropagation(); onFinish(); }}
      onPointerDown={e => e.stopPropagation()}
      onKeyDown={e => e.stopPropagation()}
      // Laid over the page colour so nothing underneath shows through the soft primary fill.
      style={{ backgroundColor: 'hsl(var(--background))' }}
      className="bg-[linear-gradient(hsl(var(--primary)/0.15),hsl(var(--primary)/0.15))] shadow-[0_6px_18px_hsl(var(--foreground)/0.12)] hover:bg-[linear-gradient(hsl(var(--primary)/0.25),hsl(var(--primary)/0.25))]"
    >
      {word}
    </InkButton>
  );
}
