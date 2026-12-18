// Pure contour tracing, smoothing and "marker wobble" for the sticker outline.

import type { Mask } from './mask';

export interface Point {
  x: number;
  y: number;
}

/** Small deterministic PRNG (mulberry32) so a seed always gives the same wobble. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Trace the boundaries of a binary mask along pixel edges. Returns closed
 * loops of integer pixel-corner coordinates. Outer boundaries and holes are
 * both returned (fill with even-odd).
 */
export function traceContours(mask: Mask): Point[][] {
  const { width: w, height: h, data } = mask;
  const filled = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && data[y * w + x] === 1;
  const stride = w + 1;
  const key = (x: number, y: number) => y * stride + x;
  // Directed edges with the filled pixel on the left-hand side (y down).
  const edges = new Map<number, number[]>();
  const add = (x0: number, y0: number, x1: number, y1: number) => {
    const k = key(x0, y0);
    const list = edges.get(k);
    const end = key(x1, y1);
    if (list) list.push(end);
    else edges.set(k, [end]);
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!data[y * w + x]) continue;
      if (!filled(x, y - 1)) add(x, y, x + 1, y); // top, heading right
      if (!filled(x + 1, y)) add(x + 1, y, x + 1, y + 1); // right, heading down
      if (!filled(x, y + 1)) add(x + 1, y + 1, x, y + 1); // bottom, heading left
      if (!filled(x - 1, y)) add(x, y + 1, x, y); // left, heading up
    }
  }

  const loops: Point[][] = [];
  for (const [startKey] of edges) {
    for (;;) {
      const outs = edges.get(startKey);
      if (!outs || outs.length === 0) break;
      const loop: Point[] = [];
      let cur = startKey;
      for (;;) {
        loop.push({ x: cur % stride, y: Math.floor(cur / stride) });
        const list = edges.get(cur);
        if (!list || list.length === 0) break;
        const next = list.pop() as number;
        cur = next;
        if (cur === startKey) break;
      }
      if (loop.length >= 4) loops.push(loop);
    }
  }
  return loops;
}

/** Signed area (shoelace). Positive when the loop runs clockwise on screen (y down). */
export function signedArea(pts: Point[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

function perpDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  return Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x) / len;
}

function rdp(pts: Point[], eps: number): Point[] {
  if (pts.length < 3) return pts;
  let maxD = 0;
  let idx = 0;
  const a = pts[0];
  const b = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) {
    const d = perpDistance(pts[i], a, b);
    if (d > maxD) {
      maxD = d;
      idx = i;
    }
  }
  if (maxD <= eps) return [a, b];
  const left = rdp(pts.slice(0, idx + 1), eps);
  const right = rdp(pts.slice(idx), eps);
  return left.slice(0, -1).concat(right);
}

/** Douglas-Peucker for a closed loop: split at two far-apart points so the seam is not special. */
export function simplifyClosed(pts: Point[], eps: number): Point[] {
  if (pts.length < 6) return pts.slice();
  const half = Math.floor(pts.length / 2);
  const a = rdp(pts.slice(0, half + 1), eps);
  const b = rdp(pts.slice(half).concat(pts[0]), eps);
  return a.slice(0, -1).concat(b.slice(0, -1));
}

/** Chaikin corner cutting on a closed loop. */
export function smoothClosed(pts: Point[], iterations = 2): Point[] {
  let cur = pts;
  for (let it = 0; it < iterations; it++) {
    const next: Point[] = [];
    for (let i = 0; i < cur.length; i++) {
      const p = cur[i];
      const q = cur[(i + 1) % cur.length];
      next.push({ x: 0.75 * p.x + 0.25 * q.x, y: 0.75 * p.y + 0.25 * q.y });
      next.push({ x: 0.25 * p.x + 0.75 * q.x, y: 0.25 * p.y + 0.75 * q.y });
    }
    cur = next;
  }
  return cur;
}

