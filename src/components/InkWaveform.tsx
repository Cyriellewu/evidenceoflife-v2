import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

const W = 320;
const H = 48;
const MID = H / 2;
const POINTS = 40;
const FRAME_MS = 1000 / 30;
/** How long a burst of speech takes to die back down to the resting breath. */
const DECAY_MS = 900;

/** Seeded 0..1 jitter so the pen never draws a perfectly clean sine. */
function jitter(seed: number, i: number): number {
  const s = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

export interface InkWaveOptions {
  /** 0 = resting breath, 1 = loud speech. */
  amplitude: number;
  /** Travelling phase in radians. */
  phase?: number;
  seed?: number;
  /** Second pass: nudged so the two strokes read as one pen going over a line twice. */
  offset?: number;
}

/**
 * A single wobbly pen line across a W x H box. Pure and deterministic for
 * (amplitude, phase, seed, offset): the same inputs always give the same path.
 */
export function inkWavePath({ amplitude, phase = 0, seed = 1, offset = 0 }: InkWaveOptions): string {
  const a = Math.min(1, Math.max(0, amplitude));
  const swing = 2 + a * (MID - 5);
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= POINTS; i++) {
    const t = i / POINTS;
    // Fade to the baseline at both ends so the line looks lifted on and off the page.
    const env = Math.sin(Math.PI * t) ** 0.7;
    const wave = Math.sin(t * Math.PI * 6 + phase + offset) * 0.7 + Math.sin(t * Math.PI * 11 - phase * 1.3 + seed) * 0.3;
    const wobble = (jitter(seed, i) - 0.5) * (1.2 + a * 2.4);
    pts.push([t * W, MID + env * swing * wave + wobble + offset * 0.6]);
  }
  let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const [px, py] = pts[i - 1];
    const [x, y] = pts[i];
    d += ` Q ${px.toFixed(1)} ${py.toFixed(1)} ${((px + x) / 2).toFixed(1)} ${((py + y) / 2).toFixed(1)}`;
  }
  return d;
}

/** Static line for prefers-reduced-motion: a gentle fixed wave, no travelling phase. */
export function staticInkWavePath(seed = 1): string {
  return inkWavePath({ amplitude: 0.3, phase: 0, seed });
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

interface InkWaveformProps {
  /**
   * Bumps whenever speech is heard (recognition result / speech start). The
   * dictation uses the Web Speech API only, so there is no mic stream to
   * measure; each bump lifts the line and it settles back over ~1s.
   */
  pulse: number;
  seed?: number;
  className?: string;
}

/**
 * Hand-drawn listening indicator. Quiet it breathes; when speech arrives the
 * waves grow. The rAF loop writes the path attribute directly (no React
 * renders), runs at most 30fps and idles while the tab is hidden.
 */
export function InkWaveform({ pulse, seed = 3, className }: InkWaveformProps) {
  const mainRef = useRef<SVGPathElement>(null);
  const echoRef = useRef<SVGPathElement>(null);
  const lastBump = useRef(0);
  const prevPulse = useRef(pulse);
  const reduced = prefersReducedMotion();

  useEffect(() => {
    if (pulse !== prevPulse.current) {
      prevPulse.current = pulse;
      lastBump.current = performance.now();
    }
  }, [pulse]);

  useEffect(() => {
    if (reduced) return;
    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden || now - last < FRAME_MS) return;
      last = now;
      const since = now - lastBump.current;
      const burst = lastBump.current ? Math.max(0, 1 - since / DECAY_MS) : 0;
      const breath = 0.12 + 0.05 * Math.sin(now / 700);
      const amp = Math.min(1, breath + burst * 0.85);
      const phase = now / 220;
      mainRef.current?.setAttribute('d', inkWavePath({ amplitude: amp, phase, seed }));
      echoRef.current?.setAttribute('d', inkWavePath({ amplitude: amp * 0.9, phase, seed: seed + 1, offset: 0.35 }));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [reduced, seed]);

  const rest = reduced ? staticInkWavePath(seed) : inkWavePath({ amplitude: 0.12, seed });
  const rest2 = reduced ? inkWavePath({ amplitude: 0.27, seed: seed + 1, offset: 0.35 }) : inkWavePath({ amplitude: 0.1, seed: seed + 1, offset: 0.35 });
  return (
    <svg
      data-testid="ink-waveform"
      data-motion={reduced ? 'static' : 'live'}
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      aria-hidden
      fill="none"
      className={cn('block h-12 w-full overflow-visible text-primary', reduced && 'animate-pulse', className)}
    >
      <path ref={echoRef} d={rest2} stroke="currentColor" strokeOpacity={0.45} strokeWidth={1.1} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      <path ref={mainRef} d={rest} stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
