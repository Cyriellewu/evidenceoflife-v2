import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { DndContext, MouseSensor, TouchSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { photoIds, swapPhotos } from '@/components/composer/photoReorder';
import { DoodleCircle } from '@/components/DoodleCircle';
import { StorageImage } from '@/components/StorageImage';
import { cn } from '@/lib/utils';
import { SHORT_NOTE_CHARS } from '@/components/views/today/recapLayout';
import { isDishSticker, type RecapStickerKind } from '@/lib/recapSticker';
import { fitPlaceLabel, POSTMARK_RING_LABEL } from '@/lib/placeLabel';
import { prefersReducedMotion } from '@/lib/reducedMotion';
import { PAPER_INK, RecapSticker, STICKER_SIZE_MINI } from './RecapSticker';
import { cascadeTiltFor, collageShown, collageVariant, tapeCornerFor, tapeTiltFor, tiltFor } from './recapLayout';

/* The Recap "journal page" pieces: photo collage, washi tape, hour ruler,
   the mini cards for small entries, and the one round stamp. Presentational only. */

/* A thin paper frame, wider at the foot: a small print, not a bare crop. */
/* `recap-print-tile` is only a hook for the `?paper` options (index.css); it draws nothing by itself. */
const TILE = 'recap-print-tile relative min-w-0 rounded-[3px] bg-white/90 p-1 pb-2.5 shadow-[0_1px_2px_hsl(var(--foreground)/0.18),0_6px_10px_-6px_hsl(var(--foreground)/0.4)] dark:bg-white/85';
const PRINT = 'relative h-full w-full overflow-hidden rounded-[1px] bg-muted/30';
const IMG = 'block h-full w-full cursor-pointer object-cover';

/** The die-cut dish on the page is drawn at this size and scaled by CSS (120px on a phone, 140px on desktop). */
const DISH_STICKER_PX = 140;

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
  /** Photo only: saves a new order (a long-press drag swapped two prints). Omit for a read-only collage. */
  onReorder?: (photos: string[]) => void;
  /** Phone layout C: a stack of prints spans its column instead of stopping at 300px. */
  fill?: boolean;
  /**
   * Wide Today Recap only, several photos (owner chose this, 2026-12-22): every print the same
   * size in rows (up to 6) across the column. Leave it out for the phone, Calendar and Profile look.
   */
  desk?: boolean;
  /**
   * Temporary `?paper=c` option (Today Recap only): the photos are one accordion-folded strip of
   * paper, every photo a pleat, scrolling sideways when it is wider than the column. Wins over `desk`.
   */
  accordion?: boolean;
}

/** Accordion strip (`?paper=c`): this many pleats at most; the rest are a quiet "+N" under the strip. */
export const ACCORDION_MAX = 8;

/** Wide Today rows (`desk`): this many prints are laid out; the rest are a quiet "+N" under them. */
export const DESK_GRID_MAX = 6;

/** A round postmark: one hand-drawn ring around the place and the date. Decorative (the info is in the image alt). */
export function KeepsakePostmark({ place, date }: KeepsakePostmarkInfo) {
  return (
    <span
      aria-hidden
      data-testid="keepsake-postmark"
      // The ring overlaps the sticker's foot: a soft paper halo keeps the words readable over a white die-cut edge in dark mode.
      className="pointer-events-none absolute bottom-0 right-1.5 z-10 flex h-[88px] w-[88px] -rotate-[8deg] flex-col items-center justify-center px-2 text-center [text-shadow:0_0_2px_hsl(var(--background)),0_0_4px_hsl(var(--background))] motion-reduce:rotate-0"
    >
      <DoodleCircle animate={false} strokeWidth={1.6} variant={2} className="text-primary/70" color="hsl(var(--primary) / 0.7)" />
      {/* Never clipped: the place wraps (city on its own line); only a very long name is shortened. */}
      {place && fitPlaceLabel(place, POSTMARK_RING_LABEL).lines.map((line, i) => (
        <span key={i} data-testid="postmark-place-line" className="block w-full break-words text-caption2 font-medium leading-[1.1] text-foreground/85">{line}</span>
      ))}
      <span className={cn('text-caption2 leading-none text-muted-foreground', place && 'mt-0.5')}>{date}</span>
    </span>
  );
}

