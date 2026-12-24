import { useMemo } from 'react';
import { CollectibleStamp } from '@/components/map/CollectibleStamp';
import { getStampStyle } from '@/lib/stampStyle';
import { useStampDate } from '@/hooks/useStampDate';
import { useLanguage } from '@/hooks/useLanguage';
import { cityStampCountry, stampLabel, type CityStamp, type TravelStamps } from '@/lib/travelStamps';

/** A small, steady offset per city, so stamps look stuck in by hand (same every time). */
function jitter(key: string, spread: number): { rotate: number; y: number } {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619) >>> 0;
  return { rotate: (((h % 9) - 4) / 4) * spread, y: ((h >>> 8) % 5) - 2 };
}

/**
 * The travel page of the stamp album (opened from the Map). Owner, 2026-12-24
 * (screenshot): every country was a big heading over one stamp, the stamp at the
 * left edge and the rest of the page empty. Stamps now fill the width as an album
 * grid (2 a row on a phone, 3–4 wider), each a little crooked, country and month
 * under each; the owner picked this layout (a) on 2026-12-24 over a grid grouped
 * by country (b) and a loose collage (c). No title (the stamps say what the page
 * is), no empty dashed slots. Tapping a city stamp asks the parent to open it on
 * the Map.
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

  if (stamps.cities.length === 0) {
    return (
      <div data-testid="travel-section" className="flex min-h-[50vh] items-center justify-center">
        <p data-testid="travel-invite" className="max-w-[18rem] text-center text-footnote text-muted-foreground">{t('travel.emptyHint')}</p>
      </div>
    );
  }

  /** "美国 · 2026年3月" / "United States · Mar 2026". The stamp already names the city. */
  const caption = (c: CityStamp) => {
    const { month, year } = dateOf(c.firstVisit);
    const when = month && year ? (lang === 'zh' ? `${year}年${month}` : `${month} ${year}`) : '';
    const where = cityStampCountry(c, lang);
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
        {/* No country tablet: the caption says the country. */}
        <CollectibleStamp look={look} name={c.city} month={month} year={year} lang={lang} />
      </button>
    );
  };

  const gridItem = (c: CityStamp) => {
    const j = jitter(c.id + c.city, 1.5);
    const text = caption(c);
    return (
      <li key={c.id} className="flex flex-col items-center text-center">
        <div className="w-full max-w-32" style={{ transform: `translateY(${j.y}px) rotate(${j.rotate}deg)` }}>{stamp(c)}</div>
        {text && <p aria-hidden data-testid="album-caption" className="mt-2 text-balance text-caption text-muted-foreground">{text}</p>}
      </li>
    );
  };

  return (
    <div data-testid="travel-section">
      <ul className="grid grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-3 lg:grid-cols-4">{stamps.cities.map(gridItem)}</ul>
    </div>
  );
}
