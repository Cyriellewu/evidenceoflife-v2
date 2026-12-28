import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { formatShortDateValue } from '@/lib/timeFormat';
import { ProfileView } from '@/components/views/ProfileView';

vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));
vi.mock('@/components/StorageImage', () => ({ StorageImage: () => null }));

// PM audit P0: a "yyyy-MM-dd" parsed with new Date() is UTC midnight, so west of
// UTC it showed the day before (deadlines a day early).
let tz: string | undefined;
beforeEach(() => { tz = process.env.TZ; process.env.TZ = 'America/New_York'; });
afterEach(() => { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; });

describe('short dates west of UTC (TZ=America/New_York)', () => {
  it('reads a bare date key as that local day, not the day before', () => {
    expect(new Date('2026-03-05').getDate()).toBe(4); // the trap this guards against
    expect(formatShortDateValue('2026-03-05', 'en')).toBe('Thu, Mar 5');
    expect(formatShortDateValue('2026-03-05', 'zh')).toBe('3月5日 周四');
  });

  it('keeps timestamps in local time and leaves junk unchanged', () => {
    expect(formatShortDateValue('2026-03-05T23:30:00', 'en')).toBe('Thu, Mar 5');
    expect(formatShortDateValue('someday', 'en')).toBe('someday');
  });

  it('labels a Profile photo from a date-only moment with its own day', () => {
    render(<ProfileView stats={{ daysRecorded: 1, momentsCaptured: 1, placesVisited: 0, tasksDone: 0 }} moments={[{ id: 'a', date: '2026-03-05', createdAt: '', text: 'Canal', photos: ['p.jpg'] }]} />);
    expect(screen.getByTestId('profile-photo-print').getAttribute('aria-label')).toBe('Thu, Mar 5 · Canal');
  });
});
