import type { CSSProperties, ReactNode } from 'react';
import { DoodleCircle } from '@/components/DoodleCircle';
import { StorageImage } from '@/components/StorageImage';
import { cn } from '@/lib/utils';
import type { RecapStickerKind } from '@/lib/recapSticker';
import { PAPER_INK, RecapSticker, STAMP_INK, STICKER_SIZE_MINI } from './RecapSticker';
import { collageShown, collageVariant, miniHasTape, miniShapeFor, tapeCornerFor, tapeTiltFor, tiltFor } from './recapLayout';

/* The Recap "journal page" pieces: photo collage, washi tape, hour ruler,
   the mini cards for small entries, and the one round stamp. Presentational only. */

/* A thin paper frame, wider at the foot: a small print, not a bare crop. */
const TILE = 'relative min-w-0 rounded-[3px] bg-white/90 p-1 pb-2.5 shadow-[0_1px_2px_hsl(var(--foreground)/0.18),0_6px_10px_-6px_hsl(var(--foreground)/0.4)] dark:bg-white/85';
const PRINT = 'relative h-full w-full overflow-hidden rounded-[1px] bg-muted/30';
const IMG = 'block h-full w-full cursor-pointer object-cover';

export interface KeepsakePostmarkInfo {
  /** The place the keepsake was kept at; left out when the moment has none. */
  place?: string;
  /** Short date, already formatted for the reader ("Apr 8"). */
  date: string;
}

interface CollageProps {
  photos: string[];
  /** Photo alt text: the entry title and its time. */
  alt: string;
  onOpen?: (index: number) => void;
  className?: string;
  /**
   * 'photo' (default): polaroid prints. 'sticker': one cut-out keepsake, drawn
   * without a frame, with a drop shadow, as a die-cut sticker on the page.
   */
  kind?: 'photo' | 'sticker';
  /** Sticker only: the postmark (place and date) stamped on the corner. */
  postmark?: KeepsakePostmarkInfo;
  /** Photo only: a few handwritten words under the first print, like a polaroid. */
  caption?: string;
  /** A single photo or keepsake only: a small "Postcard" action under it (opens the postcard maker). */
  onPostcard?: () => void;
  postcardLabel?: string;
}

/** A round postmark: one hand-drawn ring around the place and the date. Decorative (the info is in the image alt). */
export function KeepsakePostmark({ place, date }: KeepsakePostmarkInfo) {
  return (
    <span
      aria-hidden
      data-testid="keepsake-postmark"
      className="pointer-events-none absolute bottom-0 right-1.5 z-10 flex h-[72px] w-[72px] -rotate-[8deg] flex-col items-center justify-center px-3 text-center motion-reduce:rotate-0"
    >
      <DoodleCircle animate={false} strokeWidth={1.6} variant={2} className="text-primary/70" color="hsl(var(--primary) / 0.7)" />
      {place && <span className="line-clamp-2 w-full break-words text-caption2 font-medium leading-[1.1] text-foreground/85">{place}</span>}
      <span className={cn('text-caption2 leading-none text-muted-foreground', place && 'mt-0.5')}>{date}</span>
    </span>
  );
}

/**
 * The handwriting under a print: one line in the caption script, in ink on the
 * paper (white in both themes), laid over the print's wide foot. Decorative
 * (aria-hidden): the place it names is also on the card as text.
 */
function PolaroidCaption({ text }: { text: string }) {
  return (
    <span
      aria-hidden
      data-testid="photo-caption"
      className="pointer-events-none absolute inset-x-1 bottom-0 block truncate text-center font-caption text-subhead leading-[1.1]"
      style={{ color: PAPER_INK }}
    >
      {text}
    </span>
  );
}

/**
 * Photos as one polaroid-sized collage, cropped (object-cover), never upscaled
 * past its card: 1 = a single 4:5 print, 2 = side by side (second one dropped a
 * little), 3+ = one large with two small and a "+N" circle for the rest.
 */
