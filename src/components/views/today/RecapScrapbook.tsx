import type { CSSProperties, ReactNode } from 'react';
import { DoodleCircle, DoodleNode } from '@/components/DoodleCircle';
import { DoodleEmoji } from '@/components/DoodleEmoji';
import { StorageImage } from '@/components/StorageImage';
import { cn } from '@/lib/utils';
import { collageShown, collageVariant, foldCompactRun, tapeCornerFor, tapeTiltFor, tiltFor } from './recapLayout';

/* The Recap "journal page" pieces: photo collage, washi tape, hour ruler,
   the folded line of small entries, and the one round stamp. Presentational only. */

const TILE = 'relative min-w-0 overflow-hidden rounded-md border border-border/40 bg-muted/20';
const IMG = 'block h-full w-full cursor-pointer object-cover';

interface CollageProps {
  photos: string[];
  /** Photo alt text: the entry title and its time. */
  alt: string;
  onOpen?: (index: number) => void;
  className?: string;
}

/**
 * Photos as one polaroid-sized collage, cropped (object-cover), never upscaled
 * past its card: 1 = a single 4:5 print, 2 = side by side (second one dropped a
 * little), 3+ = one large with two small and a "+N" circle for the rest.
 */
export function RecapPhotoCollage({ photos, alt, onOpen, className }: CollageProps) {
  const variant = collageVariant(photos.length);
  if (variant === 'none') return null;
  const { shown, more } = collageShown(photos.length);
  const tile = (i: number, cls: string, overlay?: ReactNode) => (
    <div key={photos[i]} data-testid="photo-thumb" className={cn(TILE, cls)}>
      <StorageImage src={photos[i]} alt={alt} draggable={false} onClick={onOpen ? () => onOpen(i) : undefined} className={IMG} />
      {overlay}
    </div>
  );
  return (
    <div data-testid="recap-collage" data-variant={variant} className={cn('w-full', className)}>
      {variant === 'single' && <div className="mx-auto w-full max-w-[220px]">{tile(0, 'aspect-[4/5] w-full')}</div>}
      {variant === 'pair' && (
        <div className="mx-auto flex max-w-[300px] items-start gap-2">
          {tile(0, 'aspect-[4/5] w-[48%]')}
          {tile(1, 'mt-3.5 aspect-[4/5] w-[48%]')}
        </div>
      )}
      {variant === 'trio' && (
        <div className="mx-auto flex max-w-[300px] items-start gap-2">
          {tile(0, 'aspect-[4/5] w-[56%]')}
          <div className="flex w-[40%] min-w-0 flex-col gap-2">
            {tile(1, 'aspect-square w-full')}
            {tile(2, 'aspect-square w-full', more > 0 && shown === 3 ? (
              <span data-testid="recap-collage-more" className="pointer-events-none absolute inset-0 grid place-items-center bg-background/55">
                <span className="relative px-2 py-1 text-footnote font-medium text-foreground">+{more}<DoodleCircle animate={false} strokeWidth={1.8} variant={1} /></span>
              </span>
            ) : undefined)}
          </div>
        </div>
      )}
    </div>
  );
}

/** A strip of washi tape on a card corner. Decorative. */
export function WashiTape({ corner, tilt }: { corner: 'left' | 'right'; tilt: number }) {
  return (
    <span
      aria-hidden
      data-testid="recap-washi"
      className={cn(
        'pointer-events-none absolute -top-2 z-10 h-4 w-11 rounded-[2px] bg-primary/30 dark:bg-primary/40',
        corner === 'left' ? 'left-3' : 'right-3',
      )}
      style={{ transform: `rotate(${tilt}deg)` }}
    />
  );
}

