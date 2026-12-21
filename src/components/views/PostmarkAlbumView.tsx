import { useId, useMemo, useState } from 'react';
import { parseISO } from 'date-fns';
import { DoodleStamp, DoodleSticker } from '@/components/DoodleIcons';
import { DoodleX } from '@/components/DoodleCircle';
import { SheetHeader } from '@/components/sheet/SheetShell';
import { TravelStampsSection } from '@/components/views/TravelStampsSection';
import { useTravelStamps } from '@/hooks/useTravelStamps';
import { getAlbumBack, type AlbumBack } from '@/lib/albumLayout';
import type { CityWithPlaces } from '@/hooks/usePlaces';
import type { KeepsakePostmarkInfo } from '@/components/views/today/RecapScrapbook';
import { keepsakePostmarkFor } from '@/components/views/today/keepsakePostmark';
import { useDateLocale } from '@/hooks/useDateLocale';
import { useLanguage } from '@/hooks/useLanguage';
import { isKeepsakeMoment } from '@/lib/momentTags';
import { fitPlaceLabel, POSTMARK_ARC_FONT, POSTMARK_ARC_LABEL } from '@/lib/placeLabel';
import type { Moment } from '@/types';

export type KeepsakeEntry = { id: string; day: string; mark: KeepsakePostmarkInfo };
type Entry = KeepsakeEntry;
type Month = { key: string; entries: Entry[] };

/** A stamp sits a little crooked, the same way each time: -8 .. 8 degrees, never flat. */
export function postmarkTiltFor(id: string): number {
  let h = 5381;
  for (let i = 0; i < id.length; i++) h = (h * 33 + id.charCodeAt(i)) >>> 0;
  const steps = (h % 7) - 3;
  return (steps === 0 ? 2 : steps) * 2.5;
}

/** Every keepsake moment as a postmark entry, newest first. Shared by the album and Profile's Collection row. */
export function buildKeepsakeEntries(
  moments: Moment[],
  lang: string,
  formatDate: (date: Date, formatStr: string) => string,
): KeepsakeEntry[] {
  return moments
    .filter((m) => isKeepsakeMoment(m.tags))
    .sort((a, b) => (a.date === b.date ? (b.createdAt ?? '').localeCompare(a.createdAt ?? '') : b.date.localeCompare(a.date)))
    .flatMap((m) => {
      const mark = keepsakePostmarkFor(m, lang, formatDate);
      return mark ? [{ id: m.id, day: m.date.slice(0, 10), mark }] : [];
    });
}

/**
 * One inked postmark: a double ring, the place curved along the top, its city
 * (or the rest of a long name) curved along the bottom, and the date in the
 * middle. A name steps down in size before it wraps to the bottom arc; only a
 * very long one is shortened (see `fitPlaceLabel`). Drawn in the app's accent
 * ink, slightly rotated. Decorative: the button around it carries the words.
 */
export function PostmarkStamp({ place, date, tilt }: KeepsakePostmarkInfo & { tilt: number }) {
  const arc = useId();
  const fit = place ? fitPlaceLabel(place, POSTMARK_ARC_LABEL) : null;
  const [top, bottom] = fit?.lines ?? [];
  const fontSize = POSTMARK_ARC_FONT[fit?.step ?? 0];
  return (
    <svg
      aria-hidden
      data-testid="postmark-stamp"
      viewBox="0 0 100 100"
      className="aspect-square w-full max-w-[120px] overflow-visible text-primary motion-reduce:!rotate-0"
      style={{ transform: `rotate(${tilt}deg)` }}
      fill="none"
    >
      <circle cx="50" cy="50" r="47" stroke="currentColor" strokeWidth="2" strokeOpacity="0.85" />
      <circle cx="50" cy="50" r="41" stroke="currentColor" strokeWidth="0.9" strokeOpacity="0.75" strokeDasharray="none" />
      {top && (
        <>
          <path id={`${arc}-top`} d="M 17 50 A 33 33 0 0 1 83 50" />
          <text fill="hsl(var(--foreground))" fillOpacity="0.9" fontSize={fontSize} fontWeight="600" textAnchor="middle" className="font-serif">
            <textPath href={`#${arc}-top`} startOffset="50%">{top}</textPath>
          </text>
        </>
      )}
      {bottom && (
        <>
          {/* Left to right under the centre, so the letters stand upright inside the ring. */}
          <path id={`${arc}-bottom`} d="M 14 50 A 36 36 0 0 0 86 50" />
          <text fill="hsl(var(--foreground))" fillOpacity="0.9" fontSize={fontSize} fontWeight="600" textAnchor="middle" className="font-serif">
            <textPath href={`#${arc}-bottom`} startOffset="50%">{bottom}</textPath>
          </text>
        </>
      )}
      <text x="50" y={bottom ? 58 : top ? 71 : 56} fill="hsl(var(--foreground))" fillOpacity="0.85" fontSize="11.5" textAnchor="middle" className="font-serif">{date}</text>
    </svg>
  );
}

