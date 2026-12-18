import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DONE_SOUND_KEY,
  __resetFeedbackForTests,
  hapticTap,
  isDoneSoundEnabled,
  playDoneTick,
  setDoneSoundEnabled,
} from '@/lib/feedback';

function fakeContext() {
  const param = () => ({
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  });
  const node = () => {
    const n: Record<string, unknown> = { connect: vi.fn(() => n) };
    return n;
  };
  const Ctor = vi.fn(function (this: Record<string, unknown>) {
    this.state = 'suspended';
    this.currentTime = 0;
    this.destination = {};
    this.resume = vi.fn(() => Promise.resolve());
    this.createOscillator = vi.fn(() => ({ ...node(), frequency: param(), start: vi.fn(), stop: vi.fn(), type: 'sine' }));
    this.createGain = vi.fn(() => ({ ...node(), gain: param() }));
  });
  return Ctor;
}

describe('feedback', () => {
  beforeEach(() => {
    window.localStorage.clear();
    __resetFeedbackForTests();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete (window as unknown as Record<string, unknown>).AudioContext;
  });

  it('does not throw without AudioContext', () => {
    expect(() => playDoneTick()).not.toThrow();
  });

  it('defaults to sound on and respects the stored pref', () => {
    expect(isDoneSoundEnabled()).toBe(true);
    setDoneSoundEnabled(false);
    expect(window.localStorage.getItem(DONE_SOUND_KEY)).toBe('off');
    expect(isDoneSoundEnabled()).toBe(false);
    setDoneSoundEnabled(true);
    expect(isDoneSoundEnabled()).toBe(true);
  });

  it('creates and resumes an AudioContext when on', () => {
    const Ctor = fakeContext();
    (window as unknown as Record<string, unknown>).AudioContext = Ctor;
    playDoneTick();
    expect(Ctor).toHaveBeenCalledTimes(1);
  });

  it('creates no AudioContext when the pref is off', () => {
    const Ctor = fakeContext();
    (window as unknown as Record<string, unknown>).AudioContext = Ctor;
    setDoneSoundEnabled(false);
    playDoneTick();
    expect(Ctor).not.toHaveBeenCalled();
  });

  it('hapticTap vibrates when available and is silent otherwise', () => {
    expect(() => hapticTap()).not.toThrow();
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    hapticTap();
    expect(vibrate).toHaveBeenCalledWith(10);
    Object.defineProperty(navigator, 'vibrate', { value: undefined, configurable: true });
  });
});
