import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * Hand-drawn outlines for timeline blocks. Unlike the shared feTurbulence
 * wobble (a filter that nudges a straight CSS border by a pixel or two), the
 * stroke here is an actual pencilled path: every edge bows a little, the four
 * corners have their own radius, a second lighter pass overshoots like a
 * re-traced line, and dashed outlines get uneven dashes. Everything derives
 * from a string `seed` (the block id), so a block looks the same on every
 * render and every reload. No filter, no animation: cheap and
 * reduced-motion safe.
 */

/** FNV-1a: small, stable string -> uint32. */
export function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32: tiny seeded PRNG returning [0, 1). */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Radii = [number, number, number, number];

/** Per-corner radii (tl, tr, br, bl): the base radius, each corner 55%..145% of it. */
export function sketchCornerRadii(seed: string, radius: number): Radii {
  const rand = rng(hashSeed(`${seed}:corners`));
  const r = (): number => Math.round(radius * (0.55 + rand() * 0.9) * 10) / 10;
  return [r(), r(), r(), r()];
}

/** The same radii as a CSS `border-radius` value, so fills match the drawn outline. */
export function sketchRadiusCss(seed: string, radius: number): string {
  return sketchCornerRadii(seed, radius).map(v => `${v}px`).join(' ');
}

/** Uneven dash lengths and gaps around a base "dash gap" pattern. */
export function sketchDashArray(seed: string, base: string): string {
  const [d, g] = base.split(/\s+/).map(Number);
  const rand = rng(hashSeed(`${seed}:dash`));
  const out: string[] = [];
  for (let i = 0; i < 6; i++) {
    out.push((d * (0.6 + rand() * 0.8)).toFixed(1), (g * (0.7 + rand() * 0.7)).toFixed(1));
  }
  return out.join(' ');
}

type Pt = [number, number];

/** Points around a rounded rectangle, clockwise from the top-left, each nudged off the true edge. */
function outlinePoints(w: number, h: number, radii: Radii, amp: number, rand: () => number): Pt[] {
  const [tl, tr, br, bl] = radii.map(r => Math.min(r, w / 2, h / 2)) as Radii;
  const pts: Pt[] = [];
  const j = (scale = 1) => (rand() * 2 - 1) * amp * scale;
  const edge = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.max(1, Math.round(len / 34));
    // Interior samples only; the corner arcs own the end points.
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const o = j();
      pts.push([x0 + (x1 - x0) * t + nx * o, y0 + (y1 - y0) * t + ny * o]);
    }
  };
  const corner = (cx: number, cy: number, r: number, a0: number) => {
    for (let k = 0; k <= 2; k++) {
      const a = a0 + (k * Math.PI) / 4;
      const o = j(0.7);
      pts.push([cx + Math.cos(a) * (r + o), cy + Math.sin(a) * (r + o)]);
    }
  };
  corner(tl, tl, tl, Math.PI);
  edge(tl, 0, w - tr, 0, 0, 1);
  corner(w - tr, tr, tr, -Math.PI / 2);
  edge(w, tr, w, h - br, -1, 0);
  corner(w - br, h - br, br, 0);
  edge(w - br, h, bl, h, 0, -1);
  corner(bl, h - bl, bl, Math.PI / 2);
  edge(0, h - bl, 0, tl, 1, 0);
  return pts;
}

/** Catmull-Rom through `pts` as cubic Beziers; closed loops wrap, open runs clamp at the ends. */
function spline(pts: Pt[], closed: boolean): string {
  const n = pts.length;
  const at = (i: number): Pt => (closed ? pts[(i + n) % n] : pts[Math.min(n - 1, Math.max(0, i))]);
  const f = (v: number) => v.toFixed(1);
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return closed ? `${d}Z` : d;
}

/**
 * Pure path builder (exported for tests). `main` is the closed, wobbly frame;
 * `retrace` is a lighter second pass over about two thirds of it.
 */
export function sketchOutlinePaths(w: number, h: number, seed: string, radius: number, amp = 1.1) {
  const inset = 1;
  const iw = Math.max(8, w - inset * 2);
  const ih = Math.max(8, h - inset * 2);
  const radii = sketchCornerRadii(seed, radius);
  const shift = (pts: Pt[]): Pt[] => pts.map(([x, y]) => [x + inset, y + inset]);
  const main = spline(shift(outlinePoints(iw, ih, radii, amp, rng(hashSeed(`${seed}:a`)))), true);
  const second = shift(outlinePoints(iw, ih, radii, amp * 1.5, rng(hashSeed(`${seed}:b`))));
  const start = Math.floor(rng(hashSeed(`${seed}:c`))() * second.length);
  const run = Math.max(4, Math.round(second.length * 0.66));
  const slice: Pt[] = [];
  for (let i = 0; i < run; i++) slice.push(second[(start + i) % second.length]);
  return { main, retrace: spline(slice, false) };
}

const FALLBACK = { w: 120, h: 40 };

export function SketchOutline({
  seed,
  color,
  radius = 8,
  width = 1.5,
  dash,
  className,
}: {
  /** Stable per-block key (usually the block id): same seed, same drawing. */
  seed: string;
  color: string;
  radius?: number;
  /** Stroke width in px. */
  width?: number;
  /** Base dash pattern such as "7 5"; dashes are jittered per seed. Omit for a solid pencil line. */
  dash?: string;
  className?: string;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState(FALLBACK);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => {
      const parent = el.parentElement;
      const rect = el.getBoundingClientRect();
      const w = Math.round((parent?.offsetWidth || rect.width) || FALLBACK.w);
      const h = Math.round((parent?.offsetHeight || rect.height) || FALLBACK.h);
      setSize(prev => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    if (el.parentElement) ro.observe(el.parentElement);
    return () => ro.disconnect();
  }, []);

  const paths = useMemo(
    () => sketchOutlinePaths(size.w, size.h, seed, radius, dash ? 1.3 : 1.1),
    [size.w, size.h, seed, radius, dash],
  );
  const dashArray = useMemo(() => (dash ? sketchDashArray(seed, dash) : undefined), [seed, dash]);

  return (
    <svg
      ref={ref}
      data-testid="doodle-block-outline"
      data-handdrawn="sketch"
      data-seed={seed}
      data-dashed={dash ? 'true' : 'false'}
      aria-hidden
      className={cn('pointer-events-none absolute inset-0 h-full w-full overflow-visible', className)}
      viewBox={`0 0 ${size.w} ${size.h}`}
      fill="none"
    >
      <path
        data-sketch="main"
        d={paths.main}
        stroke={color}
        strokeWidth={dash ? width * 1.25 : width * 1.1}
        strokeDasharray={dashArray}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {!dash && (
        <path
          data-sketch="retrace"
          d={paths.retrace}
          stroke={color}
          strokeOpacity={0.5}
          strokeWidth={Math.max(0.8, width * 0.6)}
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}
