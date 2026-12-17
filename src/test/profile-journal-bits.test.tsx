import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { WashiTape, printTiltFor, profileTodayNote } from '@/components/profile/journalBits';

describe('printTiltFor', () => {
  it('is deterministic per id, never flat, and stays a slight lean (|tilt| <= 6deg)', () => {
    const ids = ['p1.jpg', 'p2.jpg', 'cover', 'demo-moment-1', 'https://x/y.webp', ''];
    ids.forEach(id => {
      const a = printTiltFor(id);
      expect(printTiltFor(id)).toBe(a);
      expect(a).not.toBe(0);
      expect(Math.abs(a)).toBeLessThanOrEqual(6);
    });
    // Not all the same angle: the prints lean different ways.
    expect(new Set(ids.map(printTiltFor)).size).toBeGreaterThan(1);
  });
});

describe('WashiTape', () => {
  it('is decoration only: hidden from assistive tech, not tappable, rotated by the given angle', () => {
    const { getByTestId } = render(<div className="relative"><WashiTape rotate={-4} /></div>);
    const tape = getByTestId('washi-tape');
    expect(tape.getAttribute('aria-hidden')).toBe('true');
    expect(tape.className).toContain('pointer-events-none');
    expect(tape.style.transform).toBe('rotate(-4deg)');
  });
});

describe('profileTodayNote', () => {
  it('says focused time and the count when both are there', () => {
    expect(profileTodayNote({ days: 4, logged: 8, focusSeconds: 78 * 60 }, 'en')).toBe('Today: 1h 18m focused, 8 logged. 4 days recorded so far.');
    expect(profileTodayNote({ days: 4, logged: 8, focusSeconds: 78 * 60 }, 'zh')).toBe('今天专注 1小时18分钟，记录 8 条。已记录 4 天。');
  });

  it('never shows "0m": no focus clause under a minute', () => {
    const en = profileTodayNote({ days: 4, logged: 3, focusSeconds: 20 }, 'en');
    expect(en).toBe('Today: 3 logged. 4 days recorded so far.');
    expect(en).not.toMatch(/\b0m\b/);
    expect(profileTodayNote({ days: 4, logged: 3, focusSeconds: 0 }, 'zh')).toBe('今天记录 3 条。已记录 4 天。');
  });

  it('drops the today clause when nothing happened today, and says "1 day" in the singular', () => {
    expect(profileTodayNote({ days: 1, logged: 0, focusSeconds: 0 }, 'en')).toBe('1 day recorded so far.');
    expect(profileTodayNote({ days: 5, logged: 0, focusSeconds: 0 }, 'zh')).toBe('已记录 5 天。');
  });

  it('says only the focus when nothing was logged but a timer ran', () => {
    expect(profileTodayNote({ days: 2, logged: 0, focusSeconds: 25 * 60 }, 'en')).toBe('Today: 25m focused. 2 days recorded so far.');
  });

  it('is empty for a brand-new account (no "0 days")', () => {
    expect(profileTodayNote({ days: 0, logged: 0, focusSeconds: 0 }, 'en')).toBe('');
  });
});
