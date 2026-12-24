import { describe, expect, it } from 'vitest';
import { deadlineBucket, describeDeadline } from '@/lib/deadlineDisplay';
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
    expect(describeDeadline(library.due_date, 'en', now)).toEqual({ text: 'Apr 7 · due 1d ago', urgent: false });
    expect(describeDeadline(library.due_date, 'zh', now).text).toBe('4月7日 · 1 天前到期');
  });

  it('counts overdue days by calendar day, not by rounded hours', () => {
    // 36h late but only one calendar day back: was rounded up to "2d".
    expect(describeDeadline('2026-04-07T00:00', 'en', now).text).toBe('Apr 7 · due 1d ago');
    // 25h late, still yesterday.
    expect(describeDeadline('2026-04-07T11:00', 'en', now).text).toBe('Apr 7 · due 1d ago');
    // 13h late, but the due day is yesterday: one day, not hours.
    expect(describeDeadline('2026-04-07T23:00', 'en', now).text).toBe('Apr 7 · due 1d ago');
    // Earlier today: still hours.
    expect(describeDeadline('2026-04-08T09:00', 'en', now).text).toBe('09:00 · due 3h ago');
  });

  it('a date-only deadline for today is not overdue yet', () => {
    expect(relativeDue('2026-04-08', now, t).overdue).toBe(false);
    expect(deadlineBucket('2026-04-08', now)).toBe('today');
    expect(describeDeadline('2026-04-08', 'en', now).urgent).toBe(true);
    expect(describeDeadline('2026-04-08', 'en', now).text).toBe('23:59 · 12h left');
  });

  it('only past calendar days land in the overdue section', () => {
    expect(deadlineBucket('2026-04-08T09:00', now)).toBe('today');
    expect(deadlineBucket('2026-04-06T23:59', now)).toBe('overdue');
  });
});