/**
 * The way back to the Map from the travel album, per `?albumBack=` (owner,
 * 2026-12-21: no pointed "‹ Map" arrow). It floats over the top of the page
 * and stays there while you scroll; no bar, no title. Browser Back and the
 * phone's edge swipe close the album in every variant (useBackToClose in Index).
 */
function AlbumBackControl({ variant, onClose }: { variant: AlbumBack; onClose: () => void }) {
  const { t } = useLanguage();
  const label = t('travel.backToMap');
  if (variant === 'word') {
    return (
      <div className="pointer-events-none sticky top-0 z-20 -mb-11 mx-auto flex h-11 w-full max-w-[420px] items-center px-3 sm:max-w-[560px] lg:max-w-[720px]">
        <button
          type="button"
          data-testid="album-back"
          data-variant="word"
          onClick={onClose}
          aria-label={label}
          className="pointer-events-auto flex min-h-11 items-center rounded-full bg-background px-2 font-handwriting text-callout text-primary transition-opacity active:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t('nav.places')}
        </button>
      </div>
    );
  }
  if (variant === 'gesture') {
    return (
      <button
        type="button"
        data-testid="album-back"
        data-variant="gesture"
        onClick={onClose}
        className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:left-3 focus-visible:top-2 focus-visible:z-20 focus-visible:min-h-11 focus-visible:rounded-lg focus-visible:bg-background focus-visible:px-3 focus-visible:text-subhead focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {label}
      </button>
    );
  }
  return (
    <div className="pointer-events-none sticky top-0 z-20 -mb-11 mx-auto flex h-11 w-full max-w-[420px] items-center justify-end px-2 sm:max-w-[560px] lg:max-w-[720px]">
      <button
        type="button"
        data-testid="album-back"
        data-variant="close"
        onClick={onClose}
        aria-label={label}
        className="pointer-events-auto flex h-9 w-9 items-center justify-center rounded-full bg-background text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <DoodleX className="h-4 w-4" />
      </button>
    </div>
  );
}

/**
 * The postmark album: one stamp (place and date) for every keepsake you have cut
 * out, newest first, on a page of dot paper, grouped by month. Built only from the
 * moments the app already holds: no photo is shown or fetched here, and nothing new
 * is queried. Tapping a stamp opens that day on Today.
 */