/** A place longer than this is written a size smaller, so it fits in two lines of the polaroid foot. */
const LONG_CAPTION_CHARS = 24;

/**
 * The handwriting under a print, in ink on the paper (white in both themes), in
 * the print's wide foot. It wraps (never an ellipsis: owner, 2026-12-18) and a
 * long place is written a size smaller. Decorative (aria-hidden): the place it
 * names is also on the card as text.
 */
function PolaroidCaption({ text }: { text: string }) {
  return (
    <span
      aria-hidden
      data-testid="photo-caption"
      className={cn(
        'pointer-events-none block break-words px-0.5 pt-1 text-center font-caption leading-[1.1]',
        text.length > LONG_CAPTION_CHARS ? 'text-footnote' : 'text-subhead',
      )}
      style={{ color: PAPER_INK }}
    >
      {text}
    </span>
  );
}

/* Long-press (touch) or drag (mouse) one print onto another to swap them. A
   tap still opens the viewer; the delay keeps a scroll or a pane swipe free. */
const SWAP_TOUCH = { delay: 300, tolerance: 8 };
const SWAP_MOUSE = { distance: 8 };

interface PrintTileProps {
  id: string;
  index: number;
  photo: string;
  alt: string;
  className: string;
  caption?: string;
  overlay?: ReactNode;
  onOpen?: (index: number) => void;
  swappable: boolean;
  style?: CSSProperties;
}

/** One print of the collage. With `swappable`, it is both a drag handle and a drop target. */
function PrintTile({ id, index, photo, alt, className, caption, overlay, onOpen, swappable, style }: PrintTileProps) {
  const drag = useDraggable({ id, disabled: !swappable });
  const drop = useDroppable({ id, disabled: !swappable });
  const setRef = (el: HTMLElement | null) => { drag.setNodeRef(el); drop.setNodeRef(el); };
  const t = drag.transform;
  const target = drop.isOver && !drag.isDragging;
  return (
    <div
      ref={setRef}
      data-testid="photo-thumb"
      data-photo-index={index}
      data-main={index === 0 ? 'true' : undefined}
      data-captioned={caption ? 'true' : undefined}
      // Which way a die-cut print leans under `?paper=b|c` (index.css); nothing reads it otherwise.
      data-turn={index % 2 === 0 ? 'l' : 'r'}
      data-swap-target={target ? 'true' : undefined}
      style={t ? { ...style, transform: `translate3d(${t.x}px, ${t.y}px, 0)` } : style}
      className={cn(
        TILE,
        // A captioned print is the photo plus its foot; the foot grows with a second line, the photo gives way.
        caption && 'grid grid-rows-[minmax(0,1fr)_auto] pb-1.5',
        className,
        swappable && 'touch-manipulation select-none [-webkit-touch-callout:none]',
        drag.isDragging && 'z-30 scale-[1.04] shadow-lg motion-reduce:scale-100',
        target && 'ring-2 ring-primary/70',
      )}
      {...(swappable ? drag.listeners : {})}
    >
      <div className={PRINT}>
        <StorageImage
          src={photo}
          alt={alt}
          draggable={false}
          onClick={onOpen ? () => onOpen(index) : undefined}
          onContextMenu={swappable ? (e) => e.preventDefault() : undefined}
          className={IMG}
        />
        {overlay}
      </div>
      {caption && <PolaroidCaption text={caption} />}
    </div>
  );
}

