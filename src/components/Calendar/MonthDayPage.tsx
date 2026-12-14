import { forwardRef, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { PhotoLightbox } from '@/components/PhotoLightbox';
import { RecapCompactRun, RecapHourRuler, RecapPhotoCollage, StreamNode, type CompactEntry } from '@/components/views/today/RecapScrapbook';
import { MAX_TAPE_STRIPS, formatMinutes, planRecapBlocks, rulerHours, type RecapLayoutInput } from '@/components/views/today/recapLayout';
import { cn } from '@/lib/utils';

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
  /** Minutes logged on a timer, when any. */
  durationMin?: number;
  /** A kept (special) moment always earns a card. */
  pinned?: boolean;
}

interface MonthDayPageProps {
  date: Date;
  lang: string;
  /** In time order: timed items by time, untimed ones last. */
  items: DayPageItem[];
  /** Which way the last day step went, for the page-turn animation. */
  slide?: 'left' | 'right';
  onPrev: () => void;
  onNext: () => void;
  onOpenItem: (item: DayPageItem) => void;
  onAddToDay: () => void;
}

const hourOf = (time?: string) => (time ? Number(time.slice(0, 2)) : NaN);

/**
 * The page for one picked day below / beside the month wall: the same journal
 * layout as Today's Recap (paper cards for the entries that matter, photo
 * collages, one folded line for the small rest, an hour ruler in the margin),
 * with arrows to step to the previous or next day. Swipe is wired by the parent
 * through the forwarded ref.
 */
export const MonthDayPage = forwardRef<HTMLElement, MonthDayPageProps>(function MonthDayPage(
  { date, lang, items, slide, onPrev, onNext, onOpenItem, onAddToDay },
  ref,
) {
  const zh = lang === 'zh';
  const [lightbox, setLightbox] = useState<{ photos: string[]; index: number } | null>(null);
  const [liftedIds, setLiftedIds] = useState<ReadonlySet<string>>(new Set());
  const [compactOpen, setCompactOpen] = useState(false);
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
    return planRecapBlocks(inputs, liftedIds);
  }, [items, liftedIds]);

  const hours = items.map((it) => hourOf(it.timeLabel)).filter((h) => Number.isFinite(h));
  const ruler = hours.length > 0 ? rulerHours(Math.min(...hours), Math.max(...hours)) : [];
  let tapeUsed = 0;
  let cardCounter = 0;

  const title = zh ? format(date, 'M月d日') : format(date, 'EEEE, MMM d');
  const count = items.length;
  const countLabel = count === 0
    ? (zh ? '这一天还没有记录' : 'No events')
    : zh ? `${count} 条` : `${count} event${count === 1 ? '' : 's'}`;
  const arrow = 'flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground active:opacity-60';

  return (
    <section ref={ref} data-testid="month-day-page" data-date={dateKey} data-day-swipe className="min-w-0">
      <div className="mb-2 flex items-center justify-between gap-1">
        <button type="button" onClick={onPrev} aria-label={zh ? '前一天' : 'Previous day'} className={arrow}>
          <ChevronLeft size={20} />
        </button>
        <div className="min-w-0 flex-1 text-center" aria-live="polite">
          <h2 data-testid="month-day-title" className="truncate text-headline text-foreground">{title}</h2>
          <p className="text-footnote text-muted-foreground/70">{countLabel}</p>
        </div>
        <button type="button" onClick={onNext} aria-label={zh ? '后一天' : 'Next day'} className={arrow}>
          <ChevronRight size={20} />
        </button>
      </div>

      <div key={dateKey} data-slide={slide} className="min-w-0">
        {count === 0 ? (
          <button
            type="button"
            onClick={onAddToDay}
            className="flex w-full flex-col items-center gap-2 rounded-2xl border border-dashed border-border/45 bg-secondary/20 px-4 py-8 text-center text-muted-foreground/70 transition-colors hover:bg-secondary/35"
          >
            <CalendarDays size={18} className="opacity-60" />
            <span className="text-footnote">{zh ? '点这里添加一条记录' : 'Tap to add something'}</span>
          </button>
        ) : (
          <div className="flex items-stretch gap-1">
            {ruler.length > 0 && <RecapHourRuler hours={ruler} />}
            <div data-testid="month-day-recap" className="grid min-w-0 flex-1 grid-cols-2 items-start gap-x-3 gap-y-4 pt-2">
              {blocks.map((block) => {
                if (block.kind === 'compact') {
                  const entries: CompactEntry[] = block.indices.map((i) => {
                    const it = items[i];
                    const meta = it.durationMin && it.durationMin > 0 ? formatMinutes(it.durationMin) : (it.timeLabel ?? '');
                    return {
                      id: it.id,
                      emoji: it.emoji || (it.type === 'imported' ? '📅' : undefined),
                      title: it.label,
                      meta,
                      label: `${it.timeLabel ?? ''} ${it.label}`.trim(),
                    };
                  });
                  return (
                    <RecapCompactRun
                      key={`compact-${entries[0].id}`}
                      entries={entries}
                      expanded={compactOpen}
                      onToggle={() => setCompactOpen((v) => !v)}
                      onOpen={(id) => setLiftedIds((prev) => new Set(prev).add(id))}
                      moreLabel={zh ? '+{n} 条' : '+{n} more'}
                      lessLabel={zh ? '收起' : 'Less'}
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
                    tape={tape}
                    cardIndex={cardIndex}
                    timeStr={item.timeLabel}
                    color={item.color}
                    nodeVariant={cardIndex}
                    nodeIndex={cardIndex}
                  >
                    <div className={cn('flex min-w-0 gap-2.5', photos.length > 1 ? 'flex-col' : 'items-start')}>
                      {caption}
                      {photos.length > 0 && (
                        <RecapPhotoCollage
                          className={photos.length === 1 ? cn('w-[38%] max-w-[200px] flex-shrink-0', cardIndex % 2 === 1 ? 'order-last' : 'order-first') : 'order-first'}
                          photos={photos}
                          alt={`${item.label} ${item.timeLabel ?? ''}`.trim()}
                          onOpen={(i) => setLightbox({ photos, index: i })}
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
          onIndexChange={(index) => setLightbox({ ...lightbox, index })}
          onClose={() => setLightbox(null)}
          closeLabel={zh ? '关闭' : 'Close'}
          className="z-[60]"
        />
      )}
    </section>
  );
});