export function PostmarkAlbumView({ moments, onOpenDate, onMakeSticker, cities, momentFallback, onOpenCity, onClose, initialTab = 'keepsakes', lockTab = false }: {
  moments: Moment[];
  onOpenDate: (day: string) => void;
  onMakeSticker?: () => void;
  /** Saved cities (with visits) for the Travel tab. */
  cities?: CityWithPlaces[];
  /** Build the Travel tab from moment locations when there are no saved cities (public demo). */
  momentFallback?: boolean;
  /** Tapping a city stamp: open that city on the Map. */
  onOpenCity?: (cityId: string, center?: { name: string; lat: number; lng: number }) => void;
  /** The travel album (the Map's) draws its own way back instead of a title bar; see AlbumBackControl. */
  onClose?: () => void;
  initialTab?: 'keepsakes' | 'travel';
  /** Show only `initialTab` and no tab switcher: Profile's Collection is keepsakes only, the Map's stamps are travel only. */
  lockTab?: boolean;
}) {
  const { lang, t } = useLanguage();
  const [tab, setTab] = useState<'keepsakes' | 'travel'>(initialTab);
  const stamps = useTravelStamps(cities, moments, momentFallback);
  const albumBack = useMemo(() => getAlbumBack(), []);
  // The Map's travel album has no title: the stamps say what the page is (owner, 2026-12-21).
  const travelOnly = lockTab && tab === 'travel';
  const { formatDate } = useDateLocale();
  const entries = useMemo(
    () => buildKeepsakeEntries(moments, lang, formatDate),
    [moments, lang, formatDate],
  );
  const months = useMemo<Month[]>(() => {
    const out: Month[] = [];
    for (const e of entries) {
      const key = e.day.slice(0, 7);
      const last = out[out.length - 1];
      if (last && last.key === key) last.entries.push(e);
      else out.push({ key, entries: [e] });
    }
    return out;
  }, [entries]);
  return (
    <div className="relative flex h-full flex-col" data-testid="postmark-album">
      {travelOnly && onClose && <AlbumBackControl variant={albumBack} onClose={onClose} />}
      {!travelOnly && <SheetHeader
        title={lockTab ? t(tab === 'keepsakes' ? 'collection.title' : 'travel.title') : t('postmarks.title')}
        subtitle={tab === 'keepsakes' && entries.length > 0 ? t('postmarks.count').replace('{n}', String(entries.length)) : undefined}
      />}
      {!lockTab && <div role="tablist" aria-label={t('postmarks.title')} className="mx-auto mt-1 flex w-full max-w-[420px] gap-1 px-4">
        {(['keepsakes', 'travel'] as const).map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`postmark-tab-${id}`}
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`rounded-full px-3 py-1 text-footnote transition-colors ${tab === id ? 'bg-primary/15 font-semibold text-primary' : 'text-muted-foreground hover:text-foreground'}`}
          >
            {t(id === 'keepsakes' ? 'postmarks.tabKeepsakes' : 'postmarks.tabTravel')}
          </button>
        ))}
      </div>}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 pt-3">
        {tab === 'travel' ? (
          <div data-testid="postmark-page" role="tabpanel" aria-labelledby="postmark-tab-travel" className={`mx-auto w-full max-w-[420px] pb-8 sm:max-w-[560px] lg:max-w-[720px] ${!travelOnly ? 'px-3 pt-5' : albumBack === 'word' ? 'px-1 pt-11' : 'px-1 pt-2'}`}>
            <TravelStampsSection stamps={stamps} onOpenCity={onOpenCity} />
          </div>
        ) : (
        <div data-testid="postmark-page" className={`mx-auto flex w-full max-w-[420px] flex-col px-3 pb-6 pt-5 ${entries.length === 0 ? 'min-h-full justify-center' : ''}`}>
          {months.map(({ key, entries: list }, mi) => (
            <section key={key} className={mi > 0 ? 'mt-6' : undefined}>
              <h3 data-testid="postmark-month" className="mb-2 font-handwriting text-title3 text-foreground/80">
                {formatDate(parseISO(`${key}-01`), lang === 'zh' ? 'yyyy年M月' : 'MMMM yyyy')}
              </h3>
              <ul className="grid grid-cols-3 gap-x-0 gap-y-3">
                {list.map(({ id, day, mark }) => (
                  <li key={id} className="flex justify-center">
                    <button
                      type="button"
                      data-testid="postmark-item"
                      onClick={() => onOpenDate(day)}
                      aria-label={`${mark.place ? `${mark.place}, ` : ''}${mark.date}`}
                      className="w-full rounded-full p-0.5 transition-transform active:scale-95"
                    >
                      <PostmarkStamp {...mark} tilt={postmarkTiltFor(id)} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <div className={`flex flex-col items-center gap-1 text-center ${entries.length === 0 ? 'pb-12' : 'mt-6'}`}>
            <DoodleStamp size={entries.length === 0 ? 44 : 22} strokeWidth={entries.length === 0 ? 1.5 : undefined} className={entries.length === 0 ? 'mb-2 text-foreground/45' : 'text-muted-foreground'} />
            {entries.length === 0 && <p className="font-handwriting text-title3 text-foreground">{t('postmarks.emptyTitle')}</p>}
            <p data-testid="postmark-invite" className="max-w-[18rem] text-footnote text-muted-foreground">
              {entries.length === 0 ? t('postmarks.emptyHint') : t('postmarks.nextHint')}
            </p>
            {onMakeSticker && (
              <button
                type="button"
                data-testid="postmark-make-sticker"
                onClick={onMakeSticker}
                className="mt-2 inline-flex h-11 items-center gap-2 rounded-[10px] border border-border bg-card px-4 text-subhead text-foreground transition-colors hover:bg-foreground/[0.04]"
              >
                <DoodleSticker size={20} className="text-foreground/70" />
                {t('postmarks.makeSticker')}
              </button>
            )}
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
