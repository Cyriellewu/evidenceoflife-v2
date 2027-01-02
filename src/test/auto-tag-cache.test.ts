import { beforeEach, describe, expect, it } from 'vitest';
import { __autoClassifyCache, autoClassifyTag, classifyTitle } from '@/lib/autoTag';

const TITLES = [
  'Prepare for Amazon interview',
  '看amazon面试有没有什么面经',
  'Buy groceries',
  'Dentist appointment',
  '买菜做饭',
  'Flight to Tokyo',
  'random words',
  '',
  '  ',
  'AML quiz',
];

describe('autoClassifyTag cache', () => {
  beforeEach(() => __autoClassifyCache.clear());

  it('returns exactly what the uncached scan returns, first and second time', () => {
    for (const t of TITLES) {
      const expected = classifyTitle(t);
      expect(autoClassifyTag(t)).toBe(expected);
      expect(autoClassifyTag(t)).toBe(expected);
    }
  });

  it('caches undefined results too', () => {
    autoClassifyTag('random words');
    expect(__autoClassifyCache.size()).toBe(1);
    autoClassifyTag('random words');
    expect(__autoClassifyCache.size()).toBe(1);
  });

  it('stays bounded, dropping the least recently used title', () => {
    autoClassifyTag('keep me');
    for (let i = 0; i < __autoClassifyCache.max + 50; i += 1) {
      autoClassifyTag(`title ${i}`);
      if (i % 10 === 0) autoClassifyTag('keep me');
    }
    expect(__autoClassifyCache.size()).toBe(__autoClassifyCache.max);
    expect(__autoClassifyCache.has('keep me')).toBe(true);
    expect(__autoClassifyCache.has('title 0')).toBe(false);
  });
});
