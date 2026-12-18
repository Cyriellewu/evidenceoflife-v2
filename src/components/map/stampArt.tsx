import type { ReactNode } from 'react';
import type { LandmarkKey } from '@/components/CityLandmark';
import { rng } from '@/lib/stampColor';

/*
 * Original engraved stamp pictures, one per drawn landmark plus a seeded generic
 * town. Drawn the way an intaglio stamp is printed: a pale tint plate, then the
 * picture in one ink as outlines, line hatching for shade and stippled sky.
 * Every scene lives in a 100 x 100 box with the ground near y = 82 and is built
 * in layers (sky, far, landmark, fore) so it reads at a glance even at 60px.
 */

export interface StampPalette {
  /** The paper the stamp is printed on. */
  paper: string;
  /** Pale wash under the sky ('none' for a one-ink rubber stamp). */
  tint: string;
  /** Deeper wash for water, hills and roofs ('none' for rubber). */
  mid: string;
  /** The engraving ink. */
  ink: string;
}

interface Kit extends StampPalette {
  /** url(#…) fills for the engraving patterns. */
  H: string; D: string; X: string; V: string; S: string;
  fade: string;
}

/** The engraving patterns. Put inside the stamp's <defs>; `p` must be unique per stamp. */
export function EngravingDefs({ p, ink }: { p: string; ink: string }) {
  return (
    <>
      <pattern id={`${p}-h`} width="4" height="2.2" patternUnits="userSpaceOnUse">
        <path d="M0 1.1 H4" stroke={ink} strokeWidth="0.42" />
      </pattern>
      <pattern id={`${p}-d`} width="2.1" height="2.1" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <path d="M0 1 H2.1" stroke={ink} strokeWidth="0.55" />
      </pattern>
      <pattern id={`${p}-x`} width="2.4" height="2.4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <path d="M0 1.2 H2.4 M1.2 0 V2.4" stroke={ink} strokeWidth="0.45" />
      </pattern>
      <pattern id={`${p}-v`} width="1.8" height="4" patternUnits="userSpaceOnUse">
        <path d="M0.9 0 V4" stroke={ink} strokeWidth="0.42" />
      </pattern>
      <pattern id={`${p}-s`} width="3" height="3" patternUnits="userSpaceOnUse">
        <circle cx="0.8" cy="0.8" r="0.32" fill={ink} />
        <circle cx="2.3" cy="2.2" r="0.26" fill={ink} />
      </pattern>
      <linearGradient id={`${p}-fg`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#fff" stopOpacity="0.95" />
        <stop offset="0.55" stopColor="#fff" stopOpacity="0.15" />
        <stop offset="1" stopColor="#fff" stopOpacity="0" />
      </linearGradient>
      <mask id={`${p}-fade`} maskContentUnits="userSpaceOnUse">
        <rect width="100" height="100" fill={`url(#${p}-fg)`} />
      </mask>
    </>
  );
}

const kitFor = (p: string, pal: StampPalette): Kit => ({
  ...pal,
  H: `url(#${p}-h)`, D: `url(#${p}-d)`, X: `url(#${p}-x)`, V: `url(#${p}-v)`, S: `url(#${p}-s)`,
  fade: `url(#${p}-fade)`,
});

// ---- shared pieces ------------------------------------------------------------

const line = (k: Kit, w = 0.7) => ({ stroke: k.ink, strokeWidth: w, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const });

/** Tint wash plus engraved sky lines that fade toward the horizon. */
function Sky({ k }: { k: Kit }) {
  return (
    <g data-layer="sky">
      <rect width="100" height="100" fill={k.tint} />
      <rect width="100" height="86" fill={k.H} mask={k.fade} />
    </g>
  );
}

/** A sun: a paper disc in a ring of short rays. */
function Sun({ k, cx, cy, r = 6.5, rays = 18 }: { k: Kit; cx: number; cy: number; r?: number; rays?: number }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r + 5.5} fill={k.paper} />
      {Array.from({ length: rays }, (_, i) => {
        const a = (i / rays) * Math.PI * 2;
        const r1 = r + 1.6, r2 = r + (i % 2 ? 3.4 : 5);
        return <line key={i} x1={cx + Math.cos(a) * r1} y1={cy + Math.sin(a) * r1} x2={cx + Math.cos(a) * r2} y2={cy + Math.sin(a) * r2} {...line(k, 0.5)} />;
      })}
      <circle cx={cx} cy={cy} r={r} fill={k.paper} {...line(k, 0.6)} />
      <circle cx={cx} cy={cy} r={r - 2} fill="none" {...line(k, 0.3)} strokeDasharray="0.6 1" />
    </g>
  );
}

/** A puffed cloud with a hatched belly. */
function Cloud({ k, x, y, s = 1 }: { k: Kit; x: number; y: number; s?: number }) {
  const d = `M ${x} ${y} q ${-6 * s} 0 ${-5 * s} ${-4 * s} q ${1 * s} ${-4 * s} ${6 * s} ${-3 * s} q ${3 * s} ${-5 * s} ${9 * s} ${-2 * s} q ${5 * s} ${-2 * s} ${7 * s} ${3 * s} q ${5 * s} 0 ${4 * s} ${6 * s} Z`;
  return (
    <g>
      <path d={d} fill={k.paper} {...line(k, 0.55)} />
      <path d={`M ${x - 1 * s} ${y - 1.4 * s} H ${x + 18 * s}`} {...line(k, 0.35)} />
      <path d={`M ${x + 2 * s} ${y - 2.8 * s} H ${x + 14 * s}`} {...line(k, 0.3)} />
    </g>
  );
}

/** Two little birds. */
function Birds({ k, x, y }: { k: Kit; x: number; y: number }) {
  return (
    <g fill="none" {...line(k, 0.5)}>
      <path d={`M ${x} ${y} q 1.6 -1.6 3 0 q 1.4 -1.6 3 0`} />
      <path d={`M ${x + 7} ${y - 4} q 1.2 -1.2 2.3 0 q 1.1 -1.2 2.3 0`} />
    </g>
  );
}

/** Water from `top` to the bottom: a wash and rows of short engraved wavelets. */
function Water({ k, top, seed = 1 }: { k: Kit; top: number; seed?: number }) {
  const r = rng(seed * 7919 + 13);
  const rows: ReactNode[] = [];
  for (let y = top + 2.5, row = 0; y < 100; y += 2.8, row++) {
    for (let x = -4 + r() * 6; x < 100; x += 8 + r() * 6) {
      const w = 3 + r() * 3 + row * 0.25;
      rows.push(<path key={`${row}-${x.toFixed(1)}`} d={`M ${x} ${y} q ${w / 4} -0.9 ${w / 2} 0 t ${w / 2} 0`} fill="none" {...line(k, 0.42)} />);
    }
  }
  return (
    <g data-layer="fore">
      <rect y={top} width="100" height={100 - top} fill={k.mid} opacity="0.55" />
      <path d={`M 0 ${top} H 100`} {...line(k, 0.6)} />
      {rows}
    </g>
  );
}

/** Ground from `top` down: a wash, grass ticks and a hatched base. */
function Ground({ k, top, seed = 1 }: { k: Kit; top: number; seed?: number }) {
  const r = rng(seed * 104729 + 7);
  return (
    <g data-layer="fore">
      <rect y={top} width="100" height={100 - top} fill={k.mid} opacity="0.4" />
      <rect y={top + 4} width="100" height={100 - top - 4} fill={k.H} opacity="0.7" />
      <path d={`M 0 ${top} Q 30 ${top - 1.2} 55 ${top} T 100 ${top}`} fill="none" {...line(k, 0.6)} />
      {Array.from({ length: 16 }, (_, i) => {
        const x = i * 6.4 + r() * 3;
        const y = top + 1.5 + r() * 2;
        return <path key={i} d={`M ${x} ${y} l 0.6 -1.6 M ${x + 1} ${y} l -0.3 -1.9`} fill="none" {...line(k, 0.4)} />;
      })}
    </g>
  );
}

