import type { CSSProperties, ReactNode } from 'react';
import { DoodleCircle } from '@/components/DoodleCircle';
import { StorageImage } from '@/components/StorageImage';
import { cn } from '@/lib/utils';
import { SHORT_NOTE_CHARS } from '@/components/views/today/recapLayout';
import { isDishSticker, type RecapStickerKind } from '@/lib/recapSticker';
import { prefersReducedMotion } from '@/lib/reducedMotion';
import { PAPER_INK, RecapSticker, STICKER_SIZE_MINI } from './RecapSticker';
import { collageShown, collageVariant, tapeCornerFor, tapeTiltFor, tiltFor } from './recapLayout';

/* The Recap "journal page" pieces: photo collage, washi tape, hour ruler,
   the mini cards for small entries, and the one round stamp. Presentational only. */

/* A thin paper frame, wider at the foot: a small print, not a bare crop. */
const TILE = 'relative min-w-0 rounded-[3px] bg-white/90 p-1 pb-2.5 shadow-[0_1px_2px_hsl(var(--foreground)/0.18),0_6px_10px_-6px_hsl(var(--foreground)/0.4)] dark:bg-white/85';
const PRINT = 'relative h-full w-full overflow-hidden rounded-[1px] bg-muted/30';
const IMG = 'block h-full w-full cursor-pointer object-cover';

/** The die-cut dish on the page is drawn at this size and scaled by CSS (42% of a phone, 200px on desktop). */
const DISH_STICKER_PX = 180;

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
}

