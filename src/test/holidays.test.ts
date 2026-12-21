import { beforeEach, describe, expect, it } from 'vitest';
import {
  HOLIDAY_DECOR_KEY,
  holidayFor,
  holidayLabel,
  parseXmasHatSide,
  isHolidayDecorEnabled,
  parseHolidayParams,
  resolveHolidayDecor,
  setHolidayDecorEnabled,
  thanksgivingDay,
} from '@/lib/holidays';

const d = (y: number, m: number, day: number) => new Date(y, m - 1, day);

describe('holidayFor', () => {
  it('covers the Christmas season Dec 20–26 only', () => {
    expect(holidayFor(d(2026, 12, 19))).toBeNull();
    expect(holidayFor(d(2026, 12, 20))).toBe('christmas');
    expect(holidayFor(d(2026, 12, 25))).toBe('christmas');
    expect(holidayFor(d(2026, 12, 26))).toBe('christmas');
    expect(holidayFor(d(2026, 12, 27))).toBeNull();
  });

  it('marks New Year’s Eve and Day', () => {
    expect(holidayFor(d(2026, 12, 31))).toBe('newYear');
    expect(holidayFor(d(2027, 1, 1))).toBe('newYear');
    expect(holidayFor(d(2027, 1, 2))).toBeNull();
  });

  it('uses the lunar table from the eve through 初五', () => {
    // 2027 Spring Festival is Feb 6.
    expect(holidayFor(d(2027, 2, 4))).toBeNull();
    expect(holidayFor(d(2027, 2, 5))).toBe('lunarNewYear');
    expect(holidayFor(d(2027, 2, 6))).toBe('lunarNewYear');
    expect(holidayFor(d(2027, 2, 10))).toBe('lunarNewYear');
    expect(holidayFor(d(2027, 2, 11))).toBeNull();
    expect(holidayFor(d(2028, 1, 26))).toBe('lunarNewYear');
    expect(holidayFor(d(2030, 2, 3))).toBe('lunarNewYear');
  });

  it('lets a Lunar New Year window win over Valentine’s Day', () => {
    // 2029 Spring Festival is Feb 13, so Feb 14 is 初二.
    expect(holidayFor(d(2029, 2, 14))).toBe('lunarNewYear');
    expect(holidayFor(d(2027, 2, 14))).toBe('valentine');
  });

  it('does not decorate lunar holidays outside the table', () => {
    expect(holidayFor(d(2031, 1, 23))).toBeNull();
    expect(holidayFor(d(2031, 10, 1))).toBeNull();
  });

  it('marks Halloween, Thanksgiving and Mid-Autumn', () => {
    expect(holidayFor(d(2026, 10, 31))).toBe('halloween');
    expect(holidayFor(d(2026, 11, 26))).toBe('thanksgiving');
    expect(holidayFor(d(2026, 11, 19))).toBeNull();
    expect(holidayFor(d(2026, 9, 25))).toBe('midAutumn');
    expect(holidayFor(d(2028, 10, 3))).toBe('midAutumn');
  });

  it('returns null on an ordinary day and on an invalid date', () => {
    expect(holidayFor(d(2026, 4, 8))).toBeNull();
    expect(holidayFor(new Date('nope'))).toBeNull();
  });
});

describe('thanksgivingDay', () => {
  it('is the fourth Thursday of November', () => {
    expect(thanksgivingDay(2026)).toBe(26);
    expect(thanksgivingDay(2027)).toBe(25);
    expect(thanksgivingDay(2028)).toBe(23);
    expect(thanksgivingDay(2029)).toBe(22);
    expect(new Date(2029, 10, thanksgivingDay(2029)).getDay()).toBe(4);
  });
});

describe('holidayLabel', () => {
  it('uses one language per label', () => {
    expect(holidayLabel('christmas', 'en')).toBe('Merry Christmas');
    expect(holidayLabel('christmas', 'zh')).toBe('圣诞快乐');
    expect(holidayLabel('lunarNewYear', 'zh')).toBe('新春快乐');
  });
});

describe('parseHolidayParams', () => {
  it('reads the variant and a preview date', () => {
    const p = parseHolidayParams('?holiday=B&holidayDate=2027-02-06');
    expect(p.variant).toBe('b');
    expect(p.previewDate && [p.previewDate.getFullYear(), p.previewDate.getMonth(), p.previewDate.getDate()]).toEqual([2027, 1, 6]);
  });

  it('ignores unknown variants and impossible dates', () => {
    expect(parseHolidayParams('?holiday=z').variant).toBeNull();
    expect(parseHolidayParams('?holidayDate=2026-02-30').previewDate).toBeNull();
    expect(parseHolidayParams('?holidayDate=12/25/2026').previewDate).toBeNull();
    expect(parseHolidayParams('?holiday=off').variant).toBe('off');
  });
});

describe('resolveHolidayDecor', () => {
  const christmas = d(2026, 12, 20);
  const none = { variant: null, previewDate: null } as const;

  it('defaults to variant a during a holiday and to nothing otherwise', () => {
    expect(resolveHolidayDecor(christmas, none, true)).toEqual({ holiday: 'christmas', variant: 'a' });
    expect(resolveHolidayDecor(d(2026, 4, 8), none, true)).toBeNull();
  });

  it('respects the preference unless a variant is asked for in the URL', () => {
    expect(resolveHolidayDecor(christmas, none, false)).toBeNull();
    expect(resolveHolidayDecor(christmas, { variant: 'c', previewDate: null }, false)).toEqual({ holiday: 'christmas', variant: 'c' });
    expect(resolveHolidayDecor(christmas, { variant: 'off', previewDate: null }, true)).toBeNull();
  });

  it('previews another date', () => {
    expect(resolveHolidayDecor(d(2026, 4, 8), { variant: 'b', previewDate: d(2027, 2, 6) }, true)).toEqual({ holiday: 'lunarNewYear', variant: 'b' });
  });
});

describe('holiday decor preference', () => {
  beforeEach(() => window.localStorage.clear());

  it('is on by default and remembers off', () => {
    expect(isHolidayDecorEnabled()).toBe(true);
    let events = 0;
    const onEvent = () => { events += 1; };
    window.addEventListener('eol:holiday-decor', onEvent);
    setHolidayDecorEnabled(false);
    window.removeEventListener('eol:holiday-decor', onEvent);
    expect(window.localStorage.getItem(HOLIDAY_DECOR_KEY)).toBe('off');
    expect(isHolidayDecorEnabled()).toBe(false);
    expect(events).toBe(1);
    setHolidayDecorEnabled(true);
    expect(isHolidayDecorEnabled()).toBe(true);
  });
});

describe('parseXmasHatSide', () => {
  it('defaults to the left corner and reads ?xmasHat=left|right', () => {
    expect(parseXmasHatSide('')).toBe('left');
    expect(parseXmasHatSide('?xmasHat=RIGHT')).toBe('right');
    expect(parseXmasHatSide('?xmasHat=left')).toBe('left');
    expect(parseXmasHatSide('?xmasHat=top')).toBe('left');
  });
});
