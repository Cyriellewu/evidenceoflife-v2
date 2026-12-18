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
  // Owner (2026-12-17): one short line under the name, e.g. "91 days recorded so far."
  // Today's focus/log counts made it two lines; they are gone.
  it('is one short line: only the days recorded, whatever happened today', () => {
    expect(profileTodayNote({ days: 91, logged: 8, focusSeconds: 78 * 60 }, 'en')).toBe('91 days recorded so far.');
    expect(profileTodayNote({ days: 91, logged: 8, focusSeconds: 78 * 60 }, 'zh')).toBe('已记录 91 天。');
    expect(profileTodayNote({ days: 2, logged: 0, focusSeconds: 25 * 60 }, 'en')).not.toMatch(/Today|focused|logged/);
  });

  it('says "1 day" in the singular', () => {
    expect(profileTodayNote({ days: 1, logged: 0, focusSeconds: 0 }, 'en')).toBe('1 day recorded so far.');
    expect(profileTodayNote({ days: 5, logged: 0, focusSeconds: 0 }, 'zh')).toBe('已记录 5 天。');
  });

  it('is empty for a brand-new account (no "0 days")', () => {
    expect(profileTodayNote({ days: 0, logged: 3, focusSeconds: 600 }, 'en')).toBe('');
  });
});
