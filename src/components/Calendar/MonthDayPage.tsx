import { forwardRef, useState } from 'react';
import { format } from 'date-fns';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { DoodleFlag } from '@/components/doodles/DoodleFlag';
import { PhotoLightbox } from '@/components/PhotoLightbox';
import { RecapPhotoCollage, StreamNode, type KeepsakePostmarkInfo } from '@/components/views/today/RecapScrapbook';
import { MAX_TAPE_STRIPS, formatMinutes } from '@/components/views/today/recapLayout';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { pickRecapSticker } from '@/lib/recapSticker';
import { resolveWorkType } from '@/lib/workType';
import { DoodleSleepingCat } from '@/components/doodles';
import { formatShortDate } from '@/lib/timeFormat';
import type { CalendarType } from '@/lib/calendarType';

/** The entry's sticker; Deep / Admin entries (incl. the person's own override) wear the work one. */
function stickerFor(it: DayPageItem) {
  const workType = it.type === 'imported'
    ? undefined
    : resolveWorkType({ entity: it.type, id: it.id, title: it.label, text: it.label });
  return pickRecapSticker({ title: it.label, emoji: it.emoji || (it.type === 'imported' ? '📅' : undefined), workType });
}

/** One entry of the day: a moment, a scheduled task or an imported event, in the shape the page needs. */
export interface DayPageItem {
  id: string;
  label: string;
  color: string;
  type: 'moment' | 'todo' | 'imported';
  /** "HH:mm" when the item has a time. */
  timeLabel?: string;
  photos?: string[];
  /** A moment's notes (the text after the detail separator). */
  detail?: string;
  emoji?: string;
  /** Category word (study, work, ...) for the small doodle on the month wall. */
  category?: string;
  /** Minutes logged on a timer, when any. */
  durationMin?: number;
  /** A kept (special) moment. */
  pinned?: boolean;
  /** The place a photo moment was taken at, written under its print; left out when unnamed. */
  place?: string;
  /** A cut-out keepsake: its photo is drawn as a sticker with this postmark. */
  keepsake?: KeepsakePostmarkInfo;
}

interface MonthDayPageProps {
  date: Date;
  lang: string;
  /** In time order: timed items by time, untimed ones last. */
  items: DayPageItem[];
  /** Titles of the open deadlines due this day, written as handwritten lines. */
  dues?: string[];
  /** Timer time that day ("focused"), the same number Plan, Recap and Profile show. */
  focusedMin?: number;
  /** Which way the last day step went, for the page-turn animation. */
  slide?: 'left' | 'right';
  onPrev: () => void;
  onNext: () => void;
  onOpenItem: (item: DayPageItem) => void;
  onAddToDay: () => void;
  /**
   * `?calType` look. `classic` (default here): a "‹ Wed, Apr 8 ›" heading over the
   * day. `quiet` / `compact`: no heading or arrows on a phone (the grid already
   * marks the day; tap another day or swipe the day section), only the count as
   * a small caption; desktop gets one small muted date line with small arrows.
   */
  look?: CalendarType;
}

/**
 * Desktop: the day written as an agenda on the page. One line per entry (time in
 * muted tabular figures, a small mark in the entry's activity colour, the title),
 * a note or a place under it in muted ink, and a photo as a plain print under the
 * line. No box, fill, border or shadow; space alone separates lines (hairlines made it read as a ruled table).
 */
