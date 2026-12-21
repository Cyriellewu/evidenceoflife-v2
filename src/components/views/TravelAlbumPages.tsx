import { CollectibleStamp } from '@/components/map/CollectibleStamp';
import { WashiTape } from '@/components/profile/journalBits';
import { useStampDate } from '@/hooks/useStampDate';
import { useLanguage } from '@/hooks/useLanguage';
import type { StampStyle } from '@/lib/stampStyle';
import {
  citiesByCountry, citiesByYear, cityStampCountry, countryStampName, stampLabel, stampTiltFor, visitCountText,
  type CityStamp, type TravelStamps,
} from '@/lib/travelStamps';

/**
 * Three candidate page layouts for the stamp album's Travel page, behind
 * `?album=a|b|c` (see `albumLayout.ts`) so the owner can pick one. The stamps
 * themselves are the same `CollectibleStamp` drawings as the Map.
 */
interface PageProps {
  stamps: TravelStamps;
  look: StampStyle;
  open: (c: CityStamp) => void;
}

const when = (month: string | undefined, year: string | undefined, lang: string) =>
  month && year ? (lang === 'zh' ? `${year}年${month}` : `${month} ${year}`) : '';

/** A city stamp as a button: the stamp is decorative, the label carries the words. */
function CityStampButton({ c, look, open, className, bare, noCountry }: { c: CityStamp; look: StampStyle; open: (c: CityStamp) => void; className?: string; bare?: boolean; noCountry?: boolean }) {
  const { lang } = useLanguage();
  const dateOf = useStampDate();
  const { month, year } = dateOf(c.firstVisit);
  return (
    <button
      type="button"
      data-testid="travel-city-item"
      onClick={() => open(c)}
      aria-label={stampLabel(c.city, month, year, lang)}
      className={`block w-full p-0.5 transition-transform active:scale-95 ${className ?? ''}`}
    >
      <CollectibleStamp look={look} name={c.city} country={noCountry ? undefined : cityStampCountry(c, lang)} month={month} year={year} lang={lang} bare={bare} />
    </button>
  );
}

/**
 * Loose: every city stamp on one page, bigger and a little crooked, alternate
 * ones dropped a little so they sit like stamps laid out on paper rather than
 * a grid. No captions or headings: the stamp prints the city and its postmark
 * the month, and the button's label carries both for screen readers.
 */
