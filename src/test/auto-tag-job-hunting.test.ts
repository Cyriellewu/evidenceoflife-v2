import { describe, it, expect } from 'vitest';
import { autoClassifyTag } from '@/lib/autoTag';

describe('job hunting is work, even with a shop name in it (owner: "到底为啥算shopping")', () => {
  it.each([
    '看amazon面试有没有什么面经',
    '看一下doordash的面试内容',
    'amazon OA',
    'prep amazon interview',
    '改简历',
    '内推 google',
  ])('%s → work', (title) => {
    expect(autoClassifyTag(title)).toBe('work');
  });

  it('buying on amazon is still shopping', () => {
    expect(autoClassifyTag('buy charger on amazon')).toBe('shopping');
    expect(autoClassifyTag('amazon 下单')).toBe('shopping');
  });
});
