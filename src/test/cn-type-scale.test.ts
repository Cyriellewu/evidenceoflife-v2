import { describe, expect, it } from 'vitest';
import { cn } from '@/lib/utils';

describe('cn with the type scale', () => {
  it('treats scale keys as font sizes (last one wins)', () => {
    expect(cn('text-caption', 'text-body')).toBe('text-body');
  });

  it('does not confuse a scale size with a text colour', () => {
    expect(cn('text-body', 'text-muted-foreground')).toBe('text-body text-muted-foreground');
  });
});
