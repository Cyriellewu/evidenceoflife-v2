import { describe, expect, it } from 'vitest';
import { DEFAULT_ARTWORK_LAYOUT, getArtworkLayout } from '@/lib/artworkLayout';

describe('getArtworkLayout (?artwork=a|b|c owner comparison)', () => {
  it('reads a, b or c from the query, any case', () => {
    expect(getArtworkLayout('?artwork=a')).toBe('a');
    expect(getArtworkLayout('?artwork=B')).toBe('b');
    expect(getArtworkLayout('?fixture=stress&artwork=c')).toBe('c');
  });

  it('falls back to the default for anything else', () => {
    expect(DEFAULT_ARTWORK_LAYOUT).toBe('a');
    expect(getArtworkLayout('')).toBe('a');
    expect(getArtworkLayout('?artwork=z')).toBe('a');
  });
});
