import { describe, expect, it } from 'vitest';
import { buildRecapSummary, RECAP_SUMMARY_MAX, type RecapSummaryMoment, type RecapSummaryTodo } from '@/lib/recapSummary';

const at = (h: number) => new Date(2026, 5, 10, h, 0).toISOString();
const mom = (h: number, over: Partial<RecapSummaryMoment> = {}): RecapSummaryMoment => ({
  text: 'note', tags: [], photos: [], createdAt: at(h), ...over,
});
const todo = (h: number, over: Partial<RecapSummaryTodo> = {}): RecapSummaryTodo => ({
  title: 'task', tags: [], is_completed: true, created_at: at(h), ...over,
});

describe('buildRecapSummary', () => {
  it('returns null for an empty day', () => {
    expect(buildRecapSummary({ moments: [], todos: [], lang: 'en' })).toBeNull();
    expect(buildRecapSummary({ moments: [], todos: [todo(9, { is_completed: false })], lang: 'zh' })).toBeNull();
  });

  it('en: period, category, done tasks and a special place', () => {
    const s = buildRecapSummary({
      moments: [
        mom(8, { tags: ['work'] }),
        mom(9, { tags: ['work'] }),
        mom(10, { isSpecial: true, location: { name: 'Cathedral Gardens' } }),
      ],
      todos: [todo(9, { tags: ['work'] }), todo(10), todo(11)],
      lang: 'en',
    });
    expect(s).toBe('A work-heavy morning, 3 tasks done, out at Cathedral Gardens.');
  });

  it('zh: same day in Chinese', () => {
    const s = buildRecapSummary({
      moments: [mom(8, { tags: ['work'] }), mom(9, { tags: ['work'] }), mom(10, { isSpecial: true, location: { name: 'Cathedral Gardens' } })],
      todos: [todo(9), todo(10), todo(11)],
      lang: 'zh',
    });
    expect(s).toBe('上午以工作为主，完成 3 件事，去了 Cathedral Gardens。');
  });

  it('uses the most visited place when none is special, and singular task', () => {
    const s = buildRecapSummary({
      moments: [
        mom(14, { tags: ['study'], location: { name: 'Library' } }),
        mom(15, { tags: ['study'], location: { name: 'Library' } }),
        mom(16, { location: { name: 'Cafe' } }),
      ],
      todos: [todo(15)],
      lang: 'en',
    });
    expect(s).toBe('A study-heavy afternoon, 1 task done, out at Library.');
  });

  it('mentions photos only from three up, counting unique photos', () => {
    const base = { moments: [mom(20, { photos: ['a', 'b'] })], todos: [] as RecapSummaryTodo[] };
    expect(buildRecapSummary({ ...base, lang: 'en' })).not.toMatch(/photos/);
    const s = buildRecapSummary({ moments: [mom(20, { photos: ['a', 'b', 'c'] }), mom(21, { photos: ['c', 'd'] })], todos: [], lang: 'en' });
    expect(s).toBe('Mostly evening, 4 photos.');
    expect(buildRecapSummary({ moments: [mom(20, { photos: ['a', 'b', 'c'] })], todos: [], lang: 'zh' })).toBe('晚上比较活跃，3 张照片。');
  });

  it('never invents a place or a task count', () => {
    const s = buildRecapSummary({ moments: [mom(9), mom(10)], todos: [], lang: 'en' })!;
    expect(s).not.toMatch(/out at|task|photo/);
    expect(buildRecapSummary({ moments: [mom(9)], todos: [], lang: 'zh' })).not.toMatch(/去了|完成/);
  });

  it('stays within the length cap by shortening a long place name', () => {
    const long = 'The Extraordinarily Long Named Botanical Gardens and Conservatory of the North';
    for (const lang of ['en', 'zh']) {
      const s = buildRecapSummary({
        moments: [mom(9, { tags: ['work'], isSpecial: true, location: { name: long } }), mom(10, { tags: ['work'] })],
        todos: [todo(9), todo(10), todo(11)],
        lang,
      })!;
      expect(s.length).toBeLessThanOrEqual(RECAP_SUMMARY_MAX);
      expect(s).toContain('…');
    }
  });
});