/** A mountain range: filled silhouette, hatched shadow faces, optional snow cap. */
function Range({ k, peaks, base, snow = false, fill }: { k: Kit; peaks: [number, number][]; base: number; snow?: boolean; fill?: string }) {
  const pts = [[-2, base], ...peaks, [102, base]] as [number, number][];
  const d = `M ${pts.map((p) => p.join(' ')).join(' L ')} Z`;
  return (
    <g>
      <path d={d} fill={fill ?? k.mid} opacity="0.7" />
      <path d={d} fill={k.paper} opacity="0.35" />
      {peaks.map(([x, y], i) => {
        // The face right of each peak is in shade.
        const nx = pts[i + 2][0];
        return <path key={i} d={`M ${x} ${y} L ${(x + nx) / 2} ${base} L ${x + 2} ${base} Z`} fill={k.D} opacity="0.9" />;
      })}
      {snow && peaks.map(([x, y], i) => (
        <path key={`s${i}`} d={`M ${x - 4.5} ${y + 6} L ${x} ${y} L ${x + 4.5} ${y + 6} l -1.5 -1 l -1.5 1.6 l -1.5 -1.4 l -1.5 1.3 l -1.5 -1.5 Z`} fill={k.paper} {...line(k, 0.4)} />
      ))}
      <path d={`M ${pts.slice(1, -1).map((p) => p.join(' ')).join(' L ')}`} fill="none" {...line(k, 0.6)} />
    </g>
  );
}

/** A fir tree. */
function Fir({ k, x, base, h }: { k: Kit; x: number; base: number; h: number }) {
  const w = h * 0.36;
  const tiers = [0, 0.3, 0.55];
  return (
    <g>
      {tiers.map((t, i) => {
        const top = base - h + t * h;
        const ww = w * (0.55 + t);
        return <path key={i} d={`M ${x} ${top} L ${x + ww} ${top + h * 0.42} L ${x - ww} ${top + h * 0.42} Z`} fill={k.mid} {...line(k, 0.45)} />;
      })}
      <path d={`M ${x} ${base - h} L ${x + w * 1.1} ${base - h * 0.03} L ${x} ${base - h * 0.03} Z`} fill={k.D} />
      <path d={`M ${x} ${base - h * 0.05} V ${base}`} {...line(k, 0.7)} />
    </g>
  );
}

/** A rounded broadleaf tree / bush. */
function Bush({ k, x, base, r }: { k: Kit; x: number; base: number; r: number }) {
  return (
    <g>
      <path d={`M ${x - r} ${base} a ${r} ${r * 0.9} 0 1 1 ${2 * r} 0 Z`} fill={k.mid} {...line(k, 0.45)} />
      <path d={`M ${x} ${base - r * 1.6} a ${r} ${r * 0.9} 0 0 1 ${r} ${r * 1.6} H ${x} Z`} fill={k.D} />
    </g>
  );
}

/** A building block with vertical engraving and an outline. */
function Block({ k, x, w, h, base, top }: { k: Kit; x: number; w: number; h: number; base: number; top?: ReactNode }) {
  return (
    <g>
      <rect x={x} y={base - h} width={w} height={h} fill={k.paper} />
      <rect x={x} y={base - h} width={w} height={h} fill={k.V} opacity="0.75" />
      <rect x={x + w * 0.62} y={base - h} width={w * 0.38} height={h} fill={k.D} opacity="0.6" />
      <rect x={x} y={base - h} width={w} height={h} fill="none" {...line(k, 0.45)} />
      {top}
    </g>
  );
}

// ---- scenes ---------------------------------------------------------------------

function NewYork({ k }: { k: Kit }) {
  const skyline: [number, number, number][] = [[56, 7, 26], [63, 6, 38], [69, 8, 22], [77, 6, 44], [83, 7, 30], [90, 5, 36], [95, 6, 20]];
  return (
    <>
      <Sky k={k} />
      <g data-layer="far">
        <Sun k={k} cx={20} cy={20} r={6} />
        <Cloud k={k} x={70} y={17} s={0.9} />
        <Birds k={k} x={46} y={20} />
        {skyline.map(([x, w, h], i) => (
          <Block key={i} k={k} x={x} w={w} h={h} base={80} top={i === 3 ? <path d={`M ${x + 1} ${80 - h} L ${x + 3} ${80 - h - 7} L ${x + 5} ${80 - h} Z M ${x + 3} ${80 - h - 7} V ${80 - h - 12}`} fill={k.paper} {...line(k, 0.45)} /> : undefined} />
        ))}
      </g>
      <Water k={k} top={80} seed={3} />
      <g data-layer="landmark">
        {/* Star fort and island. */}
        <path d="M 14 86 L 20 80.5 H 52 L 58 86 Z" fill={k.paper} {...line(k, 0.6)} />
        <path d="M 14 86 L 20 80.5 H 52 L 58 86 Z" fill={k.D} opacity="0.35" />
        {/* Pedestal: cornice, panelled body, base. */}
        <path d="M 25 80.5 L 26.5 64 H 45.5 L 47 80.5 Z" fill={k.paper} {...line(k, 0.6)} />
        <path d="M 36 64 H 45.5 L 47 80.5 H 36 Z" fill={k.D} opacity="0.8" />
        <rect x="29.5" y="68" width="4" height="8" fill="none" {...line(k, 0.4)} />
        <rect x="38.5" y="68" width="4" height="8" fill="none" {...line(k, 0.4)} />
        <path d="M 24.5 64 H 47.5 V 61.6 H 24.5 Z" fill={k.paper} {...line(k, 0.55)} />
        {/* The statue: robe with folds, tablet arm, raised torch arm, crowned head. */}
        <path d="M 30.5 61.6 L 32.6 41 Q 34 35.6 37.6 35.2 Q 41 35.8 41.4 40.8 L 43 61.6 Z" fill={k.mid} {...line(k, 0.6)} />
        <path d="M 37.8 36 Q 41 36 41.4 40.8 L 43 61.6 H 38.6 Q 39.6 48 37.8 36 Z" fill={k.D} />
        <path d="M 33.8 45 Q 35 53 34 61 M 36.4 44 Q 37.4 52 36.6 61 M 31.8 52 Q 34 50 36 53" fill="none" {...line(k, 0.35)} />
        <path d="M 32.2 43.5 L 29 41.2 L 28 47.8 L 31.8 49 Z" fill={k.paper} {...line(k, 0.5)} />
        <path d="M 39.2 37.4 L 43.4 19.6 L 45.6 20.2 L 41.6 38.4 Z" fill={k.mid} {...line(k, 0.5)} />
        <rect x="42.8" y="16.4" width="3.6" height="3.4" fill={k.paper} {...line(k, 0.5)} />
        <path d="M 44.6 16.4 Q 42.4 12.6 44.4 8.6 Q 45.4 11.2 46.8 11.6 Q 47.4 14.4 46.2 16.4 Z" fill={k.paper} {...line(k, 0.55)} />
        <path d="M 44.8 15.6 Q 44 13 45 11" fill="none" {...line(k, 0.35)} />
        <circle cx="37.2" cy="32.4" r="2.6" fill={k.mid} {...line(k, 0.5)} />
        {[-70, -40, -10, 20, 50].map((deg) => {
          const ax = Math.sin((deg * Math.PI) / 180), ay = -Math.cos((deg * Math.PI) / 180);
          return <path key={deg} d={`M ${37.2 + ax * 2.6} ${32.4 + ay * 2.6} L ${37.2 + ax * 5.2} ${32.4 + ay * 5.2}`} {...line(k, 0.5)} />;
        })}
      </g>
    </>
  );
}

