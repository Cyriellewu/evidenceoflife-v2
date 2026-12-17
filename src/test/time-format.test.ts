import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { formatClockHM, formatClockTime, formatShortDate, formatShortDateKey } from '@/lib/timeFormat';

describe('time and date formatting', () => {
  it('writes clock times in 24 hours', () => {
    expect(formatClockTime(new Date(2026, 3, 7, 6, 45))).toBe('06:45');
    expect(formatClockTime(new Date(2026, 3, 7, 18, 5))).toBe('18:05');
    expect(formatClockHM(0, 0)).toBe('00:00');
    expect(formatClockHM(23, 59)).toBe('23:59');
  });

  it('writes one short date', () => {
    expect(formatShortDate(new Date(2026, 3, 7), 'en')).toBe('Tue, Apr 7');
    expect(formatShortDate(new Date(2026, 3, 7), 'zh')).toBe('4月7日 周二');
    expect(formatShortDateKey('2026-04-07', 'en')).toBe('Tue, Apr 7');
    expect(formatShortDateKey('nope', 'en')).toBe('nope');
  });

  it('no screen formats a 12-hour clock any more', () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) { if (name !== 'test') walk(p); continue; }
        if (!/\.(ts|tsx)$/.test(name) || /\.test\./.test(name)) continue;
        if (/'h:mm ?a'|'h a'|toLocaleTimeString|hour12/.test(readFileSync(p, 'utf8'))) offenders.push(p);
      }
    };
    walk('src');
    expect(offenders).toEqual([]);
  });
});
