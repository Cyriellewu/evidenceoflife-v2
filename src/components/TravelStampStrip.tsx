import { useMemo, useState } from 'react';
import { DoodleChevron } from '@/components/DoodleIcons';
import { CollectibleStamp, EmptyStampSlot } from '@/components/map/CollectibleStamp';
import { useStampDate } from '@/hooks/useStampDate';
import { useLanguage } from '@/hooks/useLanguage';
import type { CityWithPlaces } from '@/hooks/usePlaces';
import { useTravelStamps } from '@/hooks/useTravelStamps';
import { prefersReducedMotion } from '@/lib/reducedMotion';
import { getStampStyle } from '@/lib/stampStyle';
import { emptySlotsFor, latestStamps, STAMP_PAPER, STAMP_INKS, stampInkFor, stampLabel, type CityStamp } from '@/lib/travelStamps';
import type { Moment } from '@/types';

export interface TravelStampStripProps {
  /** The saved cities the Map already holds (`placesData.cities`). */
  cities?: CityWithPlaces[];
  /** Used for the stamps only where there are no saved cities and `momentFallback` is set (demo). */
  moments?: Moment[];
  momentFallback?: boolean;
  /** How many of the latest stamps to show (default 4, at most 8). */
  limit?: number;
  /** Opens the Postmarks album on its Travel tab. */
  onSeeAll: () => void;
  onOpenCity?: (cityId: string, center?: { name: string; lat: number; lng: number }) => void;
  className?: string;
}

/** Slots per shelf row: the empty ones hint at the next stamps (never a made-up total). */
const SHELF = 4;
/** Four slots fill the row at any phone width; more stamps scroll sideways. */
const SLOT = 'w-[calc((100%-1.875rem)/4)] max-w-[5.5rem] shrink-0';

/**
 * The latest travel stamps as a small collector's shelf under the globe: the
 * stamps you have, then faint outlines where the next ones go, and "See all".
 * The newest stamp is pressed in when the Map opens; tapping a stamp turns it
 * over to show when you went and how often. Renders nothing until there is a stamp.
 */
export function TravelStampStrip({ cities, moments, momentFallback, limit = 4, onSeeAll, onOpenCity, className }: TravelStampStripProps) {
  const { lang, t } = useLanguage();
  const dateOf = useStampDate();
  const stamps = useTravelStamps(cities, moments, momentFallback);
  const latest = latestStamps(stamps, Math.min(Math.max(limit, 1), 8));
  const look = useMemo(() => getStampStyle(), []);
  const reduced = useMemo(() => prefersReducedMotion(), []);
  const [flipped, setFlipped] = useState<string | null>(null);
  if (latest.length === 0) return null;
  const total = stamps.cities.length;
  const slots = emptySlotsFor(latest.length, SHELF);
  const count = t(total === 1 ? 'travel.cityOne' : 'travel.cityMany').replace('{n}', String(total));
  const when = (iso: string | null) => {
    const { month, year } = dateOf(iso);
    return month && year ? (lang === 'zh' ? `${year}年${month}` : `${month} ${year}`) : null;
  };
  const span = (c: CityStamp) => {
    const a = when(c.firstVisit);
    const b = when(c.lastVisit);
    return a && b && a !== b ? `${a} – ${b}` : a;
  };

  return (
    <section data-testid="travel-strip" aria-label={t('travel.title')} className={className}>
      <div className="flex items-baseline gap-2">
        <h3 className="font-handwriting text-headline font-normal text-foreground">{t('travel.title')}</h3>
        <span data-testid="travel-strip-count" className="text-caption text-muted-foreground">{count}</span>
        <button type="button" data-testid="travel-strip-all" onClick={onSeeAll} className="ml-auto text-footnote text-primary underline-offset-2 hover:underline">
          {t('travel.seeAll')}
        </button>
      </div>
      <ul
        data-testid="travel-strip-row"
        data-stamp-style={look}
        className={`mt-2 flex flex-nowrap items-start gap-2.5 overflow-x-auto ${look === 'b' ? 'rounded-sm px-3 py-2.5 shadow-sm' : 'pb-3 pt-2.5'}`}
        // Style B presses every mark onto one ivory passport page with faint security lines.
        style={look === 'b' ? {
          backgroundColor: STAMP_PAPER,
          backgroundImage: `repeating-linear-gradient(115deg, transparent 0 9px, ${STAMP_INKS[0]}0d 9px 10px)`,
        } : undefined}
      >
        {latest.map((c, i) => {
          const { month, year } = dateOf(c.firstVisit);
          const isFlipped = flipped === c.id;
          const ink = stampInkFor(c.city);
          return (
            <li key={c.id} className={SLOT}>
              <button
                type="button"
                data-testid="travel-strip-item"
                data-motion={reduced ? 'off' : 'on'}
                aria-label={stampLabel(c.city, month, year, lang)}
                aria-pressed={isFlipped}
                // First tap turns the stamp over; tapping its back opens that city on the globe.
                onClick={() => {
                  if (!isFlipped) { setFlipped(c.id); return; }
                  setFlipped(null);
                  onOpenCity?.(c.id, c.lat != null && c.lng != null ? { name: c.city, lat: c.lat, lng: c.lng } : undefined);
                }}
                className="stamp-flip block w-full rounded-sm p-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <span className="stamp-flip-inner">
                  <span className="block" aria-hidden={isFlipped}>
                    <CollectibleStamp look={look} name={c.city} month={month} year={year} lang={lang} landing={i === 0 && !reduced} />
                  </span>
                  {/* The back of the stamp: written in the stamp's own ink on its paper. */}
                  <span
                    data-testid="stamp-back"
                    aria-hidden={!isFlipped}
                    className="stamp-flip-back absolute inset-x-0 top-0 flex min-h-full flex-col gap-0.5 rounded-sm p-1.5 shadow-sm"
                    style={{ backgroundColor: STAMP_PAPER, color: ink }}
                  >
                    <span className="break-words pr-2 font-serif text-caption2 font-semibold leading-tight">{c.city}</span>
                    {span(c) && <span className="text-caption2 leading-tight opacity-80">{span(c)}</span>}
                    {c.visitCount > 0 && (
                      <span className="mt-auto whitespace-nowrap font-handwriting text-caption leading-tight">
                        {c.visitCount} {c.visitCount === 1 ? t('map.visit') : t('map.visits')}
                      </span>
                    )}
                    {/* Tapping the back opens the city. */}
                    <DoodleChevron className="absolute right-0.5 top-1.5 h-3 w-3" />
                  </span>
                </span>
              </button>
            </li>
          );
        })}
        {Array.from({ length: slots }, (_, i) => (
          <li key={`slot-${i}`} data-testid="travel-strip-slot" aria-hidden="true" className={SLOT}>
            <EmptyStampSlot look={look} />
          </li>
        ))}
      </ul>
    </section>
  );
}