export function LoosePage({ stamps, look, open }: PageProps) {
  return (
    <ul data-testid="album-loose" className="grid grid-cols-2 gap-x-5 gap-y-3 pb-6 sm:grid-cols-3 lg:grid-cols-4">
      {stamps.cities.map((c, i) => (
        <li key={c.id} className={`flex justify-center ${i % 2 === 1 ? 'translate-y-6' : ''}`}>
          <div className="w-full max-w-[156px]">
            <CityStampButton c={c} look={look} open={open} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * A: stock book. Each country is one strip; its cities are tucked into the
 * strip's clear pocket side by side (more scroll sideways), the city and month
 * written under each. The country is the strip's handwritten label, so there is
 * no separate country stamp.
 */
export function StockBookPage({ stamps, look, open }: PageProps) {
  const { lang, t } = useLanguage();
  const dateOf = useStampDate();
  return (
    <div data-testid="album-stock-book" className="space-y-7">
      {citiesByCountry(stamps).map(({ country, cities }) => {
        const label = country ? countryStampName(country, lang) : t('travel.elsewhere');
        const count = t(cities.length === 1 ? 'travel.cityOne' : 'travel.cityMany').replace('{n}', String(cities.length));
        return (
          <section key={country?.key ?? 'loose'} data-testid="album-strip">
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <h3 className="font-handwriting text-headline font-normal text-foreground/85">{label}</h3>
              <span className="shrink-0 text-footnote text-muted-foreground">{count}</span>
            </div>
            <div className="-mx-1 overflow-x-auto pb-1">
              <div className="relative w-max min-w-full px-2 pt-2">
              {/* The strip's clear pocket: a faint band over the lower part of the stamps, with a bright top edge. */}
              <div aria-hidden className="pointer-events-none absolute inset-x-0 top-[5.25rem] z-10 h-[2.85rem] border-y border-b-foreground/10 border-t-foreground/25 bg-background/[0.14] shadow-[inset_0_1px_0_hsl(0_0%_0%/0.25)]" />
              <ul className="flex gap-3">
                {cities.map((c) => {
                  const { month, year } = dateOf(c.firstVisit);
                  return (
                    <li key={c.id} className="w-[100px] shrink-0 text-center">
                      <CityStampButton c={c} look={look} open={open} noCountry />
                      <p className="mt-2 break-words font-handwriting text-subhead leading-snug text-foreground">{c.city}</p>
                      {month && <p className="text-caption text-muted-foreground">{when(month, year, lang)}</p>}
                    </li>
                  );
                })}
              </ul>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}

/**
 * B: passport pages. One ivory visa page per year (newest first), the year in
 * its corner. The rubber entry marks are pressed straight onto the page, each
 * at its own angle, in a loose zig-zag where neighbours' rims just overlap, the
 * way an immigration officer stamps a passport. No slip, card or shadow per stamp.
 */
export function PassportPages({ stamps, open }: Omit<PageProps, 'look'>) {
  return (
    <div data-testid="album-passport" className="space-y-6">
      {citiesByYear(stamps).map(({ year, cities }) => (
        <section
          key={year ?? 'undated'}
          data-testid="album-passport-page"
          className="relative rounded-[3px] bg-[hsl(var(--map-frame))] px-3 pb-6 pt-9 text-[hsl(var(--map-ink))] shadow-[0_1px_2px_hsl(0_0%_0%/0.3),0_8px_24px_hsl(0_0%_0%/0.18)]"
        >
          {/* Faint security lines, as printed on a visa page. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-[3px] opacity-[0.07]"
            style={{ backgroundImage: 'repeating-linear-gradient(-14deg, currentColor 0 0.5px, transparent 0.5px 9px)' }}
          />
          {year && <h3 className="absolute left-4 top-2.5 font-handwriting text-headline font-normal opacity-70">{year}</h3>}
          <ul className="relative grid grid-cols-2 sm:grid-cols-3">
            {cities.map((c, i) => {
              // Zig-zag: every other mark drops down and leans into its neighbour.
              const drop = (i % 2 === 1 ? 3 : 0) - (i >= 2 ? 1.5 : 0);
              const lean = i % 2 === 1 ? '-ml-4' : '-mr-4';
              return (
                <li key={c.id} className={`relative flex justify-center ${lean}`} style={{ marginTop: `${drop}rem` }}>
                  <div className="w-full max-w-[172px]">
                    <CityStampButton c={c} look="b" open={open} bare />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

/**
 * C: scrapbook. Bigger stamps, each held on by a strip of washi tape, with a
 * handwritten caption under it: the city, then when you first went and how
 * many visits. Countries open the page as a row of smaller stamps.
 */
export function ScrapbookPage({ stamps, look, open }: PageProps) {
  const { lang, t } = useLanguage();
  const dateOf = useStampDate();
  return (
    <div data-testid="album-scrapbook" className="space-y-8">
      {stamps.countries.length > 0 && (
        <section>
          <h3 className="mb-3 font-handwriting text-headline font-normal text-foreground/85">{t('travel.countries')}</h3>
          <ul className="flex flex-wrap gap-x-5 gap-y-4">
            {stamps.countries.map((c) => {
              const name = countryStampName(c, lang);
              const { month, year } = dateOf(c.firstVisit);
              return (
                <li key={c.key} className="w-[76px] text-center">
                  <div role="img" aria-label={stampLabel(name, month, year, lang)} data-testid="travel-country-item">
                    <CollectibleStamp look={look} name={name} month={month} year={year} lang={lang} />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <section>
        <h3 className="mb-4 font-handwriting text-headline font-normal text-foreground/85">{t('travel.cities')}</h3>
        <ul className="grid grid-cols-2 gap-x-6 gap-y-9 sm:grid-cols-3">
          {stamps.cities.map((c) => {
            const { month, year } = dateOf(c.firstVisit);
            const meta = [when(month, year, lang), visitCountText(c.visitCount, lang)].filter(Boolean).join(' · ');
            const tilt = stampTiltFor(c.city);
            return (
              <li key={c.id} className="flex flex-col items-center text-center">
                <div className="relative w-full max-w-[136px] pt-1">
                  <WashiTape className="left-1/2 top-0.5 -ml-7 bg-primary/30 dark:bg-primary/40" rotate={-tilt * 1.4} />
                  <CityStampButton c={c} look={look} open={open} />
                </div>
                <p className="mt-2 break-words font-handwriting text-headline font-normal text-foreground">{c.city}</p>
                {meta && <p className="text-footnote text-muted-foreground">{meta}</p>}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
