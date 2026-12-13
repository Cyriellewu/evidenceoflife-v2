import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HAPTICS_KEY, __resetHapticsForTests, swipeHaptic, warmUpHaptics } from '@/lib/haptics';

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

  it('is not gated on prefers-reduced-motion (that is about animation, not haptics)', () => {
    setReducedMotion(true);
    swipeHaptic();
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });

  it('keeps the switch as a real on-screen control (not display:none, not off-screen)', () => {
    swipeHaptic();
    const label = document.querySelector('input[switch]')!.closest('label') as HTMLLabelElement;
    expect(label.style.display).not.toBe('none');
    expect(label.style.left).not.toBe('-9999px');
    expect(label.style.width).toBe('44px');
    expect(label.isConnected).toBe(true);
  });

  it('warmUpHaptics builds the switch before the first swipe and skips it when vibrate exists', () => {
    warmUpHaptics();
    expect(document.querySelectorAll('input[switch]')).toHaveLength(1);
    __resetHapticsForTests();
    Object.defineProperty(navigator, 'vibrate', { value: vi.fn(), configurable: true, writable: true });
    warmUpHaptics();
    expect(document.querySelector('input[switch]')).toBeNull();
  });

  it('never throws', () => {
    clickSpy.mockImplementation(() => { throw new Error('boom'); });
    expect(() => swipeHaptic()).not.toThrow();
    Object.defineProperty(navigator, 'vibrate', { value: () => { throw new Error('x'); }, configurable: true, writable: true });
    expect(() => swipeHaptic()).not.toThrow();
  });
});
