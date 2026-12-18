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

  it('English: names the earliest entry first and the latest last', () => {
    const story = buildLocalLifeReplay(newestFirst, 'en')!;
    expect(story).toContain('\u201cDine\u201d');
    expect(story).toContain('\u201cCozy\u201d');
    expect(story.indexOf('Dine')).toBeLessThan(story.indexOf('Cozy'));
  });

  it('Chinese: names the earliest entry first and the latest last', () => {
    const story = buildLocalLifeReplay(zhNewestFirst, 'zh')!;
    expect(story).toContain('「早餐」');
    expect(story).toContain('「安静的咖啡馆」');
    expect(story.indexOf('「早餐」')).toBeLessThan(story.indexOf('「安静的咖啡馆」'));
  });

  it('gives the same story whatever order the events arrive in', () => {
    expect(buildLocalLifeReplay([...newestFirst].reverse(), 'en')).toBe(buildLocalLifeReplay(newestFirst, 'en'));
  });
});
