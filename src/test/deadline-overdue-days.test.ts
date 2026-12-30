import { describe, expect, it } from 'vitest';
import { deadlineBucket, deadlineDateWord } from '@/lib/deadlineDisplay';
import { relativeDue } from '@/lib/upcomingGlance';
import { buildDemoDues } from '@/lib/demoFixture';
import { demoAnchorDate } from '@/lib/demoAnchor';

const t = (key: string) => ({ 'upcoming.yesterday': 'yesterday', 'upcoming.daysAgo': 'due {n} days ago', 'upcoming.today': 'today' }[key] ?? key);

describe('overdue deadlines: glance, section and row label agree', () => {
  const now = demoAnchorDate(); // Apr 8, noon
  const library = buildDemoDues().find(d => d.id === 'demo-due-library')!; // due Apr 7 (date only)

  it('the demo library books are one day overdue everywhere', () => {
    expect(relativeDue(library.due_date, now, t)).toEqual({ text: 'yesterday', overdue: true });
    expect(deadlineBucket(library.due_date, now)).toBe('overdue');
    // The Upcoming row uses the strip's word, with no "due 1d ago" (no-shame rule).
    expect(deadlineDateWord(library.due_date, now, t)).toBe('yesterday');
  });

  it('counts overdue days by calendar day, not by rounded hours', () => {
    // 36h, 25h and 13h late are all yesterday.
    expect(deadlineDateWord('2026-04-07T00:00', now, t)).toBe('yesterday');
    expect(deadlineDateWord('2026-04-07T11:00', now, t)).toBe('yesterday');
    expect(deadlineDateWord('2026-04-07T23:00', now, t)).toBe('yesterday');
    // Earlier today: still today, with its time.
    expect(deadlineDateWord('2026-04-08T09:00', now, t)).toBe('today · 09:00');
  });

  it('a date-only deadline for today is not overdue yet', () => {
    expect(relativeDue('2026-04-08', now, t).overdue).toBe(false);
    expect(deadlineBucket('2026-04-08', now)).toBe('today');
    expect(deadlineDateWord('2026-04-08', now, t)).toBe('today');
  });

  it('only past calendar days land in the overdue section', () => {
    expect(deadlineBucket('2026-04-08T09:00', now)).toBe('today');
    expect(deadlineBucket('2026-04-06T23:59', now)).toBe('overdue');
  });
});