function Beijing({ k }: { k: Kit }) {
  const roof = (cx: number, y: number, hw: number, h: number) =>
    `M ${cx - hw - 2} ${y - 1.6} Q ${cx - hw} ${y} ${cx - hw + 2} ${y} H ${cx + hw - 2} Q ${cx + hw} ${y} ${cx + hw + 2} ${y - 1.6} Q ${cx + hw * 0.45} ${y - h * 0.4} ${cx} ${y - h} Q ${cx - hw * 0.45} ${y - h * 0.4} ${cx - hw - 2} ${y - 1.6} Z`;
  const drum = (cx: number, y: number, hw: number, h: number, key: string) => (
    <g key={key}>
      <rect x={cx - hw} y={y} width={hw * 2} height={h} fill={k.paper} />
      <rect x={cx - hw} y={y} width={hw * 2} height={h} fill={k.V} opacity="0.9" />
      <rect x={cx + hw * 0.35} y={y} width={hw * 0.65} height={h} fill={k.D} opacity="0.6" />
      <rect x={cx - hw} y={y} width={hw * 2} height={h} fill="none" {...line(k, 0.5)} />
    </g>
  );
  const tier = (cx: number, y: number, hw: number, h: number, key: string) => (
    <g key={key}>
      <path d={roof(cx, y, hw, h)} fill={k.mid} {...line(k, 0.55)} />
      <path d={roof(cx, y, hw, h)} fill={k.H} opacity="0.9" />
      <path d={`M ${cx} ${y - h} Q ${cx + hw * 0.45} ${y - h * 0.4} ${cx + hw + 2} ${y - 1.6} L ${cx + hw - 2} ${y} H ${cx} Z`} fill={k.D} opacity="0.7" />
    </g>
  );
  const cloud = (x: number, y: number, flip = 1) => (
    <path d={`M ${x} ${y} q ${3 * flip} -4 ${6 * flip} -1 q ${2 * flip} -4 ${6 * flip} -1 q ${3 * flip} -2 ${4 * flip} 1 q ${-1 * flip} 2 ${-3 * flip} 1 m ${-7 * flip} -1 q ${-1 * flip} 2 ${-3 * flip} 1`} fill={k.paper} {...line(k, 0.55)} />
  );
  return (
    <>
      <Sky k={k} />
      <g data-layer="far">
        <Sun k={k} cx={82} cy={18} r={5.5} />
        {cloud(8, 26)}
        {cloud(70, 36, 1)}
        <Birds k={k} x={18} y={40} />
        <Range k={k} peaks={[[14, 66], [30, 60], [70, 62], [88, 58]]} base={78} />
      </g>
      <Ground k={k} top={84} seed={5} />
      <g data-layer="landmark">
        {/* Three marble terraces with balustrade posts. */}
        {[[78, 44], [81, 40], [84, 47]].map(([y, hw], i) => (
          <g key={i}>
            <rect x={50 - hw} y={y - 3} width={hw * 2} height="3" fill={k.paper} {...line(k, 0.5)} />
            {Array.from({ length: Math.floor(hw / 2.4) * 2 + 1 }, (_, j) => (
              <path key={j} d={`M ${50 - hw + 1.2 + j * 2.4} ${y - 3} v -1.2`} {...line(k, 0.35)} />
            ))}
          </g>
        ))}
        <path d="M 46 84 V 75 H 54 V 84" fill={k.D} opacity="0.5" />
        {drum(50, 64, 14, 11, 'd1')}
        {tier(50, 64, 20, 9, 't1')}
        {drum(50, 50.5, 11, 5, 'd2')}
        {tier(50, 50.5, 16, 8, 't2')}
        {drum(50, 38.5, 8, 4, 'd3')}
        {tier(50, 38.5, 12, 9, 't3')}
        <path d="M 50 29.5 V 25.5" {...line(k, 0.8)} />
        <circle cx="50" cy="24" r="1.8" fill={k.paper} {...line(k, 0.55)} />
      </g>
      <g data-layer="fore">
        {[10, 90].map((x) => (
          <g key={x}>
            <path d={`M ${x - 4} 86 q -1 -10 4 -16 q 5 6 4 16 Z`} fill={k.mid} {...line(k, 0.45)} />
            <path d={`M ${x} 70 q 5 6 4 16 H ${x} Z`} fill={k.D} />
          </g>
        ))}
      </g>
    </>
  );
}

function Shanghai({ k }: { k: Kit }) {
  return (
    <>
      <Sky k={k} />
      <g data-layer="far">
        <Sun k={k} cx={16} cy={18} r={5} />
        <Cloud k={k} x={72} y={14} s={0.8} />
        {[[62, 6, 30], [69, 5, 22], [92, 6, 26], [5, 6, 16], [12, 5, 22], [20, 6, 14]].map(([x, w, h], i) => (
          <Block key={i} k={k} x={x} w={w} h={h} base={76} />
        ))}
        {/* Shanghai Tower: a slim twisting taper. */}
        <path d="M 74 76 L 75 26 Q 78 20 81 24 L 82 76 Z" fill={k.paper} />
        <path d="M 74 76 L 75 26 Q 78 20 81 24 L 82 76 Z" fill={k.V} opacity="0.8" />
        <path d="M 78.5 22 Q 80 40 82 76 H 79 Q 79 45 78.5 22 Z" fill={k.D} opacity="0.7" />
        <path d="M 74 76 L 75 26 Q 78 20 81 24 L 82 76" fill="none" {...line(k, 0.5)} />
        {/* The bottle-opener tower with its trapezoid window. */}
        <path d="M 84 76 L 85 34 H 90 L 91 76 Z" fill={k.paper} {...line(k, 0.5)} />
        <path d="M 84 76 L 85 34 H 90 L 91 76 Z" fill={k.V} opacity="0.8" />
        <path d="M 85.8 37 H 89.2 L 88.6 41 H 86.4 Z" fill={k.tint === 'none' ? k.paper : k.tint} {...line(k, 0.4)} />
      </g>
      <Water k={k} top={76} seed={9} />
      <g data-layer="landmark">
        {/* Oriental Pearl: three legs, two great pearls, a small one and the mast. */}
        <path d="M 30 78 L 38 52 M 50 78 L 42 52 M 40 79 V 52" {...line(k, 1.4)} />
        <path d="M 30 78 L 38 52 M 50 78 L 42 52" stroke={k.paper} strokeWidth="0.5" />
        <path d="M 33 68 H 47" {...line(k, 0.6)} />
        <circle cx="40" cy="58" r="8" fill={k.mid} {...line(k, 0.6)} />
        <path d="M 40 50 a 8 8 0 0 1 0 16 a 5 8 0 0 0 0 -16 Z" fill={k.X} />
        <path d="M 33 56 Q 40 59 47 56" fill="none" {...line(k, 0.35)} />
        <path d="M 39 50 V 34" {...line(k, 1.6)} />
        <circle cx="40" cy="44" r="2" fill={k.paper} {...line(k, 0.5)} />
        <circle cx="40" cy="32" r="4.6" fill={k.mid} {...line(k, 0.55)} />
        <path d="M 40 27.4 a 4.6 4.6 0 0 1 0 9.2 a 2.8 4.6 0 0 0 0 -9.2 Z" fill={k.X} />
        <path d="M 40 27.4 V 18" {...line(k, 1)} />
        <circle cx="40" cy="17" r="1.4" fill={k.paper} {...line(k, 0.45)} />
        <path d="M 40 15.6 V 6" {...line(k, 0.6)} />
      </g>
      <g data-layer="fore">
        {/* A small river boat. */}
        <path d="M 58 88 H 74 L 71 91 H 61 Z" fill={k.paper} {...line(k, 0.5)} />
        <rect x="62" y="85" width="6" height="3" fill={k.paper} {...line(k, 0.45)} />
        <path d="M 65 85 V 82" {...line(k, 0.45)} />
      </g>
    </>
  );
}

