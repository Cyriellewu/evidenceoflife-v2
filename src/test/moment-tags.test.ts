import { describe, expect, it } from 'vitest';
import { getMomentDisplayTags, isKeepsakeMoment, withoutKeepsakeTag } from '@/lib/momentTags';

describe('keepsake tag', () => {
  it('is plumbing: never shown as an evidence label, while real tags stay', () => {
    expect(getMomentDisplayTags(['keepsake', 'food', 'focus-session'])).toEqual(['food']);
  });

  it('marks keepsake moments and can be stripped for category lookups', () => {
    expect(isKeepsakeMoment(['coffee', 'keepsake'])).toBe(true);
    expect(isKeepsakeMoment(['coffee'])).toBe(false);
    expect(isKeepsakeMoment(undefined)).toBe(false);
    expect(withoutKeepsakeTag(['keepsake', 'coffee'])).toEqual(['coffee']);
    expect(withoutKeepsakeTag(undefined)).toBeUndefined();
  });
});
