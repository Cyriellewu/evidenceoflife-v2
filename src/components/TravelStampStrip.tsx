import { TravelStamp } from '@/components/TravelStamp';
import { useStampDate } from '@/hooks/useStampDate';
import { useLanguage } from '@/hooks/useLanguage';
import type { CityWithPlaces } from '@/hooks/usePlaces';
import { useTravelStamps } from '@/hooks/useTravelStamps';
import { latestStamps, stampLabel } from '@/lib/travelStamps';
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

/** The latest travel stamps as one small, scrollable row with a "See all" link: secondary to the globe above it. Renders nothing until there is a stamp. */
export function TravelStampStrip({ cities, moments, momentFallback, limit = 4, onSeeAll, onOpenCity, className }: TravelStampStripProps) {
  const { lang, t } = useLanguage();
  const dateOf = useStampDate();
  const stamps = useTravelStamps(cities, moments, momentFallback);
  const latest = latestStamps(stamps, Math.min(Math.max(limit, 1), 8));
  if (latest.length === 0) return null;
  return (
    <section data-testid="travel-strip" aria-label={t('travel.title')} className={className}>
      <div className="flex items-baseline justify-between px-1">
        <h3 className="font-handwriting text-headline text-foreground/70">{t('travel.title')}</h3>
        <button type="button" data-testid="travel-strip-all" onClick={onSeeAll} className="text-footnote text-primary underline-offset-2 hover:underline">
          {t('travel.seeAll')}
        </button>
      </div>
      <ul data-testid="travel-strip-row" className="flex flex-nowrap gap-1.5 overflow-x-auto px-1 pb-1.5 pt-1">
        {latest.map((c) => {
          const { month, year } = dateOf(c.firstVisit);
          return (
            <li key={c.id} className="w-11 shrink-0">
              <button
                type="button"
                data-testid="travel-strip-item"
                aria-label={stampLabel(c.city, month, year, lang)}
                onClick={() => onOpenCity?.(c.id, c.lat != null && c.lng != null ? { name: c.city, lat: c.lat, lng: c.lng } : undefined)}
                className="block w-full p-0.5 active:scale-95"
              >
                <TravelStamp kind="city" name={c.city} month={month} year={year} />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