function Budapest({ k }: { k: Kit }) {
  const spires = [12, 18, 24, 30, 36, 64, 70, 76, 82, 88];
  return (
    <>
      <Sky k={k} />
      <g data-layer="far">
        <Cloud k={k} x={18} y={16} s={0.9} />
        <Sun k={k} cx={84} cy={16} r={5} />
        <Range k={k} peaks={[[10, 52], [26, 46], [44, 50], [62, 44], [86, 50]]} base={66} />
      </g>
      <Water k={k} top={78} seed={4} />
      <g data-layer="landmark">
        {/* Long Gothic Revival front with arched windows. */}
        <rect x="8" y="62" width="84" height="16" fill={k.paper} {...line(k, 0.6)} />
        <rect x="8" y="62" width="84" height="16" fill={k.V} opacity="0.35" />
        {Array.from({ length: 20 }, (_, i) => (
          <path key={i} d={`M ${10.5 + i * 4} 76 V 67.5 a 1 1 0 0 1 2 0 V 76`} fill={k.D} {...line(k, 0.3)} />
        ))}
        <rect x="8" y="60.5" width="84" height="1.6" fill={k.mid} {...line(k, 0.45)} />
        {spires.map((x) => (
          <path key={x} d={`M ${x - 1.6} 60.5 L ${x} 52 L ${x + 1.6} 60.5 Z`} fill={k.mid} {...line(k, 0.45)} />
        ))}
        {/* The end towers and the central dome on its drum. */}
        {[8, 92].map((x) => <path key={x} d={`M ${x - 2.5} 62 V 52 L ${x} 45 L ${x + 2.5} 52 V 62 Z`} fill={k.paper} {...line(k, 0.5)} />)}
        <rect x="41" y="48" width="18" height="12.5" fill={k.paper} {...line(k, 0.55)} />
        {[43.5, 47.5, 51.5, 55.5].map((x) => <path key={x} d={`M ${x} 59 V 52 a 0.9 0.9 0 0 1 1.8 0 V 59`} fill={k.D} {...line(k, 0.3)} />)}
        <path d="M 40 48 Q 41 32 50 29 Q 59 32 60 48 Z" fill={k.mid} {...line(k, 0.6)} />
        <path d="M 50 29 Q 59 32 60 48 H 52 Q 53 36 50 29 Z" fill={k.D} />
        {[44, 50, 56].map((x) => <path key={x} d={`M ${x} 48 Q ${x + (50 - x) * 0.2} 36 50 29`} fill="none" {...line(k, 0.35)} />)}
        <path d="M 50 29 V 16" {...line(k, 1)} />
        <path d="M 48.6 24 L 50 15 L 51.4 24 Z" fill={k.paper} {...line(k, 0.4)} />
      </g>
    </>
  );
}

function Paris({ k }: { k: Kit }) {
  const roofs: [number, number][] = [[0, 9], [9, 11], [18, 8], [70, 10], [80, 12], [91, 9]];
  const tower = 'M 30 84 Q 41 68 45.6 47 L 47.7 21 L 49.3 9 H 50.7 L 52.3 21 L 54.4 47 Q 59 68 70 84 H 63.5 Q 50 63.5 36.5 84 Z';
  return (
    <>
      <Sky k={k} />
      <g data-layer="far">
        <Sun k={k} cx={80} cy={22} r={5.5} />
        <Cloud k={k} x={14} y={22} s={0.9} />
        <Birds k={k} x={64} y={38} />
        {roofs.map(([x, h], i) => (
          <g key={i}>
            <rect x={x} y={82 - h} width="9" height={h} fill={k.paper} />
            <rect x={x} y={82 - h} width="9" height={h} fill={k.V} opacity="0.6" />
            <path d={`M ${x - 0.5} ${82 - h} L ${x + 1.2} ${82 - h - 3.4} H ${x + 7.8} L ${x + 9.5} ${82 - h} Z`} fill={k.mid} {...line(k, 0.45)} />
            <rect x={x + 3} y={82 - h - 5} width="1.4" height="2" fill={k.paper} {...line(k, 0.3)} />
            <rect x={x} y={82 - h} width="9" height={h} fill="none" {...line(k, 0.4)} />
          </g>
        ))}
      </g>
      <Ground k={k} top={84} seed={2} />
      <g data-layer="landmark">
        <path d={tower} fill={k.paper} />
        <path d={tower} fill={k.X} opacity="0.85" />
        <path d="M 50 9 H 50.7 L 52.3 21 L 54.4 47 Q 59 68 70 84 H 63.5 Q 57 73 50 67 Z" fill={k.D} opacity="0.8" />
        <path d={tower} fill="none" {...line(k, 0.7)} />
        <path d="M 36.5 84 Q 50 63.5 63.5 84" fill="none" {...line(k, 0.9)} />
        {/* Platforms and their railings. */}
        <rect x="37.6" y="60" width="24.8" height="2.6" fill={k.paper} {...line(k, 0.55)} />
        <path d="M 38 60 v -1 M 41 60 v -1 M 44 60 v -1 M 47 60 v -1 M 50 60 v -1 M 53 60 v -1 M 56 60 v -1 M 59 60 v -1 M 62 60 v -1 M 37.6 59 H 62.4" {...line(k, 0.3)} />
        <rect x="43.8" y="45.6" width="12.4" height="2" fill={k.paper} {...line(k, 0.5)} />
        <rect x="47" y="20" width="6" height="1.6" fill={k.paper} {...line(k, 0.45)} />
        {/* Lattice crosses up the legs. */}
        {[[40, 72, 60, 72], [42.5, 66, 57.5, 66], [45, 54, 55, 54], [46.2, 40, 53.8, 40], [46.8, 32, 53.2, 32]].map(([x1, y, x2], i) => (
          <path key={i} d={`M ${x1} ${y} L ${x2} ${y}`} {...line(k, 0.35)} />
        ))}
        <path d="M 50 9 V 3.5 M 50 3.5 l 3 1 l -3 1" fill={k.paper} {...line(k, 0.45)} />
      </g>
      <g data-layer="fore">
        <Bush k={k} x={16} base={88} r={6} />
        <Bush k={k} x={26} base={89} r={4} />
        <Bush k={k} x={78} base={89} r={5} />
        <Bush k={k} x={89} base={88} r={6.5} />
        <path d="M 40 100 Q 48 92 50 86 Q 52 92 60 100" fill={k.paper} opacity="0.8" />
        <path d="M 40 100 Q 48 92 50 86 Q 52 92 60 100" fill="none" {...line(k, 0.45)} />
      </g>
    </>
  );
}

