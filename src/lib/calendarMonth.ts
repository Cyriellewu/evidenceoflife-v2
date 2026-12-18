// Pure helpers for the Calendar month view: which photo represents a day, and
// how the focus day steps (a day at a time, across month edges). No DOM, no data
// fetching: the photos are the paths already loaded with the moments.
import { addDays, isSameMonth } from 'date-fns';

interface CoverMoment {
  photos?: string[];
  isSpecial?: boolean;
  createdAt?: string;
}

/**
 * The one photo that stands for a day: the first photo of a kept (pinned)
 * moment if there is one, otherwise the first photo of the earliest moment
 * that has any. Null when the day has no photos.
 */
export function dayCoverPhoto(moments: readonly CoverMoment[] | undefined): string | null {
  if (!moments || moments.length === 0) return null;
  const withPhotos = moments
    .map((m, i) => ({ m, i }))
    .filter(({ m }) => (m.photos ?? []).some((p) => typeof p === 'string' && p.trim() !== ''));
  if (withPhotos.length === 0) return null;
  withPhotos.sort((a, b) => {
    const pin = Number(!!b.m.isSpecial) - Number(!!a.m.isSpecial);
    if (pin !== 0) return pin;
    const t = (a.m.createdAt ?? '').localeCompare(b.m.createdAt ?? '');
    return t !== 0 ? t : a.i - b.i;
  });
  const best = withPhotos[0].m;
  return (best.photos ?? []).find((p) => typeof p === 'string' && p.trim() !== '') ?? null;
}

/**
 * The photos for a day's little stack on the month wall: the cover first, then
 * the day's other photos in time order, without repeats or blanks, at most `max`.
 */
export function dayStackPhotos(moments: readonly CoverMoment[] | undefined, max = 3): string[] {
  const cover = dayCoverPhoto(moments);
  if (!cover || !moments) return [];
  const out = [cover];
  const ordered = moments
    .map((m, i) => ({ m, i }))
    .sort((a, b) => (a.m.createdAt ?? '').localeCompare(b.m.createdAt ?? '') || a.i - b.i);
  for (const { m } of ordered) {
    for (const p of m.photos ?? []) {
      if (out.length >= max) return out;
      if (typeof p === 'string' && p.trim() !== '' && !out.includes(p)) out.push(p);
    }
  }
  return out;
}

/** The focus day after stepping `delta` days, and whether that crosses into another month. */
export function stepFocusDay(focus: Date, delta: number): { date: Date; crossesMonth: boolean } {
  const date = addDays(focus, delta);
  return { date, crossesMonth: !isSameMonth(date, focus) };
}
