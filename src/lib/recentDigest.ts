import { format, subDays } from 'date-fns';
import type { Moment } from '@/types';
import { momentTitle } from '@/components/views/today/todayHelpers';
import { getMomentDisplayTags } from '@/lib/momentTags';

export interface RecentDigestDay {
  key: string;
  headline: Moment;
  moreCount: number;
  /** Every photo of the day, newest first, de-duplicated. */
  photos: string[];
  focusSeconds: number;
  topTag: string | null;
  /** All of the day's entries, newest first (headline included). */
  entries: Moment[];
}

export interface RecentDigest {
  week: { days: number; moments: number; focusSeconds: number };
  days: RecentDigestDay[];
}

/** Local calendar day (yyyy-MM-dd) of a timestamp. */
export function localDay(value: string): string {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) return value.slice(0, 10);
  return format(parsed, 'yyyy-MM-dd');
}

const stamp = (m: Moment) => {
  const t = new Date(m.createdAt || m.date).getTime();
  return Number.isFinite(t) ? t : 0;
};

const isShown = (m: Moment) =>
  Boolean(m.text || m.emoji || m.photos.length > 0 || (m.tags && m.tags.length > 0));

/** Headline order: special, then has a photo, then longest text, then latest. */
function compareHeadline(a: Moment, b: Moment): number {
  return (
    Number(Boolean(b.isSpecial)) - Number(Boolean(a.isSpecial)) ||
    Number(b.photos.length > 0) - Number(a.photos.length > 0) ||
    momentTitle(b.text).length - momentTitle(a.text).length ||
    stamp(b) - stamp(a)
  );
}

export function buildRecentDigest(
  moments: Moment[],
  now: Date,
  maxDays = 3,
  { hideFuture = false }: { hideFuture?: boolean } = {},
): RecentDigest {
  const todayKey = format(now, 'yyyy-MM-dd');
  const sorted = moments
    .filter(isShown)
    .filter(m => !hideFuture || localDay(m.createdAt || m.date) <= todayKey)
    .sort((a, b) => stamp(b) - stamp(a));

  const byDay = new Map<string, Moment[]>();
  sorted.forEach(m => {
    const key = localDay(m.createdAt || m.date);
    const list = byDay.get(key);
    if (list) list.push(m);
    else byDay.set(key, [m]);
  });

  const today = format(now, 'yyyy-MM-dd');
  const weekStart = format(subDays(now, 6), 'yyyy-MM-dd');
  const week = { days: 0, moments: 0, focusSeconds: 0 };
  byDay.forEach((list, key) => {
    if (key < weekStart || key > today) return;
    week.days += 1;
    week.moments += list.length;
    week.focusSeconds += list.reduce((sum, m) => sum + (m.timer_seconds || 0), 0);
  });

  const days = [...byDay.entries()].slice(0, maxDays).map(([key, entries]) => {
    const headline = [...entries].sort(compareHeadline)[0];
    const photos = [...new Set(entries.flatMap(m => m.photos).filter(Boolean))];
    const counts = new Map<string, number>();
    entries.forEach(m => getMomentDisplayTags(m.tags).forEach(tag => counts.set(tag, (counts.get(tag) || 0) + 1)));
    let topTag: string | null = null;
    let best = 0;
    counts.forEach((n, tag) => {
      if (n > best) { best = n; topTag = tag; }
    });
    return {
      key,
      headline,
      moreCount: entries.length - 1,
      photos,
      focusSeconds: entries.reduce((sum, m) => sum + (m.timer_seconds || 0), 0),
      topTag,
      entries,
    };
  });

  return { week, days };
}