function London({ k }: { k: Kit }) {
  return (
    <>
      <Sky k={k} />
      <g data-layer="far">
        <Sun k={k} cx={22} cy={18} r={5} />
        <Cloud k={k} x={28} y={26} s={1.1} />
        <Cloud k={k} x={80} y={14} s={0.8} />
        <Birds k={k} x={84} y={34} />
      </g>
      <Water k={k} top={80} seed={6} />
      <g data-layer="landmark">
        {/* Palace of Westminster: long front with pinnacles. */}
        <rect x="4" y="62" width="55" height="18" fill={k.paper} {...line(k, 0.55)} />
        <rect x="4" y="62" width="55" height="18" fill={k.V} opacity="0.55" />
        {Array.from({ length: 12 }, (_, i) => (
          <path key={i} d={`M ${6 + i * 4.4} 78 V 68 a 1 1 0 0 1 2 0 V 78`} fill={k.D} {...line(k, 0.3)} />
        ))}
        {Array.from({ length: 12 }, (_, i) => (
          <path key={`p${i}`} d={`M ${5 + i * 4.6} 62 l 1 -4 l 1 4`} fill={k.paper} {...line(k, 0.4)} />
        ))}
        <path d="M 14 62 V 50 L 17 45 L 20 50 V 62 Z" fill={k.paper} {...line(k, 0.5)} />
        {/* Elizabeth Tower: shaft, clock stage, belfry, spire. */}
        <rect x="60" y="40" width="14" height="44" fill={k.paper} {...line(k, 0.6)} />
        <rect x="60" y="40" width="14" height="44" fill={k.V} opacity="0.7" />
        <rect x="69" y="40" width="5" height="44" fill={k.D} opacity="0.8" />
        {[48, 56, 64, 72].map((y) => <path key={y} d={`M 60 ${y} H 74`} {...line(k, 0.4)} />)}
        <rect x="58.6" y="28" width="16.8" height="12" fill={k.paper} {...line(k, 0.6)} />
        <circle cx="67" cy="34" r="5.2" fill={k.paper} {...line(k, 0.6)} />
        <circle cx="67" cy="34" r="4.2" fill="none" {...line(k, 0.3)} />
        {Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * Math.PI * 2;
          return <line key={i} x1={67 + Math.cos(a) * 3.4} y1={34 + Math.sin(a) * 3.4} x2={67 + Math.cos(a) * 4.2} y2={34 + Math.sin(a) * 4.2} {...line(k, 0.4)} />;
        })}
        <path d="M 67 34 L 67 30.8 M 67 34 L 69.4 35.2" {...line(k, 0.55)} />
        <rect x="60" y="21" width="14" height="7" fill={k.paper} {...line(k, 0.5)} />
        {[62, 65.5, 69].map((x) => <path key={x} d={`M ${x} 27.5 V 23.5 a 1.2 1.2 0 0 1 2.4 0 V 27.5`} fill={k.D} {...line(k, 0.3)} />)}
        <path d="M 59.5 21 L 67 6 L 74.5 21 Z" fill={k.mid} {...line(k, 0.6)} />
        <path d="M 67 6 L 74.5 21 H 68 Z" fill={k.D} />
        <path d="M 67 6 V 2" {...line(k, 0.5)} />
        {[60, 74].map((x) => <path key={x} d={`M ${x - 0.8} 21 l 0.8 -4 l 0.8 4`} fill={k.paper} {...line(k, 0.4)} />)}
      </g>
      <g data-layer="fore">
        {/* The bridge in front, its arches on the river. */}
        <path d="M 0 84 H 100" {...line(k, 0.7)} />
        <path d="M 0 86.5 H 100" {...line(k, 0.4)} />
        {[8, 30, 52, 74, 96].map((x) => <path key={x} d={`M ${x - 9} 86.5 Q ${x} 80 ${x + 9} 86.5`} fill="none" {...line(k, 0.45)} />)}
        {Array.from({ length: 20 }, (_, i) => <path key={i} d={`M ${i * 5 + 2} 84 v -1.6`} {...line(k, 0.35)} />)}
      </g>
    </>
  );
}

function SanFrancisco({ k }: { k: Kit }) {
  const towerAt = (x: number) => (
    <g key={x}>
      <path d={`M ${x - 3} 86 L ${x - 2.4} 20 H ${x - 0.8} L ${x - 1} 86 Z M ${x + 1} 86 L ${x + 0.8} 20 H ${x + 2.4} L ${x + 3} 86 Z`} fill={k.mid} {...line(k, 0.5)} />
      <path d={`M ${x + 1} 86 L ${x + 0.8} 20 H ${x + 2.4} L ${x + 3} 86 Z`} fill={k.D} />
      {[24, 36, 48, 58].map((y) => <rect key={y} x={x - 2.6} y={y} width="5.2" height="1.8" fill={k.paper} {...line(k, 0.4)} />)}
    </g>
  );
  const cable = 'M -2 40 Q 14 52 28 22 Q 51 66 74 22 Q 88 50 102 44';
  // The three cable spans as [start, control, end], for the suspenders.
  const spans: [number, number][][] = [[[-2, 40], [14, 52], [28, 22]], [[28, 22], [51, 66], [74, 22]], [[74, 22], [88, 50], [102, 44]]];
  return (
    <>
      <Sky k={k} />
      <g data-layer="far">
        <Sun k={k} cx={52} cy={20} r={5} />
        <Range k={k} peaks={[[6, 62], [22, 54], [42, 60], [62, 52], [86, 58]]} base={72} />
        {/* Fog rolling over the far hills. */}
        <path d="M 0 66 q 10 -5 20 -1 q 8 -5 18 0 q 10 -6 22 0 q 9 -5 18 0 q 10 -4 22 1 V 72 H 0 Z" fill={k.paper} opacity="0.9" />
        <path d="M 4 68 H 30 M 40 69 H 70 M 76 68 H 96" {...line(k, 0.35)} />
      </g>
      <Water k={k} top={72} seed={8} />
      <g data-layer="landmark">
        <path d="M -2 62 H 102" {...line(k, 1.3)} />
        <path d="M -2 63.6 H 102" {...line(k, 0.5)} />
        {spans.flatMap(([a, c, b], si) => Array.from({ length: si === 1 ? 15 : 7 }, (_, i) => {
          const t = (i + 1) / (si === 1 ? 16 : 8);
          const q = (u: number, v: number, w: number) => (1 - t) ** 2 * u + 2 * t * (1 - t) * v + t * t * w;
          const sx = q(a[0], c[0], b[0]);
          const sy = q(a[1], c[1], b[1]);
          return <path key={`${si}-${i}`} d={`M ${sx} ${sy} V 62`} {...line(k, 0.25)} />;
        }))}
        <path d={cable} fill="none" {...line(k, 0.8)} />
        {towerAt(28)}
        {towerAt(74)}
      </g>
      <g data-layer="fore">
        <path d="M 0 100 V 88 Q 12 80 26 86 Q 34 90 38 100 Z" fill={k.mid} {...line(k, 0.5)} />
        <path d="M 0 100 V 88 Q 12 80 26 86 Q 34 90 38 100 Z" fill={k.D} opacity="0.7" />
        <path d="M 74 94 l 6 -4 l 6 4 Z" fill={k.paper} {...line(k, 0.4)} />
        <path d="M 80 90 V 84 L 84 88" fill="none" {...line(k, 0.4)} />
      </g>
    </>
  );
}

