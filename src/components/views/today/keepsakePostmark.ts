import { parseISO } from 'date-fns';
import { displayPlaceName } from '@/lib/geoPlaceName';
import { isKeepsakeMoment } from '@/lib/momentTags';
import type { KeepsakePostmarkInfo } from './RecapScrapbook';

/**
 * The postmark of a keepsake moment (place and date), or null when the moment
 * is not a keepsake. The place is the moment's own place only: an unnamed or
 * placeholder place is left out, so the postmark then carries the date alone.
 */
export function keepsakePostmarkFor(
  moment: { tags?: string[] | null; date: string; location?: { name: string } | null },
  lang: string,
  formatDate: (date: Date, formatStr: string) => string,
): KeepsakePostmarkInfo | null {
  if (!isKeepsakeMoment(moment.tags)) return null;
  const place = moment.location ? displayPlaceName(moment.location.name, lang) : null;
  return {
    place: place && !place.unnamed ? place.text : undefined,
    date: formatDate(parseISO(moment.date), lang === 'zh' ? 'M月d日' : 'MMM d'),
  };
}

/** The place to write under a photo (polaroid caption): the moment's own named place, or undefined. */
export function placeCaptionFor(location: { name: string } | null | undefined, lang: string): string | undefined {
  if (!location) return undefined;
  const place = displayPlaceName(location.name, lang);
  return place.unnamed ? undefined : place.text;
}
