import { useId, useMemo, useState } from 'react';
import { parseISO } from 'date-fns';
import { DoodleStamp, DoodleSticker } from '@/components/DoodleIcons';
import { SheetHeader } from '@/components/sheet/SheetShell';
import { TravelStampsSection } from '@/components/views/TravelStampsSection';
import { useTravelStamps } from '@/hooks/useTravelStamps';
import type { CityWithPlaces } from '@/hooks/usePlaces';
import type { KeepsakePostmarkInfo } from '@/components/views/today/RecapScrapbook';
import { keepsakePostmarkFor } from '@/components/views/today/keepsakePostmark';
import { useDateLocale } from '@/hooks/useDateLocale';
import { useLanguage } from '@/hooks/useLanguage';
import { isKeepsakeMoment } from '@/lib/momentTags';
import type { Moment } from '@/types';

type Entry = { id: string; day: string; mark: KeepsakePostmarkInfo };
type Month = { key: string; entries: Entry[] };

const COLUMNS = 3;

/** A stamp sits a little crooked, the same way each time: -8 .. 8 degrees, never flat. */
export function postmarkTiltFor(id: string): number {
  let h = 5381;
  for (let i = 0; i < id.length; i++) h = (h * 33 + id.charCodeAt(i)) >>> 0;
  const steps = (h % 7) - 3;
  return (steps === 0 ? 2 : steps) * 2.5;
}

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

/**
 * One inked postmark: a double ring, the place curved along the top and the date in
 * the middle. Drawn in the app's accent ink, slightly rotated. Decorative: the
 * button around it carries the words.
 */
function PostmarkStamp({ place, date, tilt }: KeepsakePostmarkInfo & { tilt: number }) {
  const arc = useId();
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
      {place && (
        <>
          <path id={arc} d="M 17 50 A 33 33 0 0 1 83 50" />
          <text fill="hsl(var(--foreground))" fillOpacity="0.9" fontSize="11.5" fontWeight="600" textAnchor="middle" className="font-serif">
            <textPath href={`#${arc}`} startOffset="50%">{clip(place, 14)}</textPath>
          </text>
        </>
      )}
      <text x="50" y={place ? 71 : 56} fill="hsl(var(--foreground))" fillOpacity="0.85" fontSize="11.5" textAnchor="middle" className="font-serif">{date}</text>
    </svg>
  );
}

/**
 * The postmark album: one stamp (place and date) for every keepsake you have cut
 * out, newest first, on a page of dot paper, grouped by month. Built only from the
 * moments the app already holds: no photo is shown or fetched here, and nothing new
 * is queried. Tapping a stamp opens that day on Today.
 */
export function PostmarkAlbumView({ moments, onOpenDate, onMakeSticker, cities, momentFallback, onOpenCity, initialTab = 'keepsakes' }: {
  moments: Moment[];
  onOpenDate: (day: string) => void;
  onMakeSticker?: () => void;
  /** Saved cities (with visits) for the Travel tab. */
  cities?: CityWithPlaces[];
  /** Build the Travel tab from moment locations when there are no saved cities (public demo). */
  momentFallback?: boolean;
  /** Tapping a city stamp: open that city on the Map. */
  onOpenCity?: (cityId: string, center?: { name: string; lat: number; lng: number }) => void;
  initialTab?: 'keepsakes' | 'travel';
}) {
  const { lang, t } = useLanguage();
  const [tab, setTab] = useState<'keepsakes' | 'travel'>(initialTab);
  const stamps = useTravelStamps(cities, moments, momentFallback);
  const { formatDate } = useDateLocale();
  const entries = useMemo<Entry[]>(
    () =>
      moments
        .filter((m) => isKeepsakeMoment(m.tags))
        .sort((a, b) => (a.date === b.date ? (b.createdAt ?? '').localeCompare(a.createdAt ?? '') : b.date.localeCompare(a.date)))
        .flatMap((m) => {
          const mark = keepsakePostmarkFor(m, lang, formatDate);
          return mark ? [{ id: m.id, day: m.date.slice(0, 10), mark }] : [];
        }),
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
  // The page always ends on a full row of slots, so a young album still looks composed.
  const lastCount = months.length ? months[months.length - 1].entries.length : 0;
  const emptySlots = Math.max(COLUMNS - (lastCount % COLUMNS || COLUMNS), months.length ? 0 : COLUMNS);

  return (
    <div className="flex h-full flex-col" data-testid="postmark-album">
      <SheetHeader
        title={t('postmarks.title')}
        subtitle={tab === 'keepsakes' && entries.length > 0 ? t('postmarks.count').replace('{n}', String(entries.length)) : undefined}
      />
      <div role="tablist" aria-label={t('postmarks.title')} className="mx-auto mt-1 flex w-full max-w-[420px] gap-1 px-4">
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
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 pt-3">
        {tab === 'travel' ? (
          <div data-testid="postmark-page" role="tabpanel" aria-labelledby="postmark-tab-travel" className="postmark-page mx-auto w-full max-w-[420px] rounded-2xl border border-border/60 px-3 pb-8 pt-5 sm:max-w-[560px]">
            <TravelStampsSection stamps={stamps} onOpenCity={onOpenCity} />
          </div>
        ) : (
        <div data-testid="postmark-page" className="postmark-page mx-auto w-full max-w-[420px] rounded-2xl border border-border/60 px-3 pb-6 pt-5">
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
                {mi === months.length - 1 && Array.from({ length: emptySlots }, (_, i) => (
                  <li key={`slot-${i}`} aria-hidden data-testid="postmark-empty-slot" className="flex justify-center">
                    <span className="m-0.5 block aspect-square w-full max-w-[108px] rounded-full border border-dashed border-foreground/20" />
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {months.length === 0 && (
            <ul className="grid grid-cols-3 gap-x-0 gap-y-3">
              {Array.from({ length: emptySlots }, (_, i) => (
                <li key={i} aria-hidden data-testid="postmark-empty-slot" className="flex justify-center">
                  <span className="m-0.5 block aspect-square w-full max-w-[108px] rounded-full border border-dashed border-foreground/20" />
                </li>
              ))}
            </ul>
          )}
          <div className="mt-6 flex flex-col items-center gap-1 text-center">
            <DoodleStamp size={22} className="text-muted-foreground" />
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