function Tokyo({ k }: { k: Kit }) {
  return (
    <>
      <Sky k={k} />
      <g data-layer="far">
        {/* The rising sun: a large plain disc with engraved bands. */}
        <circle cx="24" cy="34" r="14" fill={k.mid} {...line(k, 0.5)} />
        <circle cx="24" cy="34" r="14" fill={k.H} />
        <Birds k={k} x={44} y={16} />
        {/* Mount Fuji with its snow cap. */}
        <path d="M -2 80 Q 20 74 34 58 L 44 44 Q 48 40 52 44 L 62 58 Q 76 74 102 80 Z" fill={k.mid} opacity="0.75" />
        <path d="M 48 41.6 Q 52 44 62 58 Q 76 74 102 80 H 70 Q 58 64 48 41.6 Z" fill={k.D} />
        <path d="M 40 50 L 44 44 Q 48 40 52 44 L 56 50 L 53.5 48.6 L 52 51 L 50 48.6 L 48 51.6 L 46 48.6 L 44 51 L 42 48.8 Z" fill={k.paper} {...line(k, 0.45)} />
        <path d="M -2 80 Q 20 74 34 58 L 44 44 Q 48 40 52 44 L 62 58 Q 76 74 102 80" fill="none" {...line(k, 0.6)} />
        {[[6, 6, 10], [13, 5, 14], [82, 6, 12], [89, 5, 16], [95, 6, 9]].map(([x, w, h], i) => (
          <Block key={i} k={k} x={x} w={w} h={h} base={82} />
        ))}
      </g>
      <Ground k={k} top={82} seed={7} />
      <g data-layer="landmark">
        {/* Tokyo Tower: banded lattice, two observation decks. */}
        <path d="M 56 84 Q 63 62 65.6 40 L 67 14 H 68 L 69.4 40 Q 72 62 79 84 H 74 Q 67.5 70 61 84 Z" fill={k.paper} />
        <path d="M 56 84 Q 63 62 65.6 40 L 67 14 H 68 L 69.4 40 Q 72 62 79 84 H 74 Q 67.5 70 61 84 Z" fill={k.X} opacity="0.85" />
        {[[22, 30], [44, 52], [70, 78]].map(([a, b], i) => {
          const w = (y: number) => 1 + (y - 14) * 0.17;
          return <path key={i} d={`M ${67.5 - w(a)} ${a} H ${67.5 + w(a)} L ${67.5 + w(b)} ${b} H ${67.5 - w(b)} Z`} fill={k.mid} opacity="0.9" />;
        })}
        <path d="M 61 84 Q 67.5 70 74 84" fill="none" {...line(k, 0.8)} />
        <rect x="61.6" y="55" width="11.8" height="3.4" fill={k.paper} {...line(k, 0.5)} />
        <rect x="64.4" y="34" width="6.2" height="2.4" fill={k.paper} {...line(k, 0.45)} />
        <path d="M 56 84 Q 63 62 65.6 40 L 67 14 H 68 L 69.4 40 Q 72 62 79 84" fill="none" {...line(k, 0.6)} />
        <path d="M 67.5 14 V 5" {...line(k, 0.6)} />
      </g>
      <g data-layer="fore">
        {/* A cherry branch reaching in from the left edge. */}
        <path d="M -2 66 Q 10 64 18 58 Q 24 54 30 55 M 12 62 Q 16 66 22 67" fill="none" {...line(k, 1)} />
        {[[18, 56], [24, 53], [29, 56], [14, 60], [22, 66], [8, 63]].map(([x, y], i) => (
          <g key={i}>
            {Array.from({ length: 5 }, (_, j) => {
              const a = (j / 5) * Math.PI * 2;
              return <circle key={j} cx={x + Math.cos(a) * 1.3} cy={y + Math.sin(a) * 1.3} r="1" fill={k.paper} {...line(k, 0.35)} />;
            })}
            <circle cx={x} cy={y} r="0.5" fill={k.ink} />
          </g>
        ))}
      </g>
    </>
  );
}

function Seattle({ k }: { k: Kit }) {
  return (
    <>
      <Sky k={k} />
      <g data-layer="far">
        <Cloud k={k} x={12} y={18} s={0.8} />
        <Birds k={k} x={72} y={14} />
        <Range k={k} peaks={[[70, 46], [86, 58]]} base={76} snow />
        <Range k={k} peaks={[[8, 66], [24, 62], [50, 68]]} base={78} />
      </g>
      <Water k={k} top={78} seed={11} />
      <g data-layer="landmark">
        {/* Space Needle: three pinched legs, the saucer and the spire. */}
        <path d="M 34 84 Q 40 60 41 46 Q 40.5 40 38 34 M 46 84 Q 40 60 41 46 Q 41.5 40 44 34 M 40 84 Q 41 64 41 46" fill="none" {...line(k, 1.1)} />
        <path d="M 37 60 H 45" {...line(k, 0.5)} />
        <path d="M 29 30 Q 41 26 53 30 L 49 34 H 33 Z" fill={k.mid} {...line(k, 0.6)} />
        <path d="M 41 27 Q 47 27.6 53 30 L 49 34 H 41 Z" fill={k.D} />
        <path d="M 33 30 H 49" {...line(k, 0.35)} />
        <path d="M 34 34 Q 41 37 48 34" fill={k.paper} {...line(k, 0.5)} />
        <path d="M 36 27.6 Q 41 22 46 27.6" fill={k.paper} {...line(k, 0.5)} />
        <path d="M 41 24 V 8" {...line(k, 0.7)} />
        <path d="M 34 84 H 48" {...line(k, 0.7)} />
      </g>
      <g data-layer="fore">
        <Fir k={k} x={8} base={90} h={22} />
        <Fir k={k} x={16} base={92} h={16} />
        <Fir k={k} x={84} base={92} h={18} />
        <Fir k={k} x={93} base={90} h={24} />
        <path d="M 0 92 H 100 V 100 H 0 Z" fill={k.mid} opacity="0.6" />
        <path d="M 0 92 H 100" {...line(k, 0.5)} />
      </g>
    </>
  );
}

function Portland({ k }: { k: Kit }) {
  return (
    <>
      <Sky k={k} />
      <g data-layer="far">
        <Sun k={k} cx={18} cy={20} r={5} />
        <Cloud k={k} x={80} y={18} s={0.7} />
        <Range k={k} peaks={[[54, 34]]} base={70} snow />
        <Range k={k} peaks={[[10, 62], [30, 58], [80, 60], [96, 56]]} base={72} />
        {[[2, 6, 12], [9, 5, 18], [86, 5, 14], [92, 7, 10]].map(([x, w, h], i) => <Block key={i} k={k} x={x} w={w} h={h} base={76} />)}
      </g>
      <Water k={k} top={76} seed={12} />
      <g data-layer="landmark">
        {/* A vertical-lift bridge: two lattice towers, the lifting span, the deck. */}
        {[28, 70].map((x) => (
          <g key={x}>
            <rect x={x - 3} y="40" width="6" height="38" fill={k.paper} {...line(k, 0.55)} />
            <rect x={x - 3} y="40" width="6" height="38" fill={k.X} opacity="0.8" />
            <path d={`M ${x - 4} 40 H ${x + 4} L ${x + 2.5} 36 H ${x - 2.5} Z`} fill={k.mid} {...line(k, 0.5)} />
            <circle cx={x} cy="38" r="1.1" fill={k.paper} {...line(k, 0.35)} />
          </g>
        ))}
        <path d="M 31 60 H 67 V 64 H 31 Z" fill={k.paper} {...line(k, 0.55)} />
        {Array.from({ length: 9 }, (_, i) => <path key={i} d={`M ${31 + i * 4} 64 L ${35 + i * 4} 60`} {...line(k, 0.4)} />)}
        <path d="M -2 70 H 25 M 73 70 H 102" {...line(k, 1.1)} />
        <path d="M 31 60 L 28 40 M 67 60 L 70 40" {...line(k, 0.3)} />
        {[10, 20, 80, 90].map((x) => <path key={x} d={`M ${x} 70 V 78`} {...line(k, 1.2)} />)}
      </g>
      <g data-layer="fore">
        <Fir k={k} x={6} base={96} h={18} />
        <Fir k={k} x={95} base={96} h={20} />
      </g>
    </>
  );
}

