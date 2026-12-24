import { useMemo } from 'react';
import { CollectibleStamp } from '@/components/map/CollectibleStamp';
import { getAlbumLayout, getStampStyle, type AlbumLayout } from '@/lib/stampStyle';
import { useStampDate } from '@/hooks/useStampDate';
import { useLanguage } from '@/hooks/useLanguage';
import { citiesByCountry, cityStampCountry, countryStampName, stampLabel, type CityStamp, type TravelStamps } from '@/lib/travelStamps';

/** A small, steady offset per city, so stamps look stuck in by hand (same every time). */
function jitter(key: string, spread: number): { rotate: number; y: number } {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619) >>> 0;
  return { rotate: (((h % 9) - 4) / 4) * spread, y: ((h >>> 8) % 5) - 2 };
}

/**
 * The travel page of the stamp album (opened from the Map). Owner, 2026-12-24
 * (screenshot): every country was a big heading over one stamp, the stamp at the
 * left edge and the rest of the page empty. Stamps now fill the width; three
 * layouts to choose from behind `?stamps=a|b|c` (see `getAlbumLayout`). No title
 * (the stamps say what the page is), no empty dashed slots. Tapping a city stamp
 * asks the parent to open it on the Map.
 */
export function TravelStampsSection({ stamps, onOpenCity }: {
  stamps: TravelStamps;
  onOpenCity?: (cityId: string, center?: { name: string; lat: number; lng: number }) => void;
}) {
  const { lang, t } = useLanguage();
  const dateOf = useStampDate();
  // The same engraved stamps as the Map's Visited cities list.
  const look = useMemo(() => getStampStyle(), []);
  const layout = useMemo<AlbumLayout>(() => getAlbumLayout(), []);
  const open = (c: CityStamp) => onOpenCity?.(c.id, c.lat != null && c.lng != null ? { name: c.city, lat: c.lat, lng: c.lng } : undefined);

  if (stamps.cities.length === 0) {
    return (
      <div data-testid="travel-section" className="flex min-h-[50vh] items-center justify-center">
        <p data-testid="travel-invite" className="max-w-[18rem] text-center text-footnote text-muted-foreground">{t('travel.emptyHint')}</p>
      </div>
    );
  }

  /** "美国 · 2026年3月" / "United States · Mar 2026". The stamp already names the city. */
  const caption = (c: CityStamp, withCountry: boolean) => {
    const { month, year } = dateOf(c.firstVisit);
    const when = month && year ? (lang === 'zh' ? `${year}年${month}` : `${month} ${year}`) : '';
    const where = withCountry ? cityStampCountry(c, lang) : undefined;
    return [where, when].filter(Boolean).join(' · ');
  };

  const stamp = (c: CityStamp) => {
    const { month, year } = dateOf(c.firstVisit);
    return (
      <button
        type="button"
        data-testid="travel-city-item"
        onClick={() => open(c)}
        aria-label={stampLabel(c.city, month, year, lang)}
        className="block w-full p-0.5 transition-transform active:scale-95"
      >
        {/* No country tablet: the caption (or the group line) says the country. */}
        <CollectibleStamp look={look} name={c.city} month={month} year={year} lang={lang} />
      </button>
    );
  };

  const gridItem = (c: CityStamp, withCountry: boolean) => {
    const j = jitter(c.id + c.city, 1.5);
    const text = caption(c, withCountry);
    return (
      <li key={c.id} className="flex flex-col items-center text-center">
        <div className="w-full max-w-32" style={{ transform: `translateY(${j.y}px) rotate(${j.rotate}deg)` }}>{stamp(c)}</div>
        {text && <p aria-hidden data-testid="album-caption" className="mt-2 text-balance text-caption text-muted-foreground">{text}</p>}
      </li>
    );
  };
  const grid = 'grid grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-3 lg:grid-cols-4';

  if (layout === 'c') {
    return (
      <div data-testid="travel-section" data-album-layout="c">
        <ul className="flex flex-wrap justify-center pt-2">
          {stamps.cities.map((c, i) => {
            const j = jitter(c.id + c.city, 7);
            // Month only: a pencilled note under an overlapping stamp has no room for the country.
            const text = caption(c, false);
            return (
              <li
                key={c.id}
                className="-mx-3 mb-3 flex w-28 flex-col items-center text-center"
                style={{ transform: `translateY(${j.y * 4}px) rotate(${j.rotate}deg)`, zIndex: i % 3 }}
              >
                {stamp(c)}
                {text && <p aria-hidden data-testid="album-caption" className="mt-1 whitespace-nowrap font-handwriting text-footnote text-muted-foreground">{text}</p>}
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  if (layout === 'b') {
    const groups = citiesByCountry(stamps);
    const several = groups.filter((g) => g.country && g.cities.length > 1);
    const singles = stamps.cities.filter((c) => !several.some((g) => g.cities.includes(c)));
    return (
      <div data-testid="travel-section" data-album-layout="b" className="space-y-8">
        {several.map(({ country, cities }) => (
          <section key={country!.key} data-testid="album-country">
            <h3 className="mb-2 font-handwriting text-footnote font-normal text-muted-foreground">{countryStampName(country!, lang)}</h3>
            <ul className={grid}>{cities.map((c) => gridItem(c, false))}</ul>
          </section>
        ))}
        {singles.length > 0 && <ul className={grid}>{singles.map((c) => gridItem(c, true))}</ul>}
      </div>
    );
  }

  return (
    <div data-testid="travel-section" data-album-layout="a">
      <ul className={grid}>{stamps.cities.map((c) => gridItem(c, true))}</ul>
    </div>
  );
}