/** One small hand-ticked mark, so the ruler is a few notches and not a spine. */
function RulerTick() {
  return (
    <svg aria-hidden viewBox="0 0 8 4" className="h-1 w-2 flex-shrink-0 overflow-visible" fill="none">
      <path d="M0.5 2.4 C2 1.2 4 3 7.5 1.6" stroke="currentColor" strokeWidth={1} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/**
 * The margin of the page: sparse hour labels (every third hour) with a small
 * tick, spread down the section. No continuous line. Each card carries its own
 * time, so this is orientation only.
 */
export function RecapHourRuler({ hours }: { hours: string[] }) {
  return (
    <div
      aria-hidden
      data-testid="recap-ruler"
      className={cn('flex w-7 flex-shrink-0 flex-col gap-6 pt-1 text-caption2 tabular-nums text-muted-foreground/60', hours.length > 1 && 'justify-between')}
    >
      {hours.map(h => (
        <span key={h} className="flex items-center gap-0.5">{h}<RulerTick /></span>
      ))}
    </div>
  );
}

export interface CompactEntry {
  id: string;
  emoji?: string;
  title: string;
  /** "5m", or the clock time when no duration was logged. */
  meta: string;
  /** Spoken/tooltip text: time, title, length. */
  label: string;
  faded?: boolean;
}

/**
 * Small entries folded into one wrapped line: icon, title, length. Past three,
 * the rest sit behind "+N"; a tap on that opens them all, a tap on one entry
 * lifts it into a full card.
 */
export function RecapCompactRun({ entries, expanded, onToggle, onOpen, moreLabel, lessLabel }: {
  entries: CompactEntry[];
  expanded: boolean;
  onToggle: () => void;
  onOpen: (id: string) => void;
  moreLabel: string;
  lessLabel: string;
}) {
  const { shown, hidden } = foldCompactRun(entries, expanded);
  return (
    <div data-testid="recap-compact-run" className="col-span-2 flex min-h-11 flex-wrap items-center gap-x-1 gap-y-0.5 px-1 text-footnote text-muted-foreground">
      {shown.map((entry, i) => (
        <span key={entry.id} className="inline-flex min-w-0 items-center">
          {i > 0 && <span aria-hidden className="mr-1 text-muted-foreground/40">·</span>}
          <button
            type="button"
            data-testid="recap-compact-chip"
            title={entry.label}
            aria-label={entry.label}
            onClick={() => onOpen(entry.id)}
            className={cn('inline-flex min-h-11 min-w-0 max-w-[10rem] items-center gap-1 rounded-full px-1.5 transition-colors hover:text-foreground', entry.faded && 'opacity-60')}
          >
            {entry.emoji && <span className="flex-shrink-0 text-subhead leading-none"><DoodleEmoji emoji={entry.emoji} /></span>}
            <span className="truncate text-foreground/75">{entry.title}</span>
            <span className="flex-shrink-0 tabular-nums text-muted-foreground/70">{entry.meta}</span>
          </button>
        </span>
      ))}
      {hidden > 0 && (
        <button
          type="button"
          data-testid="recap-compact-more"
          aria-expanded={expanded}
          onClick={onToggle}
          className="inline-flex min-h-11 items-center rounded-full px-2 text-caption text-muted-foreground/80 transition-colors hover:text-foreground"
        >
          {moreLabel.replace('{n}', String(hidden))}
        </button>
      )}
      {expanded && entries.length > 3 && (
        <button
          type="button"
          data-testid="recap-compact-less"
          aria-expanded
          onClick={onToggle}
          className="inline-flex min-h-11 items-center rounded-full px-2 text-caption text-muted-foreground/80 transition-colors hover:text-foreground"
        >
          {lessLabel}
        </button>
      )}
    </div>
  );
}

/**
 * The single stamp accent: moments and active time, rotated, inside a hand-drawn
 * circle. Decorative summary (the stats line says the same in words).
 */
export function RecapStamp({ count, active, unit }: { count: number; active?: string; unit: string }) {
  return (
    <span
      aria-hidden
      data-testid="recap-stamp"
      className="relative ml-2 mr-1 inline-flex h-14 w-14 flex-shrink-0 -rotate-[8deg] flex-col items-center justify-center text-center motion-reduce:rotate-0"
    >
      <DoodleCircle animate={false} strokeWidth={1.6} variant={2} className="text-primary/70" color="hsl(var(--primary) / 0.7)" />
      <span className="text-subhead font-semibold leading-none text-foreground/85">{count}</span>
      <span className="mt-0.5 text-caption2 leading-none text-muted-foreground">{active ?? unit}</span>
    </span>
  );
}

/**
 * One paper card of the journal page: a hand-ticked time, the node, a tilt and
 * tape corner derived from the entry id (never random per render). Shared by
 * Today's Recap and the Calendar month day page.
 */
export function StreamNode({ timeStr, color, isPlanOutline, nodeVariant = 0, nodeIndex, fresh = false, entryId = '', textLength = 0, editing = false, wide = false, tape = false, cardIndex = 0, headerExtra, headerIcon, children }: {
  fresh?: boolean; nodeVariant?: number; nodeIndex?: number; timeStr?: string; color: string; isPlanOutline?: boolean; isLast?: boolean; children: ReactNode;
  /** Stable id: the tilt and tape corner are derived from it, never random per render. */
  entryId?: string; textLength?: number; editing?: boolean; wide?: boolean; tape?: boolean; cardIndex?: number; headerExtra?: ReactNode;
  /** The category doodle, drawn by the time so the title keeps the card's full width. */
  headerIcon?: ReactNode;
}) {
  // A card level with the page while it is being edited, and when it carries a lot of text.
  const tilt = editing ? 0 : tiltFor(entryId, textLength);
  const outlineStyle: CSSProperties | undefined = isPlanOutline
    ? { borderStyle: 'dashed', borderWidth: '1.8px', borderColor: color }
    : undefined;
  return (
    <div
      data-fresh={fresh ? 'true' : undefined}
      data-testid="recap-entry"
      className={cn('group min-w-0 max-w-full', wide ? 'col-span-2' : cardIndex % 2 === 1 && 'mt-3')}
      style={{ '--tilt': `${tilt}deg` } as CSSProperties}
    >
      <div
        className={cn(
          'relative min-w-0 max-w-full rotate-[var(--tilt)] rounded-xl border bg-card px-2.5 pb-2.5 pt-2 shadow-[0_1px_2px_hsl(var(--foreground)/0.06),0_8px_16px_-10px_hsl(var(--foreground)/0.22)] motion-reduce:rotate-0',
          isPlanOutline ? '' : 'border-border/50',
        )}
        style={outlineStyle}
      >
        {tape && <WashiTape corner={tapeCornerFor(entryId)} tilt={tapeTiltFor(entryId)} />}
        {/* Each card writes its own time; the page margin only orients. */}
        <div className="mb-1.5 flex items-center gap-1.5">
          <span data-testid="recap-stream-dot" className={cn('flex flex-shrink-0', fresh && 'doodle-pop')}>
            <DoodleNode color={color} hollow={isPlanOutline} variant={nodeVariant} animate staggerIndex={nodeIndex} />
          </span>
          {timeStr && <span className="tabular-nums text-footnote font-medium text-muted-foreground/80">{timeStr}</span>}
          {headerIcon && <span data-testid="recap-header-icon" className="flex flex-shrink-0 text-footnote leading-none">{headerIcon}</span>}
          {headerExtra && <span className="ml-auto">{headerExtra}</span>}
        </div>
        <div className="min-w-0 max-w-full overflow-hidden">{children}</div>
      </div>
    </div>
  );
}
