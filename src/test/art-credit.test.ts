import { describe, expect, it } from 'vitest';
import { DEFAULT_ART_CREDIT, getArtCreditPlacement } from '@/lib/artCredit';

describe('getArtCreditPlacement (?artCredit owner comparison)', () => {
  it('reads inside-top from the query string', () => {
    expect(getArtCreditPlacement('?artCredit=inside-top')).toBe('inside-top');
    expect(getArtCreditPlacement('?fixture=stress&artCredit=TOP')).toBe('inside-top');
  });

  it('defaults to inside-bottom', () => {
    expect(DEFAULT_ART_CREDIT).toBe('inside-bottom');
    expect(getArtCreditPlacement('')).toBe('inside-bottom');
    expect(getArtCreditPlacement('?artCredit=under')).toBe('inside-bottom');
    expect(getArtCreditPlacement('?artwork=b')).toBe('inside-bottom');
  });
});
