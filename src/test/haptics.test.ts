import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HAPTICS_KEY, __resetHapticsForTests, swipeHaptic } from '@/lib/haptics';

function setReducedMotion(on: boolean) {
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({
    matches: on && q.includes('reduce'),
    media: q,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

describe('swipeHaptic', () => {
  let clickSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    window.localStorage.clear();
    __resetHapticsForTests();
    setReducedMotion(false);
    Object.defineProperty(navigator, 'vibrate', { value: undefined, configurable: true, writable: true });
    clickSpy = vi.spyOn(HTMLLabelElement.prototype, 'click');
  });
  afterEach(() => {
    clickSpy.mockRestore();
    __resetHapticsForTests();
  });

  it('creates one hidden switch and clicks its label each call', () => {
    swipeHaptic();
    swipeHaptic();
    const inputs = document.querySelectorAll('input[type="checkbox"][switch]');
    expect(inputs).toHaveLength(1);
    const label = inputs[0].closest('label') as HTMLLabelElement;
    expect(label.getAttribute('aria-hidden')).toBe('true');
    expect(label.style.pointerEvents).toBe('none');
    expect((inputs[0] as HTMLInputElement).tabIndex).toBe(-1);
    expect(clickSpy).toHaveBeenCalledTimes(2);
  });

  it('prefers navigator.vibrate when available', () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true, writable: true });
    swipeHaptic();
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(clickSpy).not.toHaveBeenCalled();
  });

  it('does nothing when opted out', () => {
    window.localStorage.setItem(HAPTICS_KEY, 'off');
    swipeHaptic();
    expect(clickSpy).not.toHaveBeenCalled();
    expect(document.querySelector('input[switch]')).toBeNull();
  });

  it('does nothing under prefers-reduced-motion', () => {
    setReducedMotion(true);
    swipeHaptic();
    expect(clickSpy).not.toHaveBeenCalled();
  });

  it('never throws', () => {
    clickSpy.mockImplementation(() => { throw new Error('boom'); });
    expect(() => swipeHaptic()).not.toThrow();
    Object.defineProperty(navigator, 'vibrate', { value: () => { throw new Error('x'); }, configurable: true, writable: true });
    expect(() => swipeHaptic()).not.toThrow();
  });
});
