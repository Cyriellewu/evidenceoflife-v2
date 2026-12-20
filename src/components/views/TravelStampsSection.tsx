import { useMemo } from 'react';
import { CollectibleStamp } from '@/components/map/CollectibleStamp';
import { getStampStyle } from '@/lib/stampStyle';
import { getAlbumLayout } from '@/lib/albumLayout';
import { PassportPages, ScrapbookPage, StockBookPage } from '@/components/views/TravelAlbumPages';
import { useStampDate } from '@/hooks/useStampDate';
import { useLanguage } from '@/hooks/useLanguage';
import { countryStampName, emptySlotsFor, stampLabel, type CityStamp, type TravelStamps } from '@/lib/travelStamps';

function EmptySlot({ wide }: { wide?: boolean }) {
  return (
    <li aria-hidden data-testid="travel-empty-slot" className="flex justify-center">
      <span className={`m-1 block rounded-md border border-dashed border-foreground/20 ${wide ? 'aspect-[4/5] w-full max-w-[120px]' : 'aspect-[23/28] w-[78%]'}`} />
    </li>
  );
}

export function TravelCountLine({ stamps }: { stamps: TravelStamps }) {
  const { t } = useLanguage();
  const n = stamps.countries.length;
  const c = stamps.cities.length;
  const countries = t(n === 1 ? 'travel.countryOne' : 'travel.countryMany').replace('{n}', String(n));
  const cities = t(c === 1 ? 'travel.cityOne' : 'travel.cityMany').replace('{n}', String(c));
  return <p data-testid="travel-count" className="text-center text-footnote text-muted-foreground">{`${countries} · ${cities}`}</p>;
}

/**
 * The travel page of the postmark album: every country (large) and every city you
 * have been to, each stamped once, oldest first, on loose paper with room left for
 * the next trip. Tapping a city stamp asks the parent to open it on the Map.
 */
export function TravelStampsSection({ stamps, onOpenCity }: {
  stamps: TravelStamps;
  onOpenCity?: (cityId: string, center?: { name: string; lat: number; lng: number }) => void;
}) {
  const { lang, t } = useLanguage();
  const dateOf = useStampDate();
  // The same engraved stamps as the Map's Visited cities list (owner: the album still showed the old ones).
  const look = useMemo(() => getStampStyle(), []);
  const open = (c: CityStamp) => onOpenCity?.(c.id, c.lat != null && c.lng != null ? { name: c.city, lat: c.lat, lng: c.lng } : undefined);
  const layout = useMemo(() => getAlbumLayout(), []);

  if (layout !== 'default' && stamps.cities.length > 0) {
    return (
      <div data-testid="travel-section" data-album={layout} className="space-y-6">
        <TravelCountLine stamps={stamps} />
        {layout === 'a' ? <StockBookPage stamps={stamps} look={look} open={open} />
          : layout === 'b' ? <PassportPages stamps={stamps} open={open} />
            : <ScrapbookPage stamps={stamps} look={look} open={open} />}
        <p data-testid="travel-invite" className="mx-auto max-w-[18rem] text-center text-footnote text-muted-foreground">{t('travel.nextHint')}</p>
      </div>
    );
  }

  return (
    <div data-testid="travel-section" className="space-y-6">
      {stamps.cities.length > 0 && <TravelCountLine stamps={stamps} />}
      {stamps.countries.length > 0 && (
        <section>
          <h3 className="mb-2 font-handwriting text-title3 text-foreground/80">{t('travel.countries')}</h3>
          <ul className="grid grid-cols-2 gap-x-1 gap-y-4 sm:grid-cols-3">
            {stamps.countries.map((c, i) => {
              const name = countryStampName(c, lang);
              const { month, year } = dateOf(c.firstVisit);
              return (
                <li key={c.key} className={`flex justify-center ${i % 2 ? 'mt-4' : ''}`}>
                  <div role="img" aria-label={stampLabel(name, month, year, lang)} data-testid="travel-country-item" className="w-full max-w-[120px]">
                    <CollectibleStamp look={look} name={name} month={month} year={year} lang={lang} />
                  </div>
                </li>
              );
            })}
            {Array.from({ length: emptySlotsFor(stamps.countries.length, 2) }, (_, i) => <EmptySlot key={i} wide />)}
          </ul>
        </section>
      )}
      <section>
        <h3 className="mb-2 font-handwriting text-title3 text-foreground/80">{t('travel.cities')}</h3>
        <ul className="grid grid-cols-3 gap-x-0 gap-y-4 sm:grid-cols-4">
          {stamps.cities.map((c, i) => {
            const { month, year } = dateOf(c.firstVisit);
            return (
              <li key={c.id} className={`flex justify-center ${i % 3 === 1 ? 'mt-3' : i % 3 === 2 ? '-mt-1' : ''}`}>
                <button
                  type="button"
                  data-testid="travel-city-item"
                  onClick={() => open(c)}
                  aria-label={stampLabel(c.city, month, year, lang)}
                  className="w-full max-w-[112px] p-0.5 transition-transform active:scale-95"
                >
                  <CollectibleStamp look={look} name={c.city} country={c.country ?? undefined} month={month} year={year} lang={lang} />
                </button>
              </li>
            );
          })}
          {Array.from({ length: emptySlotsFor(stamps.cities.length, 3) }, (_, i) => <EmptySlot key={i} />)}
        </ul>
      </section>
      <p data-testid="travel-invite" className="mx-auto max-w-[18rem] text-center text-footnote text-muted-foreground">
        {stamps.cities.length === 0 ? t('travel.emptyHint') : t('travel.nextHint')}
      </p>
    </div>
  );
}
