import { useMemo, useState, type ReactNode } from 'react';
import { StorageImage } from '@/components/StorageImage';
import { PhotoLightbox } from '@/components/PhotoLightbox';
import { cn } from '@/lib/utils';
import {
  MONTH_GROUP_MIN_DAYS,
  formatMonthHeading,
  formatVisitDay,
  formatVisitSpan,
  groupVisitDays,
  groupVisitMonths,
  type PlaceVisitLike,
  type VisitDay,
} from '@/lib/placeVisitDays';

/**
 * Photos shown before "See all": two rows at every width (3 a row on a phone,
 * 4 on a tablet, 6 wide), so the visits stay in view under them.
 */
export const PLACE_PHOTO_PREVIEW = { phone: 6, tablet: 8, wide: 12 } as const;
const previewClass = (i: number) => (i >= PLACE_PHOTO_PREVIEW.tablet ? 'hidden lg:block' : i >= PLACE_PHOTO_PREVIEW.phone ? 'hidden sm:block' : '');
/** "See all" only at the widths where photos are left out. */
const seeAllClass = (n: number) => (n <= PLACE_PHOTO_PREVIEW.tablet ? 'sm:hidden' : n <= PLACE_PHOTO_PREVIEW.wide ? 'lg:hidden' : '');

/**
 * A place's page, photography first (owner, 2026-12-28: the old page was a
 * "流水账" of boxed visits, each with its own "View that day ›"): the name and
 * one muted line, one even photo grid, then one quiet row per day. The whole
 * row opens that day; a photo opens full screen with "Open that day" under it.
 */
export function PlacePageBody({
  name,
  visitCount,
  visits,
  extraPhotos = [],
  lang,
  visitsWord,
  titleOf,
  onOpenDate,
  map,
}: {
  name: string;
  visitCount: number;
  visits: readonly PlaceVisitLike[];
  /** Photos saved on the place but not on any visit. */
  extraPhotos?: string[];
  lang: string;
  visitsWord: (n: number) => string;
  /** Short title of a moment's text (no raw markers). */
  titleOf: (text: string) => string;
  onOpenDate?: (date: string) => void;
  /** The small map, shown under the visits (or under the header when there are no photos). */
  map?: ReactNode;
}) {
  const zh = lang === 'zh';
  const days = useMemo(() => groupVisitDays(visits, titleOf), [visits, titleOf]);
  // Newest first; each photo remembers the day it was taken on.
  const photos = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ src: string; date: string }> = [];
    for (const day of days) for (const src of day.photos) if (!seen.has(src)) { seen.add(src); list.push({ src, date: day.date }); }
    for (const src of extraPhotos) if (!seen.has(src)) { seen.add(src); list.push({ src, date: '' }); }
    return list;
  }, [days, extraPhotos]);
  const [showAll, setShowAll] = useState(false);
  const [viewer, setViewer] = useState<number | null>(null);
  const dated = days.filter((d) => d.date).map((d) => d.date);
  const span = formatVisitSpan(dated[dated.length - 1] ?? null, dated[0] ?? null, lang);
  const byMonth = days.length >= MONTH_GROUP_MIN_DAYS;
  const months = byMonth ? groupVisitMonths(days) : [{ key: '', days }];
  const shown = showAll ? photos : photos.slice(0, PLACE_PHOTO_PREVIEW.wide);
  const viewerPhoto = viewer != null ? photos[viewer] : null;

  const renderDay = (day: VisitDay) => {
    const label = formatVisitDay(day.date, lang, { underMonth: byMonth });
    const text = day.titles.length > 0
      ? day.titles.join(' · ')
      : day.photos.length > 0
        ? (zh ? `${day.photos.length} 张照片` : `${day.photos.length} ${day.photos.length === 1 ? 'photo' : 'photos'}`)
        : (zh ? '到访' : 'Visited');
    const body = (
      <>
        <span className={cn('flex-shrink-0 tabular-nums text-footnote text-muted-foreground', byMonth ? 'w-6' : 'w-[4.5rem]')}>{label}</span>
        <span className={cn('min-w-0 flex-1 text-subhead', day.titles.length > 0 ? 'text-foreground/90' : 'text-muted-foreground')}>{text}</span>
      </>
    );
    const canOpen = !!onOpenDate && !!day.date;
    return (
      <li key={day.date || 'undated'}>
        {canOpen ? (
          <button
            type="button"
            data-testid="place-visit-row"
            onClick={() => onOpenDate!(day.date)}
            className="-mx-2 flex w-[calc(100%+1rem)] items-baseline gap-3 rounded-md px-2 py-2 text-left transition-colors [@media(hover:hover)]:hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            {body}
          </button>
        ) : (
          <div data-testid="place-visit-row" className="flex items-baseline gap-3 py-2">{body}</div>
        )}
      </li>
    );
  };

  return (
    <div className="mx-auto max-w-2xl px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-2">
      <header className="mb-4">
        <h2 data-testid="place-page-title" className="font-serif text-title3 text-foreground">{name}</h2>
        <p data-testid="place-page-meta" className="mt-0.5 text-footnote text-muted-foreground">
          {visitsWord(visitCount)}
          {span && ` · ${span}`}
        </p>
      </header>

      {photos.length === 0 && map && <div className="mb-5">{map}</div>}

      {photos.length > 0 && (
        <section aria-label={zh ? '照片' : 'Photos'} className="mb-5">
          <div data-testid="place-photo-grid" className="grid grid-cols-3 gap-0.5 overflow-hidden rounded-md sm:grid-cols-4 lg:grid-cols-6">
            {shown.map((photo, i) => (
              <button
                key={photo.src}
                type="button"
                onClick={() => setViewer(i)}
                aria-label={zh ? '查看照片' : 'View photo'}
                className={cn('aspect-square overflow-hidden bg-muted/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/60', !showAll && previewClass(i))}
              >
                <StorageImage src={photo.src} alt="" className="h-full w-full object-cover" loading="lazy" />
              </button>
            ))}
          </div>
          {photos.length > PLACE_PHOTO_PREVIEW.phone && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className={cn('mt-1 min-h-11 text-footnote text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40', !showAll && seeAllClass(photos.length))}
            >
              {showAll
                ? (zh ? '收起' : 'Show fewer')
                : (zh ? `全部 ${photos.length} 张照片` : `See all ${photos.length} photos`)}
            </button>
          )}
        </section>
      )}

      {days.length > 0 && (
        <section aria-label={zh ? '到访' : 'Visits'} data-testid="place-visits">
          {months.map((month) => (
            <div key={month.key || 'all'} className={cn(byMonth && 'mb-2')}>
              {byMonth && (
                <h3 className="pt-2 text-footnote font-medium text-muted-foreground">{formatMonthHeading(month.key, lang)}</h3>
              )}
              <ul>{month.days.map(renderDay)}</ul>
            </div>
          ))}
        </section>
      )}

      {photos.length > 0 && map && <div className="mt-5">{map}</div>}

      {viewerPhoto && (
        <PhotoLightbox
          photos={photos.map((p) => p.src)}
          index={viewer!}
          onIndexChange={setViewer}
          onClose={() => setViewer(null)}
          closeLabel={zh ? '关闭' : 'Close'}
          action={onOpenDate && viewerPhoto.date
            ? { label: zh ? '打开这一天' : 'Open that day', onClick: () => { const d = viewerPhoto.date; setViewer(null); onOpenDate(d); }, testId: 'place-photo-open-day' }
            : undefined}
        />
      )}
    </div>
  );
}
