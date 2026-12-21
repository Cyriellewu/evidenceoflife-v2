import { useMemo } from 'react';
import { CollectibleStamp } from '@/components/map/CollectibleStamp';
import { getStampStyle } from '@/lib/stampStyle';
import { getAlbumLayout } from '@/lib/albumLayout';
import { LoosePage, PassportPages, ScrapbookPage, StockBookPage } from '@/components/views/TravelAlbumPages';
import { useStampDate } from '@/hooks/useStampDate';
import { useLanguage } from '@/hooks/useLanguage';
import { citiesByCountry, countryStampName, stampLabel, type CityStamp, type TravelStamps } from '@/lib/travelStamps';

/**
 * The travel page of the stamp album (opened from the Map). Owner, 2026-12-21:
 * "a bit ugly". The default page is quiet: the cities under each country (a
 * handwritten country line), their stamps in a tidy grid with the month under
 * each. No title (the stamps say what the page is), no country stamps that
 * repeat the country line, no count line, no empty dashed slots. Tapping a city
 * stamp asks the parent to open it on the Map.
 */
export function TravelStampsSection({ stamps, onOpenCity }: {
  stamps: TravelStamps;
  onOpenCity?: (cityId: string, center?: { name: string; lat: number; lng: number }) => void;
}) {
  const { lang, t } = useLanguage();
  const dateOf = useStampDate();
  // The same engraved stamps as the Map's Visited cities list.
  const look = useMemo(() => getStampStyle(), []);
  const open = (c: CityStamp) => onOpenCity?.(c.id, c.lat != null && c.lng != null ? { name: c.city, lat: c.lat, lng: c.lng } : undefined);
  const layout = useMemo(() => getAlbumLayout(), []);

  if (stamps.cities.length === 0) {
    return (
      <div data-testid="travel-section" className="flex min-h-[50vh] items-center justify-center">
        <p data-testid="travel-invite" className="max-w-[18rem] text-center text-footnote text-muted-foreground">{t('travel.emptyHint')}</p>
      </div>
    );
  }

  if (layout !== 'default') {
    return (
      <div data-testid="travel-section" data-album={layout}>
        {layout === 'loose' ? <LoosePage stamps={stamps} look={look} open={open} />
          : layout === 'a' ? <StockBookPage stamps={stamps} look={look} open={open} />
            : layout === 'b' ? <PassportPages stamps={stamps} open={open} />
              : <ScrapbookPage stamps={stamps} look={look} open={open} />}
      </div>
    );
  }

  return (
    <div data-testid="travel-section" className="space-y-8">
      {citiesByCountry(stamps).map(({ country, cities }) => (
        <section key={country?.key ?? 'loose'} data-testid="album-country">
          <h3 className="mb-3 pr-10 font-handwriting text-headline font-normal text-foreground/85">
            {country ? countryStampName(country, lang) : t('travel.elsewhere')}
          </h3>
          <ul className="grid grid-cols-3 gap-x-4 gap-y-6 sm:grid-cols-4 lg:grid-cols-5">
            {cities.map((c) => {
              const { month, year } = dateOf(c.firstVisit);
              return (
                <li key={c.id} className="flex flex-col items-center text-center">
                  <button
                    type="button"
                    data-testid="travel-city-item"
                    onClick={() => open(c)}
                    aria-label={stampLabel(c.city, month, year, lang)}
                    className="block w-full max-w-[112px] p-0.5 transition-transform active:scale-95"
                  >
                    {/* No country tablet: the country is the line above (no duplicate labels). */}
                    <CollectibleStamp look={look} name={c.city} month={month} year={year} lang={lang} />
                  </button>
                  {month && year && (
                    <p aria-hidden className="mt-1.5 text-caption text-muted-foreground">
                      {lang === 'zh' ? `${year}年${month}` : `${month} ${year}`}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
