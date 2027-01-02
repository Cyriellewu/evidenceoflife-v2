import { describe, expect, it } from 'vitest';
import { earliestDate, formatLastVisited, formatStatsLine, formatVisitDay, formatYearRange, latestDate } from '@/lib/placesStats';

describe('places header stats', () => {
  it('finds the earliest valid date and ignores junk', () => {
    expect(earliestDate(['2025-02-10', '', undefined, 'nope', '2024-03-18', '2024-11-01'])).toBe('2024-03-18');
    expect(earliestDate([])).toBeNull();
    expect(earliestDate(['2024-13-40'])).toBeNull();
  });

  it('formats the year range', () => {
    expect(formatYearRange('2024-03-18', '2026-01-02')).toBe('2024\u20132026');
    expect(formatYearRange('2026-03-18', '2026-05-02')).toBe('2026');
    expect(formatYearRange(null, null)).toBe('');
    expect(latestDate(['2024-03-18', 'x', '2026-01-02'])).toBe('2026-01-02');
  });

  it('builds the stats line without a visit count', () => {
    const base = { places: 42, countries: 3, earliest: '2024-03-18', latest: '2026-01-02' };
    expect(formatStatsLine(base, 'en')).toBe('42 places \u00b7 3 countries \u00b7 2024\u20132026');
    expect(formatStatsLine(base, 'zh')).toBe('42 个地点 \u00b7 3 个国家 \u00b7 2024\u20132026');
    expect(formatStatsLine({ ...base, places: 1, countries: 1 }, 'en')).toBe('1 place \u00b7 1 country \u00b7 2024\u20132026');
    expect(formatStatsLine({ places: 2, countries: 0, earliest: null, latest: null }, 'en')).toBe('2 places');
    expect(formatStatsLine(base, 'en')).not.toMatch(/visit/i);
  });
});

describe('last visited wording', () => {
  const now = new Date(2026, 5, 20); // 20 Jun 2026, local
  it('uses relative wording for recent visits', () => {
    expect(formatLastVisited('2026-06-20', 'en', now)).toBe('Last visited today');
    expect(formatLastVisited('2026-06-19', 'en', now)).toBe('Last visited yesterday');
    expect(formatLastVisited('2026-06-16', 'en', now)).toBe('Last visited 4 days ago');
    expect(formatLastVisited('2026-05-30', 'en', now)).toBe('Last visited 3 weeks ago');
    expect(formatLastVisited('2026-05-30', 'zh', now)).toBe('上次 3周前');
  });
  it('uses dates for older visits, adding the year only when it differs', () => {
    expect(formatLastVisited('2026-03-12', 'en', now)).toBe('Last visited Mar 12');
    expect(formatLastVisited('2026-03-12', 'zh', now)).toBe('上次 3月12日');
    expect(formatLastVisited('2024-03-12', 'en', now)).toBe('Last visited Mar 12, 2024');
    expect(formatLastVisited('2024-03-12', 'zh', now)).toBe('上次 2024年3月12日');
    expect(formatLastVisited('', 'en', now)).toBe('');
  });
});

describe('visit day on its own (Map city list meta)', () => {
  const now = new Date(2026, 5, 20);
  it('leads with the day and no "Last visited" prefix', () => {
    expect(formatVisitDay('2026-06-20', 'en', now)).toBe('Today');
    expect(formatVisitDay('2026-06-16', 'en', now)).toBe('4 days ago');
    expect(formatVisitDay('2026-03-12', 'en', now)).toBe('Mar 12');
    expect(formatVisitDay('2024-03-12', 'en', now)).toBe('Mar 12, 2024');
    expect(formatVisitDay('2026-03-12', 'zh', now)).toBe('3月12日');
    expect(formatVisitDay('2026-06-19', 'zh', now)).toBe('昨天');
    expect(formatVisitDay(undefined, 'en', now)).toBe('');
  });
});