/** Resample a closed loop to roughly even spacing. */
export function resampleClosed(pts: Point[], spacing: number): Point[] {
  const n = pts.length;
  if (n < 3) return pts.slice();
  const lens: number[] = [];
  let total = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % n];
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    lens.push(d);
    total += d;
  }
  const count = Math.max(8, Math.round(total / spacing));
  const step = total / count;
  const out: Point[] = [];
  let seg = 0;
  let segStart = 0;
  for (let k = 0; k < count; k++) {
    const target = k * step;
    while (seg < n - 1 && segStart + lens[seg] < target) {
      segStart += lens[seg];
      seg++;
    }
    const t = lens[seg] === 0 ? 0 : (target - segStart) / lens[seg];
    const p = pts[seg];
    const q = pts[(seg + 1) % n];
    out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
  }
  return out;
}

export interface WobbleOptions {
  /** Peak displacement in pixels. */
  amplitude: number;
  /** Rough wavelength of the main wobble in pixels. */
  wavelength: number;
  seed: number;
}

/**
 * Displace a closed loop along its outward normal with a few seeded sine waves
 * whose frequencies are whole numbers per loop, so the seam closes exactly.
 * Same seed + same input = same output.
 */
export function wobbleClosed(pts: Point[], opts: WobbleOptions): Point[] {
  const n = pts.length;
  if (n < 3 || opts.amplitude <= 0) return pts.map((p) => ({ ...p }));
  const rand = seededRandom(opts.seed);
  const cum: number[] = [0];
  for (let i = 1; i <= n; i++) {
    const p = pts[i - 1];
    const q = pts[i % n];
    cum.push(cum[i - 1] + Math.hypot(q.x - p.x, q.y - p.y));
  }
  const total = cum[n];
  const baseK = Math.max(3, Math.round(total / opts.wavelength));
  const waves = [
    { k: baseK, amp: 0.55, phase: rand() * Math.PI * 2 },
    { k: Math.round(baseK * 1.9) + 1, amp: 0.3, phase: rand() * Math.PI * 2 },
    { k: Math.round(baseK * 3.7) + 2, amp: 0.15, phase: rand() * Math.PI * 2 },
  ];
  // Clockwise-on-screen loops (positive signed area, y down) have the outward normal at (dy, -dx).
  const sign = signedArea(pts) >= 0 ? 1 : -1;
  return pts.map((p, i) => {
    const prev = pts[(i - 1 + n) % n];
    const next = pts[(i + 1) % n];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const tl = Math.hypot(tx, ty) || 1;
    const nx = (sign * ty) / tl;
    const ny = (-sign * tx) / tl;
    const s = (2 * Math.PI * cum[i]) / total;
    let v = 0;
    for (const w of waves) v += w.amp * Math.sin(w.k * s + w.phase);
    const d = opts.amplitude * v;
    return { x: p.x + nx * d, y: p.y + ny * d };
  });
}

export interface OutlineShapeOptions {
  simplify?: number;
  smoothing?: number;
  spacing?: number;
  wobble?: WobbleOptions;
  /** Loops with fewer pixels of area than this are dropped as specks. */
  minArea?: number;
}

/** Full pipeline: mask -> traced loops -> simplified -> smoothed -> resampled -> wobbled. */
export function buildOutlineLoops(mask: Mask, opts: OutlineShapeOptions): Point[][] {
  const loops = traceContours(mask);
  const out: Point[][] = [];
  loops.forEach((loop, i) => {
    if (Math.abs(signedArea(loop)) < (opts.minArea ?? 16)) return;
    let pts = simplifyClosed(loop, opts.simplify ?? 1.2);
    pts = smoothClosed(pts, opts.smoothing ?? 2);
    pts = resampleClosed(pts, opts.spacing ?? 3);
    if (opts.wobble) pts = wobbleClosed(pts, { ...opts.wobble, seed: opts.wobble.seed + i * 7919 });
    out.push(pts);
  });
  return out;
}
