import { describe, expect, it } from 'vitest';
import { lockAxis, openProgress, shouldClose } from '@/lib/navSwipe';

describe('lockAxis', () => {
  it('waits until the finger has moved 8px', () => {
    expect(lockAxis(5, 3)).toBeNull();
    expect(lockAxis(-7, 2)).toBeNull();
  });
  it('locks to the dominant axis', () => {
    expect(lockAxis(-12, 3)).toBe('x');
    expect(lockAxis(2, 14)).toBe('y');
  });
});

describe('openProgress', () => {
  it('maps a leftward drag onto 0..1', () => {
    expect(openProgress(0, 300)).toBe(1);
    expect(openProgress(-150, 300)).toBeCloseTo(0.5);
    expect(openProgress(-400, 300)).toBe(0);
    expect(openProgress(50, 300)).toBe(1);
  });
});

describe('shouldClose', () => {
  it('closes past 30% travel', () => {
    expect(shouldClose(0.65, 0)).toBe(true);
    expect(shouldClose(0.8, 0)).toBe(false);
  });
  it('lets a leftward flick close and a rightward flick keep it open', () => {
    expect(shouldClose(0.95, -0.6)).toBe(true);
    expect(shouldClose(0.4, 0.6)).toBe(false);
  });
});
