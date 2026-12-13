import { describe, expect, it } from 'vitest';
import { buildLocalLifeReplay, sortReplayEvents } from '@/components/views/today/todayHelpers';

// The Today timeline is listed newest-first, so the events arrive reversed.
const newestFirst = [
  { time: '18:00', title: 'Cozy', duration: '30m' },
  { time: '12:00', title: 'Park walk', duration: '20m' },
  { time: '09:30', title: 'Dine', duration: '40m' },
];
const zhNewestFirst = [
  { time: '18:00', title: '安静的咖啡馆', duration: '30m' },
  { time: '12:00', title: '好可爱宝宝', duration: '20m' },
  { time: '09:30', title: '早餐', duration: '40m' },
];

describe('Look back summary reads chronologically', () => {
  it('sorts earliest first and keeps ties and untimed entries in place', () => {
    expect(sortReplayEvents(newestFirst).map(e => e.time)).toEqual(['09:30', '12:00', '18:00']);
    const tied = [{ time: '10:00', title: 'a' }, { time: '10:00', title: 'b' }, { time: '', title: 'c' }];
    expect(sortReplayEvents(tied).map(e => e.title)).toEqual(['a', 'b', 'c']);
  });

  it('English: starts at the earliest entry and ends on the latest', () => {
    const story = buildLocalLifeReplay(newestFirst, 'en')!;
    expect(story).toContain('You started with Dine at 09:30');
    expect(story).toContain('moved through Park walk');
    expect(story).toContain('wrapped with Cozy');
    expect(story.indexOf('Dine')).toBeLessThan(story.indexOf('Park walk'));
    expect(story.indexOf('Park walk')).toBeLessThan(story.indexOf('Cozy'));
  });

  it('Chinese: starts at 09:30 and ends on the latest', () => {
    const story = buildLocalLifeReplay(zhNewestFirst, 'zh')!;
    expect(story).toContain('09:30从「早餐」开始');
    expect(story).toContain('中间经过「好可爱宝宝」');
    expect(story).toContain('最后落在「安静的咖啡馆」');
  });

  it('gives the same story whatever order the events arrive in', () => {
    expect(buildLocalLifeReplay([...newestFirst].reverse(), 'en')).toBe(buildLocalLifeReplay(newestFirst, 'en'));
  });
});