export function RecapPhotoCollage({ photos, alt, onOpen, className, kind = 'photo', postmark, caption, onPostcard, postcardLabel }: CollageProps) {
  const variant = collageVariant(photos.length);
  if (variant === 'none') return null;
  const postcardButton = onPostcard && photos.length === 1 && (
    <button
      type="button"
      data-testid="postcard-open"
      onClick={onPostcard}
      className="mx-auto mt-1 flex min-h-8 items-center px-2 font-handwriting text-footnote text-muted-foreground/80 underline decoration-dotted underline-offset-4 transition-colors hover:text-foreground"
    >
      {postcardLabel}
    </button>
  );
  if (kind === 'sticker') {
    return (
      <div data-testid="recap-collage" data-variant="single" data-kind="sticker" className={cn('w-full', className)}>
        <div className="relative mx-auto w-full max-w-[160px] pb-12">
          <div data-testid="photo-thumb" className="relative min-w-0">
            <StorageImage
              src={photos[0]}
              alt={alt}
              draggable={false}
              onClick={onOpen ? () => onOpen(0) : undefined}
              className="block h-auto max-h-[200px] w-full cursor-pointer object-contain drop-shadow-[0_2px_3px_hsl(var(--foreground)/0.35)]"
            />
          </div>
          {postmark && <KeepsakePostmark {...postmark} />}
        </div>
        {postcardButton}
      </div>
    );
  }
  const { shown, more } = collageShown(photos.length);
  const note = caption?.trim();
  const tile = (i: number, cls: string, overlay?: ReactNode) => (
    <div key={photos[i]} data-testid="photo-thumb" data-captioned={i === 0 && note ? 'true' : undefined} className={cn(TILE, i === 0 && note && 'pb-6', cls)}>
      <div className={PRINT}>
        <StorageImage src={photos[i]} alt={alt} draggable={false} onClick={onOpen ? () => onOpen(i) : undefined} className={IMG} />
        {overlay}
      </div>
      {i === 0 && note && <PolaroidCaption text={note} />}
    </div>
  );
  return (
    <div data-testid="recap-collage" data-variant={variant} className={cn('w-full', className)}>
      {variant === 'single' && <div className="mx-auto w-full max-w-[220px]">{tile(0, 'aspect-[4/5] w-full')}{postcardButton}</div>}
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

export interface MiniEntry {
  id: string;
  /** The sticker this entry wears, and the colour it is drawn in. */
  sticker: RecapStickerKind;
  color: string;
  title: string;
  /** Clock time, "09:30". */
  time?: string;
  /** Logged length ("5m"), when any. */
  duration?: string;
  /** Spoken/tooltip text: time, title, length. */
  label: string;
  faded?: boolean;
}

/* Three pencilled outlines (viewBox 0 0 100 100, stretched to the card): corners
   rounded unevenly and the lines bowed a little, as if drawn by hand. */
const MINI_OUTLINES = [
  'M3 2.5 Q50 0.5 97 2 Q99.5 8 98 50 Q99 92 96.5 97.5 Q50 99.5 3.5 97 Q0.5 90 2 50 Q0.5 10 3 2.5Z',
  'M4 1.5 Q50 3 96 1 Q99 6 99 52 Q97.5 94 95 98.5 Q50 96.5 2.5 98 Q1 92 1.5 48 Q1 8 4 1.5Z',
  'M2 3 Q48 1 98 3.5 Q99 10 97.5 48 Q99.5 90 97 96 Q52 99 4 98.5 Q1 92 2.5 52 Q0 12 2 3Z',
] as const;

/**
 * A small hand-drawn paper card for a short, plain entry: icon, title (two
 * lines at most), the time with a hand-ticked underline and the length. The
 * outline is an SVG stroke, the tilt comes from the id (never random per render).
 * Tapping it opens the entry.
 */
export function RecapMiniCard({ entry, index, onOpen }: { entry: MiniEntry; index: number; onOpen: (id: string) => void }) {
  const tilt = tiltFor(entry.id);
  const shape = miniShapeFor(entry.id);
  const tape = miniHasTape(entry.id);
  return (
    <button
      type="button"
      data-testid="recap-mini-card"
      title={entry.label}
      aria-label={entry.label}
      onClick={() => onOpen(entry.id)}
      style={{ '--tilt': `${tilt}deg` } as CSSProperties}
      className={cn(
        'group relative block min-h-14 min-w-0 max-w-full rotate-[var(--tilt)] px-3 pb-2 pt-2.5 text-left transition-transform active:scale-[0.98] motion-reduce:rotate-0',
        index % 2 === 1 && 'mt-1.5',
        entry.faded && 'opacity-60',
      )}
    >
      <svg
        aria-hidden
        data-testid="recap-mini-outline"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full overflow-visible drop-shadow-[0_6px_8px_hsl(var(--foreground)/0.14)]"
      >
        <path
          d={MINI_OUTLINES[shape]}
          fill="hsl(var(--card))"
          stroke="hsl(var(--foreground) / 0.32)"
          strokeWidth={1.4}
          strokeLinejoin="round"
          strokeDasharray={entry.faded ? '4 3' : undefined}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {tape && (
        <span
          aria-hidden
          data-testid="recap-mini-tape"
          className={cn('pointer-events-none absolute -top-1.5 z-10 h-3 w-8 rounded-[2px] bg-primary/30 dark:bg-primary/40', tapeCornerFor(entry.id) === 'left' ? 'left-2' : 'right-2')}
          style={{ transform: `rotate(${tapeTiltFor(entry.id)}deg)` }}
        />
      )}
      <span className="relative flex min-w-0 flex-col gap-1">
        <span className="flex min-w-0 items-center gap-1.5 text-caption tabular-nums text-muted-foreground/80">
          <RecapSticker kind={entry.sticker} color={entry.color} seed={entry.id} faded={entry.faded} size={STICKER_SIZE_MINI} className="-my-1" />
          {entry.time && (
            <span className="relative">
              {entry.time}
              {/* The hand-ticked underline of the time. */}
              <svg aria-hidden viewBox="0 0 24 4" className="absolute -bottom-1 left-0 h-1 w-full overflow-visible text-primary/60" fill="none" preserveAspectRatio="none">
                <path d="M0.5 2.6 C6 0.8 12 3.4 23.5 1.4" stroke="currentColor" strokeWidth={1.2} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              </svg>
            </span>
          )}
          {entry.duration && <span className="ml-auto flex-shrink-0 text-muted-foreground/70">{entry.duration}</span>}
        </span>
        <span className="line-clamp-2 break-words text-footnote font-medium leading-snug text-foreground/90">{entry.title}</span>
      </span>
    </button>
  );
}

/** A run of mini cards: two to a row on a phone, three on wider pages. */
export function RecapMiniRun({ entries, onOpen }: { entries: MiniEntry[]; onOpen: (id: string) => void }) {
  return (
    <div data-testid="recap-mini-run" className="col-span-2 grid grid-cols-2 items-start gap-x-3 gap-y-3 px-0.5 sm:grid-cols-3">
      {entries.map((entry, i) => <RecapMiniCard key={entry.id} entry={entry} index={i} onOpen={onOpen} />)}
    </div>
  );
}

/**
 * The single stamp accent: the day's date inked like a rubber stamp (rotated,
 * a double ink outline, muted tomato from the sticker palette), with the moments
 * and active time in small type under it. Decorative summary (the stats line
 * says the same in words).
 */
export function RecapStamp({ count, active, unit, date }: { count: number; active?: string; unit: string; date?: string }) {
  return (
    <span
      aria-hidden
      data-testid="recap-stamp"
      className="relative ml-2 mr-1 inline-flex min-h-12 min-w-[68px] flex-shrink-0 -rotate-[5deg] flex-col items-center justify-center rounded-[5px] border-2 px-2 py-1 text-center opacity-90 motion-reduce:rotate-0"
      style={{ color: STAMP_INK, borderColor: STAMP_INK }}
    >
      {/* The second, thinner ring of the stamp. */}
      <span className="pointer-events-none absolute inset-[2px] rounded-[3px] border" style={{ borderColor: STAMP_INK }} />
      {date && <span data-testid="recap-stamp-date" className="relative whitespace-nowrap text-footnote font-semibold leading-none">{date}</span>}
      <span className={cn('relative flex items-baseline gap-1 whitespace-nowrap leading-none', date ? 'mt-1 text-caption2' : 'text-footnote font-semibold')}>
        <span>{count}</span>
        <span>{active ?? unit}</span>
      </span>
    </span>
  );
}

/**
 * One paper card of the journal page: a hand-ticked time, the node, a tilt and
 * tape corner derived from the entry id (never random per render). Shared by
 * Today's Recap and the Calendar month day page.
 */
export function StreamNode({ timeStr, color, isPlanOutline, fresh = false, entryId = '', textLength = 0, editing = false, wide = false, tape = false, cardIndex = 0, headerExtra, sticker = 'star', onStickerClick, stickerLabel, children }: {
  fresh?: boolean; timeStr?: string; color: string; isPlanOutline?: boolean; isLast?: boolean; children: ReactNode;
  /** Stable id: the tilt and tape corner are derived from it, never random per render. */
  entryId?: string; textLength?: number; editing?: boolean; wide?: boolean; tape?: boolean; cardIndex?: number; headerExtra?: ReactNode;
  /** The entry's sticker (one per entry, in place of a dot), drawn by the time so the title keeps the card's full width. */
  sticker?: RecapStickerKind;
  /** Makes the sticker a button (moments open their edit card with it). */
  onStickerClick?: () => void;
  /** Accessible name of that button. */
  stickerLabel?: string;
  /** Kept for callers that still pass them; the sticker replaced the dot. */
  nodeVariant?: number; nodeIndex?: number;
}) {
  // A card level with the page while it is being edited, and when it carries a lot of text.
  const tilt = editing ? 0 : tiltFor(entryId, textLength);
  const outlineStyle: CSSProperties | undefined = isPlanOutline
    ? { borderStyle: 'dashed', borderWidth: '1.8px', borderColor: color }
    : undefined;
  const shape = miniShapeFor(entryId);
  return (
    <div
      data-fresh={fresh ? 'true' : undefined}
      data-testid="recap-entry"
      className={cn('group min-w-0 max-w-full', wide ? 'col-span-2' : cardIndex % 2 === 1 && 'mt-3')}
      style={{ '--tilt': `${tilt}deg` } as CSSProperties}
    >
      <div
        className={cn(
          'relative min-w-0 max-w-full rotate-[var(--tilt)] rounded-xl border bg-gradient-to-br from-card via-card to-secondary/40 px-2.5 pb-2.5 pt-2 shadow-[0_1px_2px_hsl(var(--foreground)/0.06),0_8px_16px_-10px_hsl(var(--foreground)/0.22)] motion-reduce:rotate-0',
          isPlanOutline ? '' : 'border-border/50',
        )}
        style={outlineStyle}
      >
        {/* A second, faint pencil line a hair off the first: the card edge reads as drawn twice. */}
        {!isPlanOutline && (
          <span
            aria-hidden
            data-testid="recap-card-outline"
            className="pointer-events-none absolute -inset-[2px] rounded-[0.8rem] border border-foreground/15"
            style={{ transform: `rotate(${shape === 1 ? -0.5 : 0.5}deg)` }}
          />
        )}
        {tape && <WashiTape corner={tapeCornerFor(entryId)} tilt={tapeTiltFor(entryId)} />}
        {/* Each card writes its own time; the page margin only orients. */}
        <div className="mb-1.5 flex items-center gap-1.5">
          {onStickerClick ? (
            <button type="button" aria-label={stickerLabel} onClick={onStickerClick} className="-m-1 flex flex-shrink-0 rounded p-1">
              <RecapSticker kind={sticker} color={color} seed={entryId} faded={isPlanOutline} className={cn(fresh && 'doodle-pop')} />
            </button>
          ) : (
            <RecapSticker kind={sticker} color={color} seed={entryId} faded={isPlanOutline} className={cn(fresh && 'doodle-pop')} />
          )}
          {timeStr && <span className="tabular-nums text-footnote font-medium text-muted-foreground/80">{timeStr}</span>}
          {headerExtra && <span className="ml-auto">{headerExtra}</span>}
        </div>
        <div className="min-w-0 max-w-full overflow-hidden">{children}</div>
      </div>
    </div>
  );
}
