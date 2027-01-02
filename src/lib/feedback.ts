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

/**
 * Create the AudioContext soon after the first interaction, off the tap that
 * needs it: building it inside the first tick cost ~127ms of that tap's
 * handler (smoothness audit #4). It is created on idle after the first
 * pointerdown / keydown (the page has user activation by then, so it can
 * start), and resumed in the tick itself if the browser suspended it.
 */
export function warmUpAudio(): void {
  try {
    if (typeof window === 'undefined' || ctx || !isDoneSoundEnabled()) return;
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (idle) idle(() => { getContext(); }, { timeout: 1000 });
    else window.setTimeout(() => { getContext(); }, 50);
  } catch {
    /* warming is best effort */
  }
}

if (typeof window !== 'undefined') {
  const opts = { once: true, passive: true, capture: true } as const;
  const warm = () => {
    window.removeEventListener('pointerdown', warm, opts);
    window.removeEventListener('keydown', warm, opts);
    warmUpAudio();
  };
  window.addEventListener('pointerdown', warm, opts);
  window.addEventListener('keydown', warm, opts);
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
