import { describe, expect, it } from 'vitest';
import { deadlineBucket, deadlineDateWord } from '@/lib/deadlineDisplay';

const NOW = new Date(2026, 10, 6, 15, 0); // Fri 6 Nov 2026, 15:00

const EN: Record<string, string> = {
  'upcoming.yesterday': 'yesterday', 'upcoming.daysAgo': 'due {n} days ago', 'upcoming.today': 'today',
  'upcoming.tomorrow': 'tomorrow', 'upcoming.monthDay': '{mon} {d}', 'upcoming.wd.0': 'Sun', 'upcoming.wd.3': 'Wed',
};
const ZH: Record<string, string> = { 'upcoming.yesterday': '昨天', 'upcoming.monthDay': '{m}月{d}日', 'upcoming.wd.0': '周日' };
const en = (k: string) => EN[k] ?? k;
const zh = (k: string) => ZH[k] ?? k;

describe('deadline display', () => {
  it('buckets by calendar day; past days are overdue', () => {
    expect(deadlineBucket('2026-11-06T23:59', NOW)).toBe('today');
    expect(deadlineBucket('2026-11-04T23:59', NOW)).toBe('overdue');
    expect(deadlineBucket('2026-11-07T10:00', NOW)).toBe('week');
    expect(deadlineBucket('2026-11-20T23:59', NOW)).toBe('later');
    expect(deadlineBucket(null, NOW)).toBe('none');
  });

  it('a row says one date word, the same as the Plan dues strip', () => {
    expect(deadlineDateWord('2026-11-06', NOW, en)).toBe('today');
    expect(deadlineDateWord('2026-11-07T10:00', NOW, en)).toBe('tomorrow');
    expect(deadlineDateWord('2026-11-08T23:59', NOW, en)).toBe('Sun');
    expect(deadlineDateWord('2026-11-08T23:59', NOW, zh)).toBe('周日');
    expect(deadlineDateWord('2026-11-20T23:59', NOW, en)).toBe('Nov 20');
  });

  it('a timed deadline today adds its 24h time; an end-of-day one does not', () => {
    expect(deadlineDateWord('2026-11-06T21:00', NOW, en)).toBe('today · 21:00');
    expect(deadlineDateWord('2026-11-06T23:59', NOW, en)).toBe('today');
  });

  it('past deadlines are "yesterday" or just the date, never "due … ago"', () => {
    expect(deadlineDateWord('2026-11-05T23:59', NOW, en)).toBe('yesterday');
    expect(deadlineDateWord('2026-11-04T23:59', NOW, en)).toBe('Nov 4');
    expect(deadlineDateWord('2026-11-04T23:59', NOW, zh)).toBe('11月4日');
    for (const d of ['2026-11-05', '2026-11-01', '2026-10-01T09:00']) {
      expect(deadlineDateWord(d, NOW, en)).not.toMatch(/ago|due|left/);
    }
  });

  it('the opened deadline adds its 24h time on any day, never a countdown', () => {
    const always = { withTime: 'always' } as const;
    expect(deadlineDateWord('2026-11-08T21:00', NOW, en, always)).toBe('Sun · 21:00');
    expect(deadlineDateWord('2026-11-05T09:30', NOW, en, always)).toBe('yesterday · 09:30');
    expect(deadlineDateWord('2026-11-04T09:30', NOW, zh, always)).toBe('11月4日 · 09:30');
    // Whole-day deadlines (date only, 00:00, 23:59) stay one word.
    expect(deadlineDateWord('2026-11-08', NOW, en, always)).toBe('Sun');
    expect(deadlineDateWord('2026-11-08T23:59', NOW, en, always)).toBe('Sun');
    expect(deadlineDateWord('2026-11-05T00:00', NOW, en, always)).toBe('yesterday');
  });
});