/** A round postmark: one hand-drawn ring around the place and the date. Decorative (the info is in the image alt). */
export function KeepsakePostmark({ place, date }: KeepsakePostmarkInfo) {
  return (
    <span
      aria-hidden
      data-testid="keepsake-postmark"
      className="pointer-events-none absolute bottom-0 right-1.5 z-10 flex h-[88px] w-[88px] -rotate-[8deg] flex-col items-center justify-center px-3.5 text-center motion-reduce:rotate-0"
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
export function RecapPhotoCollage({ photos, alt, onOpen, className, kind = 'photo', postmark, caption }: CollageProps) {
  const variant = collageVariant(photos.length);
  if (variant === 'none') return null;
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
      {variant === 'single' && <div className="relative w-full">{tile(0, 'aspect-[4/5] w-full')}</div>}
      {variant === 'pair' && (
        <div className="flex w-full max-w-[300px] items-start gap-2 lg:max-w-[340px]">
          {tile(0, 'aspect-[4/5] w-[48%]')}
          {tile(1, 'mt-3.5 aspect-[4/5] w-[48%]')}
        </div>
      )}
      {variant === 'trio' && (
        <div className="flex w-full max-w-[300px] items-start gap-2 lg:max-w-[340px]">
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

/**
 * A strip of washi tape on a corner. Decorative. `color` (the moment's activity
 * colour) tints it; without one it keeps the theme tint other pages use.
 */
export function WashiTape({ corner, tilt, color }: { corner: 'left' | 'right'; tilt: number; color?: string }) {
  return (
    <span
      aria-hidden
      data-testid="recap-washi"
      className={cn(
        'pointer-events-none absolute -top-2 z-10 h-4 w-11 rounded-[2px]',
        color ? 'bg-[color-mix(in_srgb,var(--tape)_45%,transparent)]' : 'bg-primary/30 dark:bg-primary/40',
        corner === 'left' ? 'left-3' : 'right-3',
      )}
      style={{ transform: `rotate(${tilt}deg)`, ...(color ? ({ '--tape': color } as CSSProperties) : null) }}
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

/**
 * A small paper note for a short, plain entry: sticker, the time, the length
 * and the title (two lines at most). Sized by its text, one soft shadow, no
 * tilt and no tape. Tapping it opens the entry.
 */
export function RecapMiniCard({ entry, onOpen }: { entry: MiniEntry; index?: number; onOpen: (id: string) => void }) {
  return (
    <button
      type="button"
      data-testid="recap-mini-card"
      title={entry.label}
      aria-label={entry.label}
      onClick={() => onOpen(entry.id)}
      className={cn(
        'group relative block min-h-14 min-w-0 max-w-[34ch] recap-card px-3 pb-2 pt-2.5 text-left transition-transform active:scale-[0.98]',
        entry.faded && 'border border-dashed border-foreground/30 opacity-70 !shadow-none',
      )}
    >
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

/** A run of mini notes: two to a row on a phone, three on wider pages (`className` can narrow that). */
export function RecapMiniRun({ entries, onOpen, className, twoColumns = false }: { entries: MiniEntry[]; onOpen: (id: string) => void; className?: string; /** Narrow side panels keep two to a row so titles wrap instead of cutting off. */ twoColumns?: boolean }) {
  return (
    <div data-testid="recap-mini-run" className={cn('col-span-2 grid grid-cols-2 items-start gap-x-3 gap-y-3 px-0.5', !twoColumns && 'sm:grid-cols-3', className)}>
      {entries.map((entry, i) => <RecapMiniCard key={entry.id} entry={entry} index={i} onOpen={onOpen} />)}
    </div>
  );
}

/**
 * One entry of the journal page. Two looks:
 * - with `media` (a photo moment): no box. The print sets the block's size and
 *   the time, title, place and note are written beside it (below it on a narrow
 *   phone with several prints), with washi tape on the print's corner.
 * - without: a small paper note, sized by its text (34ch at most); on a phone a short
 *   plain entry is written straight on the page instead (`written`, no box).
 * The tilt (print only) and tape corner derive from the entry id, never random per
 * render. Shared by Today's Recap, the Calendar month day page and the Profile.
 */
export function StreamNode({ timeStr, color, isPlanOutline, fresh = false, stuck = false, entryId = '', textLength = 0, editing = false, wide = false, tape = false, cardIndex = 0, headerExtra, sticker = 'star', onStickerClick, stickerLabel, media, mediaSide = 'left', mediaStack = false, mediaBelow = false, collage = false, written, fullWidth = false, children }: {
  fresh?: boolean; /** A dish just stuck on from the food wheel: its sticker presses on once (not under reduced motion). */ stuck?: boolean; timeStr?: string; color: string; isPlanOutline?: boolean; isLast?: boolean; children: ReactNode;
  /** Stable id: the tilt and tape corner are derived from it, never random per render. */
  entryId?: string; textLength?: number; editing?: boolean; wide?: boolean; tape?: boolean; cardIndex?: number; headerExtra?: ReactNode;
  /** The entry's sticker (one per entry, in place of a dot), drawn by the time so the title keeps the card's full width. */
  sticker?: RecapStickerKind;
  /** Makes the sticker a button (moments open their edit card with it). */
  onStickerClick?: () => void;
  /** Accessible name of that button. */
  stickerLabel?: string;
  /** The photo collage: switches the entry to the box-less photo look. */
  media?: ReactNode;
  /** Desktop: which side of the text the print sits on. */
  mediaSide?: 'left' | 'right';
  /** Several prints: the collage goes above the text on a phone. */
  mediaStack?: boolean;
  /** Desktop, two prints sharing a row: the text goes under the print, not beside it. */
  mediaBelow?: boolean;
  /** Phone scrapbook: the print leans to one side and its words are written on the page beside it, no box. */
  collage?: boolean;
  /** Phone, a short plain entry (no photo): written straight on the page, no paper box. Defaults to textLength < SHORT_NOTE_CHARS; pass false to keep paper. */
  written?: boolean;
  /** Lifts the 34ch limit (an entry being edited, a merged run). */
  fullWidth?: boolean;
  /** Kept for callers that still pass them; the sticker replaced the dot. */
  nodeVariant?: number; nodeIndex?: number;
}) {
  const header = (
    /* Each entry writes its own time; the page margin only orients. */
    <div className="mb-1.5 flex items-center gap-1.5">
      {onStickerClick ? (
        <button type="button" aria-label={stickerLabel} onClick={onStickerClick} className="-m-1 flex flex-shrink-0 rounded p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <RecapSticker kind={sticker} color={color} seed={entryId} faded={isPlanOutline} className={cn(fresh && 'doodle-pop')} />
        </button>
      ) : (
        <RecapSticker kind={sticker} color={color} seed={entryId} faded={isPlanOutline} className={cn(fresh && 'doodle-pop')} />
      )}
      {timeStr && <span className="tabular-nums text-footnote font-medium text-muted-foreground/80">{timeStr}</span>}
      {/* Boxed notes push the mark to the card edge; a note written on the page has no edge, so the mark sits by the time. */}
      {headerExtra && <span className="ml-auto group-data-[look=written]:max-lg:ml-0">{headerExtra}</span>}
    </div>
  );
  if (isDishSticker(sticker) && !editing && !isPlanOutline) {
    // A dish from the food wheel: only the die-cut sticker goes on the page, big, with the time and
    // the dish name written beside it. No card, no paper, no box. Tapping either opens the editor.
    const press = stuck && !prefersReducedMotion();
    const art = (
      <RecapSticker
        kind={sticker}
        color={color}
        seed={entryId}
        size={DISH_STICKER_PX}
        className="!h-full !w-full [&>svg]:h-full [&>svg]:w-full"
      />
    );
    const artClass = cn(
      'relative block aspect-square w-[min(42vw,180px)] flex-shrink-0 lg:w-[200px]',
      'drop-shadow-[0_0_0.6px_hsl(var(--foreground)/0.5)] drop-shadow-[0_2px_3px_hsl(var(--foreground)/0.3)]',
      press && 'dish-stick-on',
    );
    return (
      <div
        data-fresh={fresh ? 'true' : undefined}
        data-stuck={press ? 'true' : undefined}
        data-entry-id={entryId}
        data-testid="recap-entry"
        data-look="dish"
        className="group flex min-w-0 max-w-full items-center gap-3 lg:gap-5"
      >
        {onStickerClick ? (
          <button type="button" data-testid="recap-dish" aria-label={stickerLabel} onClick={onStickerClick} className={cn(artClass, 'rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}>{art}</button>
        ) : (
          <div data-testid="recap-dish" className={artClass}>{art}</div>
        )}
        <div data-testid="recap-words" className="min-w-0 flex-1 py-2">
          {timeStr && <p className="font-handwriting text-subhead tabular-nums text-muted-foreground">{timeStr}</p>}
          <div className="min-w-0 max-w-full">{children}</div>
        </div>
      </div>
    );
  }
  const outlineStyle: CSSProperties | undefined = isPlanOutline
    ? { borderStyle: 'dashed', borderWidth: '1.5px', borderColor: color }
    : undefined;
  const lean = (tilt: number) => ({ '--tilt': `${tilt}deg` } as CSSProperties);
  if (media) {
    // A print with a hand-placed tilt (a degree or two), level while it is edited.
    const tilt = editing ? 0 : Math.sign(tiltFor(entryId)) * Math.min(Math.abs(tiltFor(entryId)), 1.5);
    if (collage && !editing) {
      const right = mediaSide === 'right';
      // The print takes one side; the words are written on the page on the other, no card.
      return (
        <div data-fresh={fresh ? 'true' : undefined} data-testid="recap-entry" data-look="print" data-layout="collage" className={cn('group relative flex min-w-0 max-w-full', mediaStack ? 'flex-col gap-1' : cn('items-start', right && 'flex-row-reverse'))}>
          <div
            data-testid="recap-print"
            style={lean(tilt)}
            // Two or more prints sit together on their own row; the words go below them, never over a photo.
            className={cn('relative flex-shrink-0 rotate-[var(--tilt)] motion-reduce:rotate-0', mediaStack ? cn('w-full max-w-[300px]', right && 'self-end') : 'w-[52%] max-w-[210px]')}
          >
            {tape && <WashiTape corner={tapeCornerFor(entryId)} tilt={tapeTiltFor(entryId)} color={color} />}
            {media}
          </div>
          <div
            data-testid="recap-words"
            className={cn(
              // Written straight on the page beside the print, about level with its middle. Nothing covers the photo.
              mediaStack ? 'min-w-0 px-1 py-1' : 'min-w-0 flex-1 self-center py-2',
              !mediaStack && (right ? 'pr-3' : 'pl-3'),
            )}
          >
            {header}
            <div className="min-w-0 max-w-full">{children}</div>
          </div>
        </div>
      );
    }
    return (
      <div
        data-fresh={fresh ? 'true' : undefined}
        data-testid="recap-entry"
        data-look="print"
        className={cn('group min-w-0 max-w-full')}
      >
        <div className={cn('flex min-w-0 gap-3 lg:gap-6', mediaStack ? 'flex-col lg:flex-row lg:items-center' : 'items-start lg:items-center', mediaBelow ? 'lg:flex-col lg:items-start' : mediaSide === 'right' && 'lg:flex-row-reverse')}>
          <div
            data-testid="recap-print"
            style={lean(tilt)}
            className={cn('relative min-w-0 flex-shrink-0 rotate-[var(--tilt)] motion-reduce:rotate-0', mediaBelow ? 'lg:w-full lg:max-w-[260px]' : mediaStack ? 'lg:w-[300px]' : 'lg:w-[300px] lg:max-w-[300px]', mediaStack ? 'w-full max-w-[300px]' : 'w-[54%] max-w-[230px]')}
          >
            {tape && <WashiTape corner={tapeCornerFor(entryId)} tilt={tapeTiltFor(entryId)} color={color} />}
            {media}
          </div>
          <div className={cn('min-w-0 flex-1 overflow-hidden', !fullWidth && 'max-w-[34ch]')}>
            {header}
            <div className="min-w-0 max-w-full">{children}</div>
          </div>
        </div>
      </div>
    );
  }
  // A short plain entry is written straight on the page on a phone (desktop keeps the paper note).
  // Callers pass `written` to force it either way (e.g. an entry with links is never boxless).
  const isWritten = !editing && !isPlanOutline && (written ?? (textLength > 0 && textLength < SHORT_NOTE_CHARS));
  return (
    <div
      data-fresh={fresh ? 'true' : undefined}
      data-testid="recap-entry"
      data-look={isWritten ? 'written' : 'note'}
      className={cn('group min-w-0 max-w-full', wide ? 'col-span-2' : cardIndex % 2 === 1 && 'mt-3')}
    >
      <div
        className={cn(
          'relative w-fit min-w-[9rem] max-w-full',
          // Written on the page (short phone entry): no paper, just a little room to tap. Otherwise a small paper note.
          'recap-card px-3 pb-3 pt-2',
          isWritten && 'max-lg:!rounded-none max-lg:!bg-transparent max-lg:px-1 max-lg:pb-2 max-lg:pt-1 max-lg:!shadow-none',
          // Phone: each slip sits a hair off level, like paper stuck by hand (level while edited).
          !editing && !fullWidth && !isWritten && 'max-lg:rotate-[var(--tilt)] motion-reduce:rotate-0',
          !fullWidth && !editing && 'max-w-[34ch]',
          isPlanOutline && 'border !shadow-none',
        )}
        style={{ ...outlineStyle, ...lean(Math.sign(tiltFor(entryId, textLength)) * Math.min(Math.abs(tiltFor(entryId, textLength)), 1)) }}
      >
        {tape && <WashiTape corner={tapeCornerFor(entryId)} tilt={tapeTiltFor(entryId)} color={color} />}
        {header}
        <div className="min-w-0 max-w-full overflow-hidden">{children}</div>
      </div>
    </div>
  );
}
