import { forwardRef, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { DoodleFlag } from '@/components/doodles/DoodleFlag';
import { PhotoLightbox } from '@/components/PhotoLightbox';
import { RecapHourRuler, RecapMiniRun, RecapPhotoCollage, StreamNode, type KeepsakePostmarkInfo, type MiniEntry } from '@/components/views/today/RecapScrapbook';
import { MAX_TAPE_STRIPS, formatMinutes, planRecapBlocks, rulerHours, type RecapLayoutInput } from '@/components/views/today/recapLayout';
import { cn } from '@/lib/utils';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { pickRecapSticker } from '@/lib/recapSticker';
import { resolveWorkType } from '@/lib/workType';
import { DoodleSleepingCat } from '@/components/doodles';
import { formatShortDate } from '@/lib/timeFormat';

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
  /** A kept (special) moment always earns a card. */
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
}

const hourOf = (time?: string) => (time ? Number(time.slice(0, 2)) : NaN);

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
                className="mb-3 ml-[3.25rem] w-auto max-w-[120px]"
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
 * The page for one picked day below / beside the month wall: the same journal
 * layout as Today's Recap (paper cards for the entries that matter, photo
 * collages, small hand-drawn mini cards for the rest, an hour ruler in the margin),
 * with arrows to step to the previous or next day. Swipe is wired by the parent
 * through the forwarded ref.
 */
export const MonthDayPage = forwardRef<HTMLElement, MonthDayPageProps>(function MonthDayPage(
  { date, lang, items, dues = [], focusedMin = 0, slide, onPrev, onNext, onOpenItem, onAddToDay },
  ref,
) {
  const zh = lang === 'zh';
  const desktop = useIsDesktop();
  const [lightbox, setLightbox] = useState<{ photos: string[]; index: number; kind?: 'photo' | 'sticker' } | null>(null);
  const dateKey = format(date, 'yyyy-MM-dd');

  const blocks = useMemo(() => {
    const inputs: RecapLayoutInput[] = items.map((it) => ({
      id: it.id,
      photoCount: it.photos?.length ?? 0,
      durationMin: it.durationMin ?? 0,
      hasNote: !!it.detail?.trim(),
      pinned: it.pinned,
      textLength: it.label.length + (it.detail?.length ?? 0),
    }));
    return planRecapBlocks(inputs);
  }, [items]);

  const hours = items.map((it) => hourOf(it.timeLabel)).filter((h) => Number.isFinite(h));
  const ruler = hours.length > 0 ? rulerHours(Math.min(...hours), Math.max(...hours)) : [];
  let tapeUsed = 0;
  let cardCounter = 0;

  const title = formatShortDate(date, lang);
  const count = items.length;
  const countLabel = (zh ? `${count} 条` : `${count} event${count === 1 ? '' : 's'}`)
    + (focusedMin > 0 ? ` · ${formatMinutes(focusedMin)} ${zh ? '专注' : 'focused'}` : '');
  const arrow = 'flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground active:opacity-60';

  return (
    <section ref={ref} data-testid="month-day-page" data-date={dateKey} data-day-swipe className="min-w-0">
      <div className="mb-2 flex items-center justify-between gap-1">
        <button type="button" onClick={onPrev} aria-label={zh ? '前一天' : 'Previous day'} className={arrow}>
          <ChevronLeft size={20} />
        </button>
        <div className="min-w-0 flex-1 text-center" aria-live="polite">
          <h2 data-testid="month-day-title" className="truncate font-display font-semibold text-title3 text-foreground">{title}</h2>
          {count > 0 && <p className="text-caption text-muted-foreground">{countLabel}</p>}
        </div>
        <button type="button" onClick={onNext} aria-label={zh ? '后一天' : 'Next day'} className={arrow}>
          <ChevronRight size={20} />
        </button>
      </div>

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
          <div data-testid="month-day-empty" className="flex items-center justify-between gap-3 border-t border-border/35 py-2">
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
          <div className="flex items-stretch gap-1">
            {ruler.length > 0 && <RecapHourRuler hours={ruler} />}
            <div data-testid="month-day-recap" className="grid min-w-0 flex-1 grid-cols-2 items-start gap-x-3 gap-y-4 pt-2">
              {blocks.map((block) => {
                if (block.kind === 'mini') {
                  const entries: MiniEntry[] = block.indices.map((i) => {
                    const it = items[i];
                    return {
                      id: it.id,
                      sticker: stickerFor(it),
                      color: it.color,
                      title: it.label,
                      time: it.timeLabel,
                      duration: it.durationMin && it.durationMin > 0 ? formatMinutes(it.durationMin) : undefined,
                      label: `${it.timeLabel ?? ''} ${it.label}`.trim(),
                    };
                  });
                  return (
                    <RecapMiniRun
                      key={`mini-${entries[0].id}`}
                      entries={entries}
                      twoColumns
                      onOpen={(id) => { const it = items.find((x) => x.id === id); if (it) onOpenItem(it); }}
                    />
                  );
                }
                const item = items[block.index];
                const photos = item.photos ?? [];
                const tape = photos.length > 0 && tapeUsed < MAX_TAPE_STRIPS;
                if (tape) tapeUsed += 1;
                const cardIndex = cardCounter++;
                const caption = (
                  <button type="button" onClick={() => onOpenItem(item)} className="block min-h-11 min-w-0 flex-1 text-left">
                    <span className="block text-subhead font-medium leading-snug text-foreground">
                      {item.emoji && item.emoji !== item.label ? `${item.emoji} ` : ''}{item.label}
                    </span>
                    {item.detail && <span className="mt-0.5 line-clamp-3 block text-footnote leading-snug text-muted-foreground">{item.detail}</span>}
                  </button>
                );
                return (
                  <StreamNode
                    key={`card-${item.id}`}
                    entryId={item.id}
                    textLength={item.label.length + (item.detail?.length ?? 0)}
                    wide={block.wide}
                    written={photos.length > 0 ? false : undefined}
                    tape={tape}
                    cardIndex={cardIndex}
                    timeStr={item.timeLabel}
                    color={item.color}
                    sticker={stickerFor(item)}
                  >
                    <div className={cn('flex min-w-0 gap-2.5', photos.length > 1 ? 'flex-col' : 'items-start')}>
                      {caption}
                      {photos.length > 0 && (
                        <RecapPhotoCollage
                          className={photos.length === 1 ? cn('w-[38%] max-w-[200px] flex-shrink-0', cardIndex % 2 === 1 ? 'order-last' : 'order-first') : 'order-first'}
                          photos={photos}
                          alt={item.keepsake
                            ? `${zh ? '收藏' : 'Keepsake'}: ${[item.label, item.keepsake.place, item.keepsake.date].filter(Boolean).join(', ')}`
                            : `${item.label} ${item.timeLabel ?? ''}`.trim()}
                          onOpen={(i) => setLightbox({ photos, index: i, kind: item.keepsake ? 'sticker' : 'photo' })}
                          kind={item.keepsake ? 'sticker' : 'photo'}
                          postmark={item.keepsake}
                          caption={item.keepsake ? undefined : item.place}
                        />
                      )}
                    </div>
                  </StreamNode>
                );
              })}
            </div>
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