function LosAngeles({ k }: { k: Kit }) {
  const palm = (x: number, base: number, h: number, lean: number) => {
    const tx = x + lean, ty = base - h;
    return (
      <g key={x}>
        <path d={`M ${x - 0.9} ${base} Q ${x + lean * 0.3} ${base - h * 0.5} ${tx - 0.5} ${ty} H ${tx + 0.5} Q ${x + lean * 0.3 + 1.6} ${base - h * 0.5} ${x + 0.9} ${base} Z`} fill={k.mid} {...line(k, 0.4)} />
        {Array.from({ length: Math.floor(h / 3) }, (_, i) => <path key={i} d={`M ${x - 1 + (lean * i * 3) / h} ${base - i * 3} h 1.8`} {...line(k, 0.3)} />)}
        {[-150, -120, -90, -60, -30, -170, -10].map((deg, i) => {
          const a = (deg * Math.PI) / 180, L = 8 + (i % 3);
          const ex = tx + Math.cos(a) * L, ey = ty + Math.sin(a) * L + L * 0.55;
          return <path key={i} d={`M ${tx} ${ty} Q ${(tx + ex) / 2} ${ty + Math.sin(a) * L * 0.9 - 1} ${ex} ${ey}`} fill="none" {...line(k, 0.7)} />;
        })}
      </g>
    );
  };
  return (
    <>
      <Sky k={k} />
      <g data-layer="far">
        {/* A low, striped setting sun behind the hills. */}
        <circle cx="50" cy="58" r="20" fill={k.paper} {...line(k, 0.5)} />
        {[42, 46, 50, 54, 58, 62].map((y, i) => <path key={y} d={`M 30 ${y} H 70`} stroke={k.paper} strokeWidth={0.8 + i * 0.35} />)}
        {[44, 48.5, 53, 57.5, 62].map((y) => <path key={y} d={`M ${50 - Math.sqrt(Math.max(0, 400 - (y - 58) ** 2))} ${y} H ${50 + Math.sqrt(Math.max(0, 400 - (y - 58) ** 2))}`} {...line(k, 0.35)} />)}
        <Birds k={k} x={18} y={22} />
        <Range k={k} peaks={[[12, 58], [30, 50], [56, 60], [80, 48], [96, 56]]} base={74} />
        {/* The observatory on its hill. */}
        <path d="M 74 50 h 12 v 3 h -12 Z" fill={k.paper} {...line(k, 0.45)} />
        <path d="M 77 50 a 3 3 0 0 1 6 0 Z" fill={k.paper} {...line(k, 0.45)} />
        <path d="M 74.5 50 a 1.4 1.4 0 0 1 2.8 0 M 82.7 50 a 1.4 1.4 0 0 1 2.8 0" fill={k.paper} {...line(k, 0.4)} />
      </g>
      <Ground k={k} top={80} seed={10} />
      <g data-layer="landmark">
        {palm(22, 86, 46, 3)}
        {palm(34, 88, 34, -2)}
        {palm(80, 87, 40, -3)}
      </g>
      <g data-layer="fore">
        <path d="M 40 100 L 48 82 H 52 L 60 100 Z" fill={k.paper} opacity="0.85" />
        <path d="M 40 100 L 48 82 M 60 100 L 52 82 M 50 84 V 86 M 50 89 V 92 M 50 95 V 99" fill="none" {...line(k, 0.45)} />
      </g>
    </>
  );
}

/** Any other city: a seeded hill town, so two cities never share one picture. */
function Generic({ k, seed }: { k: Kit; seed: number }) {
  const r = rng(seed);
  const moon = r() < 0.3;
  const sunX = 14 + r() * 72;
  const far: [number, number][] = Array.from({ length: 4 }, (_, i) => [8 + i * 27 + r() * 10, 40 + r() * 14]);
  const near: [number, number][] = Array.from({ length: 3 }, (_, i) => [14 + i * 34 + r() * 10, 56 + r() * 8]);
  const houses = Array.from({ length: 6 + Math.floor(r() * 3) }, () => ({ w: 6 + r() * 4, h: 6 + r() * 8 }));
  const spireAt = Math.floor(r() * houses.length);
  const totalW = houses.reduce((s, hh) => s + hh.w + 0.6, 0);
  let x = 50 - totalW / 2;
  const river = r() < 0.5;
  return (
    <>
      <Sky k={k} />
      <g data-layer="far">
        {moon ? (
          <g>
            <circle cx={sunX} cy="20" r="6" fill={k.paper} {...line(k, 0.55)} />
            <circle cx={sunX + 2.6} cy="18.4" r="5.2" fill={k.H} />
            {[[sunX - 14, 12], [sunX + 12, 26], [sunX + 18, 10]].map(([sx, sy], i) => (
              <path key={i} d={`M ${sx} ${sy - 1.6} V ${sy + 1.6} M ${sx - 1.6} ${sy} H ${sx + 1.6}`} {...line(k, 0.4)} />
            ))}
          </g>
        ) : <Sun k={k} cx={sunX} cy={20} r={5.5} />}
        <Cloud k={k} x={sunX > 50 ? 16 : 70} y={22} s={0.8} />
        <Birds k={k} x={sunX > 50 ? 30 : 52} y={34} />
        <Range k={k} peaks={far} base={70} snow={r() < 0.5} />
        <Range k={k} peaks={near} base={76} />
      </g>
      <g data-layer="town">
        {houses.map((hh, i) => {
          const hx = x;
          x += hh.w + 0.6;
          const base = 80;
          const top = base - hh.h;
          const roofH = hh.w * 0.55;
          return (
            <g key={i}>
              <rect x={hx} y={top} width={hh.w} height={hh.h} fill={k.paper} {...line(k, 0.45)} />
              <rect x={hx + hh.w * 0.6} y={top} width={hh.w * 0.4} height={hh.h} fill={k.D} opacity="0.7" />
              <path d={`M ${hx - 0.6} ${top} L ${hx + hh.w / 2} ${top - roofH} L ${hx + hh.w + 0.6} ${top} Z`} fill={k.mid} {...line(k, 0.45)} />
              <path d={`M ${hx + hh.w / 2} ${top - roofH} L ${hx + hh.w + 0.6} ${top} H ${hx + hh.w / 2} Z`} fill={k.D} />
              <rect x={hx + hh.w * 0.25} y={top + hh.h * 0.35} width={hh.w * 0.22} height={hh.h * 0.22} fill={k.ink} opacity="0.75" />
              {i === spireAt && (
                <>
                  <rect x={hx + hh.w / 2 - 1.6} y={top - roofH - 10} width="3.2" height="10" fill={k.paper} {...line(k, 0.45)} />
                  <path d={`M ${hx + hh.w / 2 - 2.2} ${top - roofH - 10} L ${hx + hh.w / 2} ${top - roofH - 18} L ${hx + hh.w / 2 + 2.2} ${top - roofH - 10} Z`} fill={k.mid} {...line(k, 0.45)} />
                  <path d={`M ${hx + hh.w / 2} ${top - roofH - 18} V ${top - roofH - 21}`} {...line(k, 0.4)} />
                  <circle cx={hx + hh.w / 2} cy={top - roofH - 6} r="0.9" fill="none" {...line(k, 0.35)} />
                </>
              )}
            </g>
          );
        })}
      </g>
      <Ground k={k} top={80} seed={seed} />
      <g data-layer="fore">
        {river ? (
          <>
            <path d="M 52 80 Q 40 88 52 92 Q 66 96 58 100 H 76 Q 82 94 66 90 Q 54 86 58 80 Z" fill={k.paper} />
            <path d="M 52 80 Q 40 88 52 92 Q 66 96 58 100 M 76 100 Q 82 94 66 90 Q 54 86 58 80" fill="none" {...line(k, 0.5)} />
            <path d="M 55 84 h 2 M 54 88 h 3 M 62 93 h 4 M 66 97 h 4" {...line(k, 0.35)} />
          </>
        ) : (
          <path d="M 46 80 Q 50 90 36 100 H 50 Q 58 90 50 80 Z" fill={k.paper} {...line(k, 0.45)} />
        )}
        <Bush k={k} x={10 + r() * 8} base={92} r={5} />
        <Fir k={k} x={84 + r() * 8} base={94} h={16} />
      </g>
    </>
  );
}

