import React, { useMemo } from 'react';

// Deterministic PRNG (mulberry32) — same seed → same sparkle pattern every mount.
// Prevents "positions jump on rerender" while still giving each burst its own layout.
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

interface SparkleBurstProps {
  seed: string;
  count?: number;
  color?: string;
  oneShot?: boolean;
}

export type CssVarStyle = React.CSSProperties & Record<`--${string}`, string>;

export const SparkleBurst = React.memo(function SparkleBurst({ seed, count = 16, color, oneShot }: SparkleBurstProps) {
  const sparkles = useMemo(() => {
    const rnd = mulberry32(hashSeed(seed));
    const out: Array<{ sx: number; sy: number; size: number; dx: number; dy: number; rot: number; dur: number; delay: number }> = [];
    // Container is inset:-24px around the block. In this container's coord system
    // the block occupies roughly [16%, 84%] of both axes. We want sparkles to land
    // OUTSIDE that inner rect (halo ring), so we sample uniformly in [0, 100] and
    // reject samples that fall inside the inner block area.
    const INNER_MIN = 16;
    const INNER_MAX = 84;
    let attempts = 0;
    while (out.length < count && attempts < count * 20) {
      attempts++;
      const sx = rnd() * 100;
      const sy = rnd() * 100;
      const insideBlock =
        sx > INNER_MIN && sx < INNER_MAX && sy > INNER_MIN && sy < INNER_MAX;
      if (insideBlock) continue;
      const size = 2.5 + rnd() * 3.5;
      // Drift outward from block: push away from center on both axes.
      const cx = 50, cy = 50;
      const outX = sx < cx ? -1 : 1;
      const outY = sy < cy ? -1 : 1;
      const dx = outX * (4 + rnd() * 10);   // 4-14px outward horizontally
      const dy = outY * (4 + rnd() * 12);   // 4-16px outward vertically
      const rot = (rnd() - 0.5) * 300;
      const dur = 1200 + rnd() * 900;
      const delay = rnd() * 1400;
      out.push({ sx, sy, size, dx, dy, rot, dur, delay });
    }
    return out;
  }, [seed, count]);

  return (
    <span
      className="plan-drop-sparkle-burst"
      style={color ? ({ '--sparkle-color': color } as CssVarStyle) : undefined}
      aria-hidden="true"
    >
      {sparkles.map((s, i) => (
        <i
          key={i}
          style={{
            '--sx': `${s.sx}%`,
            '--sy': `${s.sy}%`,
            '--sz': `${s.size}px`,
            '--dx': `${s.dx}px`,
            '--dy': `${s.dy}px`,
            '--rot': `${s.rot}deg`,
            '--sd': `${s.dur}ms`,
            '--sdl': oneShot ? '0ms' : `${s.delay}ms`,
          } as CssVarStyle}
        />
      ))}
    </span>
  );
});
