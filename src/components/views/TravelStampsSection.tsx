import { TravelStamp } from '@/components/TravelStamp';
import { useStampDate } from '@/hooks/useStampDate';
import { useLanguage } from '@/hooks/useLanguage';
import { countryStampName, emptySlotsFor, stampLabel, type CityStamp, type TravelStamps } from '@/lib/travelStamps';

function EmptySlot({ wide }: { wide?: boolean }) {
  return (
    <li aria-hidden data-testid="travel-empty-slot" className="flex justify-center">
      <span className={`m-1 block rounded-md border border-dashed border-foreground/20 ${wide ? 'aspect-[7/5] w-[88%]' : 'aspect-[23/28] w-[78%]'}`} />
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
  const open = (c: CityStamp) => onOpenCity?.(c.id, c.lat != null && c.lng != null ? { name: c.city, lat: c.lat, lng: c.lng } : undefined);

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
                  <div role="img" aria-label={stampLabel(name, month, year, lang)} data-testid="travel-country-item" className="w-full max-w-[168px]">
                    <TravelStamp kind="country" name={name} month={month} year={year} />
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
                  <TravelStamp kind="city" name={c.city} month={month} year={year} />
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