/**
 * Photos as one polaroid-sized collage, cropped (object-cover), never upscaled
 * past its card: 1 = a single 4:5 print, 2 = side by side (second one dropped a
 * little), 3+ = one large with two small and a "+N" circle for the rest. The
 * first photo is the main (big) print; with `onReorder`, a long-press drag of
 * one print onto another swaps them.
 */
export function RecapPhotoCollage({ photos: given, alt, onOpen, className, kind = 'photo', postmark, caption, onReorder, fill = false, desk, accordion = false }: CollageProps) {
  // The new order shows at once; the saved one replaces it when it comes back.
  const [pending, setPending] = useState<string[] | null>(null);
  const givenKey = given.join('\n');
  useEffect(() => { setPending(null); }, [givenKey]);
  const photos = pending ?? given;
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: SWAP_MOUSE }), useSensor(TouchSensor, { activationConstraint: SWAP_TOUCH }));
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
  const swappable = !!onReorder && shown > 1;
  const ids = photoIds(photos);
  const onDragStart = () => { if (typeof navigator !== 'undefined') navigator.vibrate?.(10); };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!onReorder || !over || active.id === over.id) return;
    const next = swapPhotos(photos, ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
    if (next === photos) return;
    setPending(next);
    onReorder(next);
  };
  const tile = (i: number, cls: string, overlay?: ReactNode) => (
    <PrintTile key={ids[i]} id={ids[i]} index={i} photo={photos[i]} alt={alt} className={cls} caption={i === 0 ? note || undefined : undefined} overlay={overlay} onOpen={onOpen} swappable={swappable} />
  );
  if (accordion && photos.length > 1) {
    const n = Math.min(photos.length, ACCORDION_MAX);
    const rest = photos.length - n;
    return (
      <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={onDragStart} onDragEnd={onDragEnd}>
        <div data-testid="recap-collage" data-variant="accordion" className={cn('w-full min-w-0', className)}>
          {/* Scrolls sideways when the strip is wider than the column (the pane swipe leaves a scrolling strip alone). */}
          <div data-testid="recap-accordion" className="paper-accordion -mx-1 overflow-x-auto overflow-y-hidden px-1 py-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {/* Pleats share the column; past ~4–5 they keep a minimum width and the strip scrolls. */}
            <div className="paper-accordion-strip flex w-full">
              {photos.slice(0, n).map((_, i) => (
                // Every other pleat folds away from the light: the skew alternates, so the creases zigzag.
                <div key={ids[i]} data-pleat={i % 2 === 0 ? 'up' : 'down'} className="paper-pleat relative min-w-[80px] flex-1 lg:min-w-[76px]">
                  <PrintTile
                    id={ids[i]}
                    index={i}
                    photo={photos[i]}
                    alt={alt}
                    className="paper-pleat-panel aspect-[3/4] w-full !rounded-none p-0 px-[3px] py-[6px] !shadow-none"
                    onOpen={onOpen}
                    swappable={!!onReorder}
                  />
                  <span aria-hidden className="paper-pleat-shade pointer-events-none absolute inset-0" />
                </div>
              ))}
            </div>
          </div>
          {(note || rest > 0) && (
            <div className="mt-1 flex items-baseline gap-3 px-0.5">
              {note && <span aria-hidden data-testid="photo-caption" className="min-w-0 break-words font-caption text-subhead leading-tight text-muted-foreground">{note}</span>}
              {rest > 0 && (
                <button
                  type="button"
                  data-testid="recap-collage-more"
                  aria-label={`+${rest}`}
                  onClick={onOpen ? () => onOpen(n) : undefined}
                  className="ml-auto font-handwriting text-subhead tabular-nums text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  +{rest}
                </button>
              )}
            </div>
          )}
        </div>
      </DndContext>
    );
  }
  if (desk && photos.length > 1) {
    const n = Math.min(photos.length, DESK_GRID_MAX);
    const rest = photos.length - n;
    // The photos left over are written on the page in pencil, not a circle over a print.
    const moreMark = rest > 0 && (
      <button
        type="button"
        data-testid="recap-collage-more"
        aria-label={`+${rest}`}
        onClick={onOpen ? () => onOpen(n) : undefined}
        className="font-handwriting text-subhead tabular-nums text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        +{rest}
      </button>
    );
    // Every print the same size, in rows: 2 or 4 make two columns, 3, 5 and 6 make three.
    const cols = n === 2 || n === 4 ? 2 : 3;
    return (
      <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={onDragStart} onDragEnd={onDragEnd}>
        <div data-testid="recap-collage" data-variant="grid" className={cn('w-full', className)}>
          <div className={cn('grid w-full gap-2', cols === 2 ? 'grid-cols-2' : 'grid-cols-3')}>
            {photos.slice(0, n).map((_, i) => (
              <PrintTile
                key={ids[i]}
                id={ids[i]}
                index={i}
                photo={photos[i]}
                alt={alt}
                className="aspect-[4/5] w-full rotate-[var(--lean)] motion-reduce:rotate-0"
                style={{ '--lean': `${[-1, 0.8, -0.6, 1, -0.8, 0.6][i]}deg` } as CSSProperties}
                onOpen={onOpen}
                swappable={!!onReorder}
              />
            ))}
          </div>
          {/* The place is written under the prints (a caption on one print would make it taller than the rest). */}
          {(note || moreMark) && (
            <div className="mt-1.5 flex items-baseline gap-3 px-0.5">
              {note && <span aria-hidden data-testid="photo-caption" className="min-w-0 break-words font-caption text-subhead leading-tight text-muted-foreground">{note}</span>}
              {moreMark && <span className="ml-auto">{moreMark}</span>}
            </div>
          )}
        </div>
      </DndContext>
    );
  }
  return (
    <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={onDragStart} onDragEnd={onDragEnd}>
      <div data-testid="recap-collage" data-variant={variant} className={cn('w-full', className)}>
        {variant === 'single' && <div className="relative w-full">{tile(0, fill ? 'aspect-[4/3] w-full' : 'aspect-[4/5] w-full')}</div>}
        {variant === 'pair' && (
          <div className={cn('flex w-full items-start gap-2', /* Phone layout C fills its column (owner: no wide empty strip beside a stack). */ !fill && 'max-w-[300px] lg:max-w-[340px]')}>
            {tile(0, 'aspect-[4/5] w-[48%]')}
            {tile(1, 'mt-3.5 aspect-[4/5] w-[48%]')}
          </div>
        )}
        {variant === 'trio' && (
          <div className={cn('flex w-full items-start gap-2', !fill && 'max-w-[300px] lg:max-w-[340px]')}>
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
    </DndContext>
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
export function RecapMiniRun({ entries, onOpen, className, twoColumns = false, journal = false }: {
  entries: MiniEntry[]; onOpen: (id: string) => void; className?: string;
  /** Narrow side panels keep two to a row so titles wrap instead of cutting off. */ twoColumns?: boolean;
  /** Phone Day › Recap (layout C): each small entry is one diary line, not a paper card. */ journal?: boolean;
}) {
  if (journal) {
    return (
      <div data-testid="recap-mini-run" className="flex min-w-0 flex-col">
        {entries.map(entry => (
          <button
            key={entry.id}
            type="button"
            title={entry.label}
            aria-label={entry.label}
            onClick={() => onOpen(entry.id)}
            data-testid="recap-entry"
            data-look="written"
            data-layout="margin"
            className={cn('group relative block w-full min-w-0 text-left', JOURNAL_TITLES, entry.faded && 'opacity-70')}
          >
            <MarginLine
              entryId={entry.id}
              timeStr={entry.time}
              sticker={<RecapSticker kind={entry.sticker} color={entry.color} seed={entry.id} faded={entry.faded} size={STICKER_SIZE_MARGIN} />}
            >
              <span data-recap-title className="break-words text-foreground">{entry.title}</span>
              {entry.duration && <span className="ml-2 whitespace-nowrap font-handwriting text-footnote tabular-nums text-muted-foreground/70">{entry.duration}</span>}
            </MarginLine>
          </button>
        ))}
      </div>
    );
  }
  return (
    <div data-testid="recap-mini-run" className={cn('col-span-2 grid grid-cols-2 items-start gap-x-3 gap-y-3 px-0.5', !twoColumns && 'sm:grid-cols-3', className)}>
      {entries.map((entry, i) => <RecapMiniCard key={entry.id} entry={entry} index={i} onOpen={onOpen} />)}
    </div>
  );
}

/* ── Phone Day › Recap, layout C: prints step down the page, the rest is written as diary lines ── */

/** Titles inside a layout-C entry are written by hand (a class on the entry, so callers keep their markup). */
const JOURNAL_TITLES = '[&_[data-recap-title]]:font-handwriting [&_[data-recap-title]]:text-headline [&_[data-recap-title]]:font-normal [&_[data-recap-title]]:leading-snug [&_[data-recap-title]]:tracking-normal';
/** A status mark written beside the time: ink only, no pill behind it. */
const MARGIN_MARKS = '[&_[data-testid=recap-todo-status]]:bg-transparent [&_[data-testid=recap-todo-status]]:p-0';
/** Words that may sit near a print keep a soft halo in the page colour, so an edge never hides a letter. */
const HALO = '[text-shadow:0_0_4px_hsl(var(--background)),0_0_2px_hsl(var(--background))]';
const STICKER_SIZE_MARGIN = 36;

/** One hand-drawn vertical stroke between the margin time and the words. */
function MarginRule({ entryId }: { entryId: string }) {
  // Three slightly different wobbles, picked by id so the page does not repeat one stroke.
  const d = ['M2 0 C1.2 30 2.8 62 1.6 100', 'M1.6 0 C2.6 35 1 70 2.2 100', 'M2.2 0 C1.4 40 2.6 64 1.8 100'][tiltFor(entryId) > 0 ? 0 : tiltFor(entryId) < -1 ? 1 : 2];
  return (
    <svg aria-hidden data-testid="recap-margin-rule" viewBox="0 0 4 100" preserveAspectRatio="none" className="pointer-events-none absolute bottom-1 left-0 top-1 h-[calc(100%-0.5rem)] w-1 overflow-visible text-foreground/25" fill="none">
      <path d={d} stroke="currentColor" strokeWidth={1.2} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/**
 * The time (and any status mark) on its own small line, written right above the
 * entry's words. Owner (2026-12-17): no separate time column on the phone page.
 */
function TimeAbove({ timeStr, headerExtra }: { timeStr?: string; headerExtra?: ReactNode }) {
  if (!timeStr && !headerExtra) return null;
  return (
    <div data-testid="recap-time-row" className={cn('flex min-w-0 items-center gap-2 leading-none', MARGIN_MARKS)}>
      {timeStr && <span data-testid="recap-time" className="font-handwriting text-footnote tabular-nums text-muted-foreground/75">{timeStr}</span>}
      {headerExtra}
    </div>
  );
}

/**
 * A diary line: one hand-drawn rule, the time (and any status mark) on a small
 * line above the words, the sticker at the end of the line.
 */
function MarginLine({ entryId, timeStr, headerExtra, sticker, children }: { entryId: string; timeStr?: string; headerExtra?: ReactNode; sticker: ReactNode; children: ReactNode }) {
  return (
    <div data-testid="recap-words" className={cn('relative z-10 flex min-h-11 min-w-0 flex-col gap-1 py-1.5 pl-3 pr-11', HALO)}>
      <MarginRule entryId={entryId} />
      <TimeAbove timeStr={timeStr} headerExtra={headerExtra} />
      <div className="min-w-0 max-w-full">{children}</div>
      <span className="absolute right-0 top-0.5 z-20 flex">{sticker}</span>
    </div>
  );
}

interface JournalEntryProps {
  entryId: string;
  timeStr?: string;
  color: string;
  sticker: RecapStickerKind;
  fresh: boolean;
  onStickerClick?: () => void;
  stickerLabel?: string;
  headerExtra?: ReactNode;
  media?: ReactNode;
  mediaSide: 'left' | 'right';
  mediaStack: boolean;
  tape: boolean;
  /** Stacked prints take the column's full width (`StreamNode` `mediaFull`). */
  mediaFull?: boolean;
  children: ReactNode;
}

/**
 * Layout C of one Recap entry on a phone (chosen by the owner, 2026-12-17).
 * - With a print: the print takes its side of the page (sides alternate down
 *   the day, `planCascade`), leaning a degree or two (`cascadeTiltFor`, fixed
 *   per id), the sticker stuck on its inner top corner and the words written
 *   beside it. Several prints sit together under the words.
 * - Without: a diary line (`MarginLine`). No box, no fill.
 * Every entry writes its time on a small line right above its words; there is no time column.
 */
function JournalEntry({ entryId, timeStr, color, sticker, fresh, onStickerClick, stickerLabel, headerExtra, media, mediaSide, mediaStack, tape, mediaFull = false, children }: JournalEntryProps) {
  const art = (size: number) => <RecapSticker kind={sticker} color={color} seed={entryId} size={size} className={cn(fresh && 'doodle-pop')} />;
  const stickerEl = (cls: string, size: number) => onStickerClick ? (
    <button type="button" aria-label={stickerLabel} onClick={onStickerClick} className={cn('flex rounded p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', cls)}>{art(size)}</button>
  ) : (
    <span className={cn('flex', cls)}>{art(size)}</span>
  );
  const common = { 'data-testid': 'recap-entry', 'data-fresh': fresh ? 'true' : undefined, 'data-entry-id': entryId } as const;

  if (!media) {
    return (
      <div {...common} data-look="written" data-layout="margin" className={cn('group relative min-w-0 max-w-full', JOURNAL_TITLES)}>
        <MarginLine entryId={entryId} timeStr={timeStr} headerExtra={headerExtra} sticker={stickerEl('', STICKER_SIZE_MARGIN)}>{children}</MarginLine>
      </div>
    );
  }

  const full = mediaStack && mediaFull;
  const right = !full && mediaSide === 'right';
  // A print across the whole column leans half as far, so its corners stay inside the page.
  const tilt = cascadeTiltFor(entryId, mediaSide) / (full ? 2 : 1);
  // Tape on the outer corner, the sticker on the inner one (toward the page's middle), as in the mock.
  const print = (
    <div
      data-testid="recap-print"
      data-side={mediaSide}
      data-full={full ? 'true' : undefined}
      style={{ '--tilt': `${tilt}deg` } as CSSProperties}
      className={cn(
        'relative z-0 flex-shrink-0 rotate-[var(--tilt)] motion-reduce:rotate-0',
        // Calendar day page: the prints fill the column. Recap: a stack spans the column, less a
        // little room for its lean and sticker (overflow is clipped); a single print takes half.
        full ? 'w-full' : mediaStack ? 'mx-auto w-[calc(100%-1.5rem)]' : 'w-1/2 max-w-[220px]',
      )}
    >
      {tape && <WashiTape corner={right ? 'right' : 'left'} tilt={tapeTiltFor(entryId)} color={color} />}
      {media}
      {stickerEl(cn('absolute -top-3 z-20', right ? '-left-2 -rotate-[8deg]' : '-right-2 rotate-[8deg]'), STICKER_SIZE_MARGIN)}
    </div>
  );
  // The time sits on its own line above the words (never a column beside them).
  const words = (
    <div data-testid="recap-words" className={cn('relative z-10 flex min-w-0 flex-col gap-1', HALO, mediaStack ? 'px-1 pb-1' : cn('flex-1 self-center py-2', right ? 'pl-1' : 'pl-1 pr-1'))}>
      <TimeAbove timeStr={timeStr} headerExtra={headerExtra} />
      <div className="min-w-0">{children}</div>
    </div>
  );
  return (
    <div
      {...common}
      data-look="print"
      data-layout="cascade"
      className={cn('group relative flex min-w-0 max-w-full', JOURNAL_TITLES, mediaStack ? 'flex-col gap-3' : cn('items-start gap-3', right && 'flex-row-reverse'))}
    >
      {/* Several prints stacked: time and words first, the prints under them (owner, 2026-12-17). */}
      {mediaStack ? <>{words}{print}</> : <>{print}{words}</>}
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
export function StreamNode({ timeStr, color, isPlanOutline, fresh = false, stuck = false, entryId = '', textLength = 0, editing = false, wide = false, tape = false, cardIndex = 0, headerExtra, sticker = 'star', onStickerClick, stickerLabel, media, mediaSide = 'left', mediaStack = false, mediaBelow = false, collage = false, written, fullWidth = false, journal = false, mediaFull = false, mediaFill = false, children }: {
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
  /** Phone Day › Recap only: layout C (`JournalEntry`). Calendar and Profile leave it off and keep their look. */
  journal?: boolean;
  /** Layout C with `mediaStack`: the prints span the column under the words (phone Calendar day page). */
  mediaFull?: boolean;
  /** Wide Today Recap, several prints (`RecapPhotoCollage` `desk`): they fill the column and the words sit right under them. */
  mediaFill?: boolean;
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
      // Owner: the 180px dish looked awful. A sticker-sized dish (its own die-cut rim and lift shadow, no extra glow).
      'relative block aspect-square w-[min(30vw,120px)] flex-shrink-0 lg:w-[140px]',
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
  if (journal && !editing && !isPlanOutline) {
    return (
      <JournalEntry
        entryId={entryId}
        timeStr={timeStr}
        color={color}
        sticker={sticker}
        fresh={fresh}
        onStickerClick={onStickerClick}
        stickerLabel={stickerLabel}
        headerExtra={headerExtra}
        media={media}
        mediaSide={mediaSide}
        mediaStack={mediaStack}
        mediaFull={mediaFull}
        tape={tape}
      >
        {children}
      </JournalEntry>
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
        data-span={mediaFill || editing ? 'true' : undefined}
        // Wide Today: a set width, so the entry can sit at either side of its column (the page zigzags).
        className={cn('group min-w-0 max-w-full', mediaFill ? 'lg:w-full' : mediaBelow && 'lg:w-[272px]')}
      >
        <div className={cn('flex min-w-0 gap-3', /* Words right under their print (Today, wide): a small gap, not a band. */ mediaFill ? 'lg:gap-2' : mediaBelow ? 'lg:gap-3' : 'lg:gap-6', mediaStack ? 'flex-col lg:flex-row lg:items-center' : 'items-start lg:items-center', mediaBelow ? 'lg:flex-col lg:items-start' : mediaSide === 'right' && 'lg:flex-row-reverse')}>
          <div
            data-testid="recap-print"
            style={lean(tilt)}
            className={cn('relative min-w-0 flex-shrink-0 rotate-[var(--tilt)] motion-reduce:rotate-0', mediaFill ? 'lg:w-full lg:max-w-none' : mediaBelow ? 'lg:w-full lg:max-w-[260px]' : mediaStack ? 'lg:w-[300px]' : 'lg:w-[300px] lg:max-w-[300px]', mediaStack ? 'w-full max-w-[300px]' : 'w-[54%] max-w-[230px]')}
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
      data-span={editing || fullWidth ? 'true' : undefined}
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
