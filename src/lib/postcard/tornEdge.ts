import { makeRng } from './prng';

export interface Pt { x: number; y: number }
export interface Fibre { x1: number; y1: number; x2: number; y2: number; alpha: number; width: number }

/** Smooth 1D value noise, one octave. */
function octave(rng: () => number, count: number): (t: number) => number {
  const vals = Array.from({ length: count + 2 }, () => rng() * 2 - 1);
  return (t) => {
    const f = t * count;
    const i = Math.floor(f);
    const u = f - i;
    const s = u * u * (3 - 2 * u);
    return vals[i] * (1 - s) + vals[i + 1] * s;
  };
}

/**
 * A hand-torn edge as a polyline from x=0 to x=width around baseY: slow waves,
 * medium wobble and fine jitter, plus the odd small bite. Deterministic per seed.
 */
export function tornEdgePoints(seed: number, width: number, baseY: number, amp = 16, step = 5): Pt[] {
  const rng = makeRng(seed);
  const slow = octave(rng, 5);
  const mid = octave(rng, 22);
  const fine = octave(rng, 110);
  const pts: Pt[] = [];
  const n = Math.ceil(width / step);
  for (let i = 0; i <= n; i++) {
    const x = Math.min(width, i * step);
    const t = x / width;
    let y = baseY + slow(t) * amp + mid(t) * amp * 0.45 + fine(t) * amp * 0.22;
    if (rng() < 0.02) y += (rng() - 0.3) * amp * 0.9;
    pts.push({ x, y });
  }
  return pts;
}

/** Short paper fibres standing off the torn edge, pointing down into the margin. */
export function tornFibres(seed: number, edge: Pt[], count = 150): Fibre[] {
  const rng = makeRng(seed ^ 0x9e3779b9);
  const out: Fibre[] = [];
  for (let i = 0; i < count; i++) {
    const p = edge[Math.floor(rng() * edge.length)];
    const len = 4 + rng() * 13;
    const ang = Math.PI / 2 + (rng() - 0.5) * 2.1;
    out.push({
      x1: p.x,
      y1: p.y,
      x2: p.x + Math.cos(ang) * len,
      y2: p.y + Math.sin(ang) * len,
      alpha: 0.35 + rng() * 0.45,
      width: 0.8 + rng() * 1.1,
    });
  }
  return out;
}
