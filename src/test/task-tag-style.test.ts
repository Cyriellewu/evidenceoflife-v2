import { describe, expect, it } from 'vitest';
import { DEFAULT_TASK_TAG_STYLE, getTaskTagStyle } from '@/lib/taskTagStyle';

describe('?tags= owner comparison switch for task-row tags', () => {
  it('reads a|b|c and falls back to the default (tinted chips, the earlier look)', () => {
    expect(DEFAULT_TASK_TAG_STYLE).toBe('b');
    expect(getTaskTagStyle('?tags=a')).toBe('a');
    expect(getTaskTagStyle('?fixture=stress&tags=C')).toBe('c');
    expect(getTaskTagStyle('?tags=zzz')).toBe('b');
    expect(getTaskTagStyle('')).toBe('b');
  });
});
