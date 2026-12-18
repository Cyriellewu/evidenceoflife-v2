/**
 * Tiny completion feedback: a soft synthesized "tick" (WebAudio, no audio file)
 * and a short haptic. Sound is gated by a localStorage preference (default on).
 * A settings toggle should call `setDoneSoundEnabled` (Settings > Preferences).
 */

export const DONE_SOUND_KEY = 'eol.sound.done';

export function isDoneSoundEnabled(): boolean {
  try {
    return window.localStorage.getItem(DONE_SOUND_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setDoneSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(DONE_SOUND_KEY, enabled ? 'on' : 'off');
  } catch {
    /* storage unavailable: preference just does not persist */
  }
}

type AudioCtor = typeof AudioContext;
let ctx: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (ctx) return ctx;
  const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
  } catch {
    ctx = null;
  }
  return ctx;
}

/** Call from a user gesture (e.g. the checkbox click) so iOS lets audio start. */
export function playDoneTick(): void {
  try {
    if (typeof window === 'undefined' || !isDoneSoundEnabled()) return;
    const ac = getContext();
    if (!ac) return;
    if (ac.state === 'suspended') void ac.resume().catch(() => {});
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1200, t);
    osc.frequency.exponentialRampToValueAtTime(900, t + 0.04);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.06, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    osc.connect(gain).connect(ac.destination);
    osc.start(t);
    osc.stop(t + 0.05);
  } catch {
    /* feedback must never break completing a task */
  }
}

/** Android vibrates; iOS Safari has no vibrate API, so this is a silent no-op. */
export function hapticTap(): void {
  try {
    if (typeof navigator !== 'undefined') navigator.vibrate?.(10);
  } catch {
    /* ignore */
  }
}

/** Test helper: drop the cached context. */
export function __resetFeedbackForTests(): void {
  ctx = null;
}