function DayAgenda({ items, zh, onOpenItem, onOpenPhotos }: {
  items: DayPageItem[];
  zh: boolean;
  onOpenItem: (item: DayPageItem) => void;
  onOpenPhotos: (item: DayPageItem, index: number) => void;
}) {
  return (
    <ul data-testid="month-day-agenda" className="min-w-0 pt-1">
      {items.map((it) => {
        const photos = it.photos ?? [];
        const duration = it.durationMin && it.durationMin > 0 ? formatMinutes(it.durationMin) : undefined;
        return (
          <li key={it.id} data-testid="month-day-line" className="min-w-0">
            <button
              type="button"
              onClick={() => onOpenItem(it)}
              className="flex min-h-11 w-full min-w-0 items-start gap-2.5 rounded-sm py-2.5 text-left transition-colors hover:bg-foreground/[0.03] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <span className="w-11 flex-shrink-0 pt-px text-footnote tabular-nums text-muted-foreground">{it.timeLabel ?? ''}</span>
              <span data-testid="month-day-line-dot" aria-hidden className="mt-[0.45rem] h-2 w-2 flex-shrink-0 rounded-full" style={{ backgroundColor: it.color }} />
              <span className="min-w-0 flex-1">
                <span className="block text-subhead leading-snug text-foreground">
                  {it.emoji && it.emoji !== it.label ? `${it.emoji} ` : ''}{it.label}
                  {duration && <span className="ml-2 text-footnote tabular-nums text-muted-foreground">{duration}</span>}
                </span>
                {it.detail && <span className="mt-0.5 line-clamp-3 block text-footnote leading-snug text-muted-foreground">{it.detail}</span>}
              </span>
            </button>
            {photos.length > 0 && (
              <RecapPhotoCollage
                className="mb-4 ml-[3.25rem] w-[min(220px,calc(100%-3.25rem))]"
                photos={photos}
                alt={it.keepsake
                  ? `${zh ? '收藏' : 'Keepsake'}: ${[it.label, it.keepsake.place, it.keepsake.date].filter(Boolean).join(', ')}`
                  : `${it.label} ${it.timeLabel ?? ''}`.trim()}
                onOpen={(i) => onOpenPhotos(it, i)}
                kind={it.keepsake ? 'sticker' : 'photo'}
                postmark={it.keepsake}
                caption={it.keepsake ? undefined : it.place}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The page for one picked day below / beside the month wall. On a phone it is
 * written like phone Recap: each entry's time, its words in handwriting, then its
 * prints across the column; on desktop an agenda (`DayAgenda`). Arrows to step to the previous or next day. Swipe is wired by the parent
 * through the forwarded ref.
 */
export const MonthDayPage = forwardRef<HTMLElement, MonthDayPageProps>(function MonthDayPage(
  { date, lang, items, dues = [], focusedMin = 0, slide, onPrev, onNext, onOpenItem, onAddToDay, look = 'classic' },
  ref,
) {
  const zh = lang === 'zh';
  const desktop = useIsDesktop();
  const [lightbox, setLightbox] = useState<{ photos: string[]; index: number; kind?: 'photo' | 'sticker' } | null>(null);
  const dateKey = format(date, 'yyyy-MM-dd');

  let tapeUsed = 0;

  const title = formatShortDate(date, lang);
  const count = items.length;
  const countLabel = (zh ? `${count} 条` : `${count} event${count === 1 ? '' : 's'}`)
    + (focusedMin > 0 ? ` · ${formatMinutes(focusedMin)} ${zh ? '专注' : 'focused'}` : '');
  const smallArrow = 'flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground';
  const arrow = 'flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground active:opacity-60';

  return (
    <section ref={ref} data-testid="month-day-page" data-date={dateKey} data-day-swipe className="min-w-0">
      {look === 'classic' ? (
      <div className="mb-2 flex items-center justify-between gap-1">
        <button type="button" onClick={onPrev} aria-label={zh ? '前一天' : 'Previous day'} className={arrow}>
          <ChevronLeft size={20} />
        </button>
        <div className="min-w-0 flex-1 text-center" aria-live="polite">
          <h2 data-testid="month-day-title" className="truncate font-display font-semibold text-headline text-foreground">{title}</h2>
          {count > 0 && <p className="text-caption text-muted-foreground">{countLabel}</p>}
        </div>
        <button type="button" onClick={onNext} aria-label={zh ? '后一天' : 'Next day'} className={arrow}>
          <ChevronRight size={20} />
        </button>
      </div>
      ) : desktop ? (
        // Desktop: one small muted line, small arrows for the mouse (arrow keys work too).
        <div className="mb-1 flex items-center gap-1">
          <p data-testid="month-day-title" aria-live="polite" className="min-w-0 flex-1 truncate text-footnote text-muted-foreground">
            <span className="text-foreground">{title}</span>{count > 0 && ` · ${countLabel}`}
          </p>
          <button type="button" onClick={onPrev} aria-label={zh ? '前一天' : 'Previous day'} className={smallArrow}>
            <ChevronLeft size={16} />
          </button>
          <button type="button" onClick={onNext} aria-label={zh ? '后一天' : 'Next day'} className={smallArrow}>
            <ChevronRight size={16} />
          </button>
        </div>
      ) : (
        // Phone: the grid already shows which day this is; no heading, no arrows.
        // The day's name stays for screen readers.
        <div className="mb-1" aria-live="polite">
          <h2 className="sr-only">{title}</h2>
          {count > 0 && <p data-testid="month-day-count" className="text-caption text-muted-foreground">{countLabel}</p>}
        </div>
      )}

      {dues.length > 0 && (
        <ul data-testid="month-day-dues" className="mb-2 space-y-0.5 px-1">
          {dues.map((t, i) => (
            <li key={`${i}-${t}`} className="flex items-center gap-1.5 font-handwriting text-subhead text-foreground/80">
              <DoodleFlag className="flex-shrink-0 text-foreground/70" />
              <span className="min-w-0 truncate">{zh ? `截止：${t}` : `Due: ${t}`}</span>
            </li>
          ))}
        </ul>
      )}

      <div key={dateKey} data-slide={slide} className="min-w-0">
        {count === 0 ? (
          <div data-testid="month-day-empty" className={`flex items-center justify-between gap-3 py-2${look === 'classic' ? ' border-t border-border/35' : ''}`}>
            <p className="flex min-w-0 items-center gap-2 text-footnote text-muted-foreground">
              <DoodleSleepingCat size={28} className="text-muted-foreground/80" />
              {zh ? '这一天还没有记录' : 'Nothing here yet'}
            </p>
            <button
              type="button"
              onClick={onAddToDay}
              className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-footnote font-medium text-primary transition-colors hover:bg-primary/10"
            >
              <Plus size={14} aria-hidden />
              {zh ? '添加' : 'Add'}
            </button>
          </div>
        ) : desktop ? (
          <DayAgenda
            items={items}
            zh={zh}
            onOpenItem={onOpenItem}
            onOpenPhotos={(it, index) => setLightbox({ photos: it.photos ?? [], index, kind: it.keepsake ? 'sticker' : 'photo' })}
          />
        ) : (
          // Phone: each entry written the way phone Recap writes it (layout C): the time, then the
          // words in handwriting, then any prints across the whole column (owner, 2026-12-18).
          <div data-testid="month-day-recap" className="flex min-w-0 flex-col gap-5 pt-2">
            {items.map((item) => {
              const photos = item.photos ?? [];
              const tape = photos.length > 0 && tapeUsed < MAX_TAPE_STRIPS;
              if (tape) tapeUsed += 1;
              const duration = item.durationMin && item.durationMin > 0 ? formatMinutes(item.durationMin) : undefined;
              return (
                <StreamNode
                  key={item.id}
                  journal
                  entryId={item.id}
                  textLength={item.label.length + (item.detail?.length ?? 0)}
                  tape={tape}
                  timeStr={item.timeLabel}
                  color={item.color}
                  sticker={stickerFor(item)}
                  media={photos.length > 0 ? (
                    <RecapPhotoCollage
                      className="w-full"
                      fill
                      photos={photos}
                      alt={item.keepsake
                        ? `${zh ? '收藏' : 'Keepsake'}: ${[item.label, item.keepsake.place, item.keepsake.date].filter(Boolean).join(', ')}`
                        : `${item.label} ${item.timeLabel ?? ''}`.trim()}
                      onOpen={(i) => setLightbox({ photos, index: i, kind: item.keepsake ? 'sticker' : 'photo' })}
                      kind={item.keepsake ? 'sticker' : 'photo'}
                      postmark={item.keepsake}
                      caption={item.keepsake ? undefined : item.place}
                    />
                  ) : undefined}
                  mediaStack
                  mediaFull
                >
                  {/* The tap area stretches over the time and the words (the entry's 44px+ block), not the print. */}
                  <button
                    type="button"
                    onClick={() => onOpenItem(item)}
                    className="block w-full min-w-0 text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-sm focus-visible:after:ring-1 focus-visible:after:ring-ring"
                  >
                    <span data-recap-title className="break-words text-foreground">{item.label}</span>
                    {duration && <span className="ml-2 whitespace-nowrap font-handwriting text-footnote tabular-nums text-muted-foreground/70">{duration}</span>}
                    {item.detail && <span className="mt-1 block whitespace-pre-line break-words font-serif text-subhead leading-relaxed text-muted-foreground">{item.detail}</span>}
                  </button>
                </StreamNode>
              );
            })}
          </div>
        )}
      </div>

      {lightbox && (
        <PhotoLightbox
          photos={lightbox.photos}
          index={lightbox.index}
          kind={lightbox.kind}
          onIndexChange={(index) => setLightbox({ ...lightbox, index })}
          onClose={() => setLightbox(null)}
          closeLabel={zh ? '关闭' : 'Close'}
          className="z-[60]"
        />
      )}
    </section>
  );
});
