import { describe, expect, it } from 'vitest';
import { buildRecentDigest } from '@/lib/recentDigest';
import type { Moment } from '@/types';

const m = (id: string, createdAt: string, text: string, extra: Partial<Moment> = {}): Moment => ({
  id, date: createdAt.slice(0, 10), createdAt, text, photos: [], ...extra,
});
const now = new Date(2026, 2, 6, 12, 0, 0);

describe('buildRecentDigest headline', () => {
  it('prefers special, then photo, then longest text, then latest', () => {
    const day = (list: Moment[]) => buildRecentDigest(list, now).days[0].headline.id;
    expect(day([
      m('long', '2026-03-05T10:00:00', 'A very long entry indeed', { photos: ['x.jpg'] }),
      m('star', '2026-03-05T09:00:00', 'hi', { isSpecial: true }),
    ])).toBe('star');
    expect(day([
      m('long', '2026-03-05T10:00:00', 'A very long entry indeed'),
      m('pic', '2026-03-05T09:00:00', 'hi', { photos: ['x.jpg'] }),
    ])).toBe('pic');
    expect(day([
      m('short', '2026-03-05T11:00:00', 'hi'),
      m('long', '2026-03-05T09:00:00', 'A longer entry'),
    ])).toBe('long');
    expect(day([
      m('old', '2026-03-05T09:00:00', 'same'),
      m('new', '2026-03-05T11:00:00', 'same'),
    ])).toBe('new');
  });
});

describe('buildRecentDigest counts and grouping', () => {
  const list = [
    m('a', '2026-03-05T10:00:00', 'Walked the canal', { photos: ['p1.jpg'], timer_seconds: 600, tags: ['Work'] }),
    m('b', '2026-03-05T12:00:00', 'Lunch', { photos: ['p2.jpg', 'p1.jpg'], timer_seconds: 60, tags: ['Work'] }),
    m('c', '2026-03-03T09:00:00', 'Taxes'),
    m('d', '2026-03-02T09:00:00', 'Gym'),
    m('e', '2026-03-01T09:00:00', 'Read'),
    m('old', '2026-02-10T09:00:00', 'Long ago'),
    m('empty', '2026-03-05T13:00:00', ''),
  ];

  it('counts per day, dedupes photos, and caps at 3 active days', () => {
    const d = buildRecentDigest(list, now);
    expect(d.days.map(x => x.key)).toEqual(['2026-03-05', '2026-03-03', '2026-03-02']);
    expect(d.days[0].moreCount).toBe(1);
    expect(d.days[0].photos).toEqual(['p2.jpg', 'p1.jpg']);
    expect(d.days[0].focusSeconds).toBe(660);
    expect(d.days[0].topTag).toBe('Work');
    expect(buildRecentDigest(list, now, 5).days).toHaveLength(5);
  });

  it('summarises the last 7 local days independent of the cap', () => {
    expect(buildRecentDigest(list, now).week).toEqual({ days: 4, moments: 5, focusSeconds: 660 });
  });

  it('groups by local day, not UTC, across midnight', () => {
    const late = m('late', new Date(2026, 2, 5, 23, 30).toISOString(), 'Late');
    const early = m('early', new Date(2026, 2, 6, 0, 30).toISOString(), 'Early');
    const d = buildRecentDigest([late, early], now);
    expect(d.days.map(x => x.key)).toEqual(['2026-03-06', '2026-03-05']);
  });
});
