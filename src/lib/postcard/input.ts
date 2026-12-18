import { parseISO } from 'date-fns';
import { displayPlaceName } from '@/lib/geoPlaceName';
import type { PostcardLang } from './labels';

/** Title, place and date for a moment's postcard, from the moment's own data only. */
export function postcardTextFor(
  moment: { date: string; location?: { name: string } | null },
  title: string | undefined,
  lang: string,
  formatDate: (date: Date, formatStr: string) => string,
): { lang: PostcardLang; title?: string; place?: string; dateText: string; year: string } {
  const l: PostcardLang = lang === 'zh' ? 'zh' : 'en';
  const place = moment.location ? displayPlaceName(moment.location.name, l) : null;
  return {
    lang: l,
    title: title?.trim() || undefined,
    place: place && !place.unnamed ? place.text : undefined,
    year: String(parseISO(moment.date).getFullYear()),
    dateText: formatDate(parseISO(moment.date), l === 'zh' ? 'M月d日' : 'MMM d'),
  };
}