/** Any other city, second motif: a harbour with a lighthouse, boats and a seeded waterfront. */
function Harbour({ k, seed }: { k: Kit; seed: number }) {
  const r = rng(seed ^ 0x5bd1e995);
  const left = r() < 0.5;
  const lx = left ? 18 : 82;
  const fronts = Array.from({ length: 7 + Math.floor(r() * 4) }, () => ({ w: 4 + r() * 3.5, h: 5 + r() * 9, dome: r() < 0.15 }));
  const totalW = fronts.reduce((acc, f) => acc + f.w, 0);
  let x = left ? 100 - totalW - 4 : 4;
  return (
    <>
      <Sky k={k} />
      <g data-layer="far">
        <Sun k={k} cx={left ? 72 : 26} cy={20} r={5} />
        <Cloud k={k} x={left ? 22 : 62} y={24} s={0.75} />
        <Birds k={k} x={left ? 44 : 40} y={36} />
        <Range k={k} peaks={[[left ? 60 : 14, 52 + r() * 6], [left ? 84 : 40, 50 + r() * 6]]} base={64} />
      </g>
      <g data-layer="town">
        {fronts.map((f, i) => {
          const fx = x;
          x += f.w;
          const top = 66 - f.h;
          return (
            <g key={i}>
              <rect x={fx} y={top} width={f.w} height={f.h} fill={k.paper} {...line(k, 0.4)} />
              <rect x={fx} y={top} width={f.w} height={f.h} fill={k.V} opacity={i % 2 ? 0.55 : 0.25} />
              {f.dome
                ? <path d={`M ${fx} ${top} a ${f.w / 2} ${f.w / 2} 0 0 1 ${f.w} 0 Z`} fill={k.mid} {...line(k, 0.4)} />
                : <path d={`M ${fx} ${top} L ${fx + f.w / 2} ${top - 2.4} L ${fx + f.w} ${top} Z`} fill={k.mid} {...line(k, 0.4)} />}
              <path d={`M ${fx + f.w * 0.3} ${top + 3} v 1.6 M ${fx + f.w * 0.7} ${top + 3} v 1.6`} {...line(k, 0.4)} />
            </g>
          );
        })}
        <path d="M 0 66 H 100" {...line(k, 0.6)} />
      </g>
      <Water k={k} top={66} seed={seed} />
      <g data-layer="landmark">
        {/* Rocks, the striped lighthouse, its lamp room and beams. */}
        <path d={`M ${lx - 12} 86 Q ${lx - 8} 76 ${lx - 2} 78 Q ${lx + 6} 74 ${lx + 12} 86 Z`} fill={k.mid} {...line(k, 0.5)} />
        <path d={`M ${lx} 76 Q ${lx + 6} 74 ${lx + 12} 86 H ${lx + 2} Z`} fill={k.D} />
        <path d={`M ${lx - 4} 78 L ${lx - 2.6} 40 H ${lx + 2.6} L ${lx + 4} 78 Z`} fill={k.paper} {...line(k, 0.6)} />
        {[46, 58, 70].map((y) => {
          const w = (yy: number) => 2.6 + ((yy - 40) / 38) * 1.4;
          return <path key={y} d={`M ${lx - w(y)} ${y} H ${lx + w(y)} L ${lx + w(y + 5)} ${y + 5} H ${lx - w(y + 5)} Z`} fill={k.mid} {...line(k, 0.35)} />;
        })}
        <path d={`M ${lx} 40 H ${lx + 2.6} L ${lx + 4} 78 H ${lx} Z`} fill={k.D} opacity="0.7" />
        <rect x={lx - 3.6} y="38.6" width="7.2" height="1.6" fill={k.paper} {...line(k, 0.45)} />
        <rect x={lx - 2.2} y="33.6" width="4.4" height="5" fill={k.paper} {...line(k, 0.45)} />
        <path d={`M ${lx - 2.8} 33.6 Q ${lx} 29.6 ${lx + 2.8} 33.6 Z`} fill={k.mid} {...line(k, 0.45)} />
        <path d={`M ${lx} 29.8 V 27.6`} {...line(k, 0.4)} />
        <path d={`M ${lx + (left ? 3 : -3)} 36 L ${lx + (left ? 24 : -24)} 31 M ${lx + (left ? 3 : -3)} 36.4 L ${lx + (left ? 24 : -24)} 40`} {...line(k, 0.3)} strokeDasharray="1 1.2" />
      </g>
      <g data-layer="fore">
        {/* A sailing boat. */}
        {(() => {
          const bx = left ? 58 + r() * 14 : 22 + r() * 14;
          return (
            <g>
              <path d={`M ${bx - 7} 84 H ${bx + 7} L ${bx + 4.6} 87.4 H ${bx - 4.6} Z`} fill={k.paper} {...line(k, 0.5)} />
              <path d={`M ${bx} 84 V 68`} {...line(k, 0.5)} />
              <path d={`M ${bx + 0.6} 69 L ${bx + 7} 82.6 H ${bx + 0.6} Z`} fill={k.paper} {...line(k, 0.45)} />
              <path d={`M ${bx - 0.6} 71 L ${bx - 5.6} 82.6 H ${bx - 0.6} Z`} fill={k.paper} {...line(k, 0.45)} />
              <path d={`M ${bx + 0.6} 69 L ${bx + 7} 82.6 H ${bx + 3.6} Z`} fill={k.D} />
              <path d={`M ${bx} 68 l 2.2 0.8 l -2.2 0.8`} fill={k.ink} />
            </g>
          );
        })()}
      </g>
    </>
  );
}

/** One stamp picture for `landmark` (or the generic town when null), in the given palette. */
export function StampScene({ landmark, seed, p, pal }: { landmark: LandmarkKey | null; seed: number; p: string; pal: StampPalette }) {
  const k = kitFor(p, pal);
  const scene = (() => {
    switch (landmark) {
      case 'new-york': return <NewYork k={k} />;
      case 'beijing': return <Beijing k={k} />;
      case 'shanghai': return <Shanghai k={k} />;
      case 'budapest': return <Budapest k={k} />;
      case 'paris': return <Paris k={k} />;
      case 'london': return <London k={k} />;
      case 'san-francisco': return <SanFrancisco k={k} />;
      case 'tokyo': return <Tokyo k={k} />;
      case 'seattle': return <Seattle k={k} />;
      case 'portland': return <Portland k={k} />;
      case 'los-angeles': return <LosAngeles k={k} />;
      default: return seed % 3 === 1 ? <Harbour k={k} seed={seed} /> : <Generic k={k} seed={seed} />;
    }
  })();
  return <g data-art={landmark ?? 'generic'}>{scene}</g>;
}
