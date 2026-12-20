import { useId, type ReactNode } from 'react';
import { landmarkFor } from '@/components/CityLandmark';
import { EngravingDefs, StampScene, type StampPalette } from '@/components/map/stampArt';
import { mixHex } from '@/lib/stampColor';
import { STAMP_PAPER, stampInkFor, stampTiltFor } from '@/lib/travelStamps';
import type { StampStyle } from '@/lib/stampStyle';
import './collectibleStamp.css';

/** Width x height of every stamp, in SVG units. */
export const STAMP_W = 72;
export const STAMP_H = 90;

/** The cancellation ink: a worn blue-black, never the stamp's own colour, so it reads as printed over. */
const CANCEL_INK = '#2C3140';
/** Dark used to deepen a stamp ink into its engraving ink. */
const SOOT = '#1E1B17';

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h;
};

/** Up to two lines, split at the space nearest the middle. Never cut: the font shrinks instead. */
function nameLines(name: string, max = 11): string[] {
  if (Array.from(name).length <= max || !/\s/.test(name)) return [name];
  const mid = name.length / 2;
  let best = -1;
  for (let i = 0; i < name.length; i++) if (/\s/.test(name[i]) && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
  return [name.slice(0, best).trim(), name.slice(best + 1).trim()];
}

/** Font size that fits the longest line into `width` units, between `min` and `max`. */
function fitSize(lines: string[], width: number, max: number, min: number): number {
  const longest = Math.max(...lines.map((l) => Array.from(l).length * (/\P{ASCII}/u.test(l) ? 1 : 0.56)));
  return Math.max(min, Math.min(max, width / Math.max(longest, 1)));
}

/** A slight hand-ruled wave from x0 to x1 at height y (the cancel bars). */
function wave(x0: number, y: number, x1: number, amp = 1.6): string {
  let d = `M ${x0} ${y}`;
  for (let x = x0, up = true; x < x1; x += 4.5, up = !up) d += ` Q ${x + 2.25} ${y + (up ? -amp : amp)} ${Math.min(x + 4.5, x1)} ${y}`;
  return d;
}

/** A fine guilloche wiggle running round a rectangle (the security pattern in the frame band). */
function guilloche(x: number, y: number, w: number, h: number, step = 2.2, amp = 0.75): string {
  const pts: string[] = [];
  const edge = (x0: number, y0: number, x1: number, y1: number) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.max(2, Math.round(len / step));
    const nx = -(y1 - y0) / len, ny = (x1 - x0) / len;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const o = i % 2 ? amp : -amp;
      pts.push(`${(x0 + (x1 - x0) * t + nx * o).toFixed(2)} ${(y0 + (y1 - y0) * t + ny * o).toFixed(2)}`);
    }
  };
  edge(x, y, x + w, y); edge(x + w, y, x + w, y + h); edge(x + w, y + h, x, y + h); edge(x, y + h, x, y);
  return `M ${pts.join(' L ')} Z`;
}

/** Ink wear: speckled gaps like an old print or a rubber stamp. */
function Wear({ id, seed, strength = 5, wobble = 0 }: { id: string; seed: number; strength?: number; wobble?: number }) {
  return (
    <filter id={id} x="-10%" y="-10%" width="120%" height="120%">
      <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="2" seed={seed} result="wob" />
      <feDisplacementMap in="SourceGraphic" in2="wob" scale={wobble} xChannelSelector="R" yChannelSelector="G" result="d" />
      <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={seed + 1} result="n" />
      <feColorMatrix in="n" type="matrix" values={`0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -${strength + 2} ${strength}`} result="keep" />
      <feComposite in="d" in2="keep" operator="in" />
    </filter>
  );
}

/** Paper fibre and foxing, laid over a paper shape. */
function Grain({ id, seed, alpha = 0.16 }: { id: string; seed: number; alpha?: number }) {
  return (
    <filter id={id}>
      <feTurbulence type="fractalNoise" baseFrequency="1.3" numOctaves="2" seed={seed} />
      <feColorMatrix type="matrix" values={`0 0 0 0 0.42  0 0 0 0 0.35  0 0 0 0 0.25  0 0 0 ${alpha} 0`} />
      <feComposite in2="SourceGraphic" operator="in" />
    </filter>
  );
}

interface Props {
  look: StampStyle;
  name: string;
  country?: string;
  month?: string;
  year?: string;
  lang?: string;
  /** Passport look only: ink pressed straight onto the page around it, no slip of its own. */
  bare?: boolean;
}

/** The palette a stamp is printed in, from its ink. */
function palette(ink: string): StampPalette {
  return { paper: STAMP_PAPER, ink: mixHex(ink, SOOT, 0.28), tint: mixHex(ink, STAMP_PAPER, 0.84), mid: mixHex(ink, STAMP_PAPER, 0.56) };
}

/** The scene, fitted into a window of the stamp. */
function Picture({ uid, name, pal, x, y, w, h }: { uid: string; name: string; pal: StampPalette; x: number; y: number; w: number; h: number }) {
  return (
    <svg x={x} y={y} width={w} height={h} viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" overflow="hidden">
      <StampScene landmark={landmarkFor(name)} seed={hash(name.toLowerCase())} p={uid} pal={pal} />
    </svg>
  );
}

/** A round dated cancellation: the town on the ring, month and year inside, wavy bars trailing off. */
function Postmark({ uid, name, month, year, cx, cy, r, bars, seed, ink = CANCEL_INK }: {
  uid: string; name: string; month: string; year?: string; cx: number; cy: number; r: number; bars: [number, number]; seed: number; ink?: string;
}) {
  const ar = r - 3.6;
  return (
    <svg aria-hidden viewBox={`0 0 ${STAMP_W} ${STAMP_H}`} className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" fill="none">
      <defs>
        <Wear id={`${uid}-pm`} seed={seed + 3} strength={3.6} wobble={0.8} />
        <path id={`${uid}-arc`} d={`M ${cx - ar} ${cy} a ${ar} ${ar} 0 1 1 ${2 * ar} 0`} />
        <path id={`${uid}-arc2`} d={`M ${cx - ar} ${cy} a ${ar} ${ar} 0 0 0 ${2 * ar} 0`} />
      </defs>
      <g transform={`rotate(-9 ${cx} ${cy})`}>
      <g data-part="postmark" className="stamp-ink" filter={`url(#${uid}-pm)`} stroke={ink} fill={ink} opacity="0.82">
        {[0, 1, 2, 3].map((i) => (
          <path key={i} d={wave(bars[0], cy - 6 + i * 4, bars[1])} fill="none" strokeWidth="0.85" />
        ))}
        <circle cx={cx} cy={cy} r={r + 1.2} fill={STAMP_PAPER} fillOpacity="0" />
        <circle cx={cx} cy={cy} r={r} fill="none" strokeWidth="1.2" />
        <circle cx={cx} cy={cy} r={r - 1.3} fill="none" strokeWidth="0.35" />
        <text stroke="none" fontSize={Math.min(3, (r * 2.4) / Math.max(Array.from(name).length * 0.6, 1))} className="font-serif" letterSpacing="0.25">
          <textPath href={`#${uid}-arc`} startOffset="50%" textAnchor="middle">{name}</textPath>
        </text>
        <text stroke="none" fontSize="2.6" className="font-serif">
          <textPath href={`#${uid}-arc2`} startOffset="50%" textAnchor="middle">✶ ✶ ✶</textPath>
        </text>
        <path d={`M ${cx - r + 4.6} ${cy - 3.2} H ${cx + r - 4.6} M ${cx - r + 4.6} ${cy + 4.4} H ${cx + r - 4.6}`} strokeWidth="0.3" />
        <text stroke="none" x={cx} y={cy + 0.6} fontSize="3.6" fontWeight="700" textAnchor="middle" className="font-serif">{month}</text>
        {year && <text stroke="none" x={cx} y={cy + 3.7} fontSize="2.5" textAnchor="middle" className="font-serif">{year}</text>}
      </g>
      </g>
    </svg>
  );
}

/** Style A: an engraved postage stamp: perforated paper, a guilloche frame, the picture, country and city tablets. */
function PostageStamp({ name, country, month, year }: Props) {
  const uid = useId().replace(/:/g, '');
  const pal = palette(stampInkFor(name));
  const seed = hash(name.toLowerCase()) % 97;
  const lines = nameLines(name);
  const size = fitSize(lines, 52, lines.length > 1 ? 6 : 7.4, 4.6);
  const win = { x: 10.5, y: 17, w: 51, h: 46 };
  const teeth = (len: number, step: number) => {
    const n = Math.round(len / step);
    return Array.from({ length: n - 1 }, (_, i) => ((i + 1) * len) / n);
  };
  const corners: [number, number][] = [[7.6, 7.6], [STAMP_W - 7.6, 7.6], [7.6, STAMP_H - 7.6], [STAMP_W - 7.6, STAMP_H - 7.6]];
  return (
    <>
      <svg aria-hidden viewBox={`0 0 ${STAMP_W} ${STAMP_H}`} className="absolute inset-0 h-full w-full overflow-visible" fill="none">
        <defs>
          <mask id={`${uid}-perf`} data-part="perforation">
            <rect width={STAMP_W} height={STAMP_H} fill="#fff" />
            {teeth(STAMP_W, 5).flatMap((x) => [<circle key={`t${x}`} cx={x} cy={0} r={1.75} fill="#000" />, <circle key={`b${x}`} cx={x} cy={STAMP_H} r={1.75} fill="#000" />])}
            {teeth(STAMP_H, 5).flatMap((y) => [<circle key={`l${y}`} cx={0} cy={y} r={1.75} fill="#000" />, <circle key={`r${y}`} cx={STAMP_W} cy={y} r={1.75} fill="#000" />])}
          </mask>
          <Grain id={`${uid}-grain`} seed={seed} />
          <Wear id={`${uid}-wear`} seed={seed} strength={7} />
          <EngravingDefs p={uid} ink={pal.ink} />
        </defs>
        <g mask={`url(#${uid}-perf)`}>
          <rect width={STAMP_W} height={STAMP_H} fill={STAMP_PAPER} />
          <rect width={STAMP_W} height={STAMP_H} fill={STAMP_PAPER} filter={`url(#${uid}-grain)`} />
        </g>
        {/* The printed frame: a solid band with a guilloche wiggle, corner rosettes, tablets. */}
        <g filter={`url(#${uid}-wear)`}>
          <rect x="5" y="5" width={STAMP_W - 10} height={STAMP_H - 10} fill={pal.tint} />
          <rect x="6.6" y="6.6" width={STAMP_W - 13.2} height={STAMP_H - 13.2} stroke={pal.ink} strokeWidth="2.6" />
          <path d={guilloche(6.6, 6.6, STAMP_W - 13.2, STAMP_H - 13.2)} stroke={STAMP_PAPER} strokeWidth="0.4" />
          <rect x="4.6" y="4.6" width={STAMP_W - 9.2} height={STAMP_H - 9.2} stroke={pal.ink} strokeWidth="0.35" />
          {corners.map(([x, y]) => (
            <g key={`${x}-${y}`}>
              <circle cx={x} cy={y} r="2.2" fill={STAMP_PAPER} stroke={pal.ink} strokeWidth="0.5" />
              <circle cx={x} cy={y} r="0.8" fill={pal.ink} />
            </g>
          ))}
          <rect x={win.x - 1.3} y={win.y - 1.3} width={win.w + 2.6} height={win.h + 2.6} stroke={pal.ink} strokeWidth="0.35" />
          {/* Bottom tablet ornament (one-line names): a rule with a centre lozenge. */}
          {lines.length === 1 && (
            <>
              <path d={`M 16 ${STAMP_H - 12.6} H 32.5 M 39.5 ${STAMP_H - 12.6} H 56`} stroke={pal.ink} strokeWidth="0.35" />
              <path d={`M 36 ${STAMP_H - 14.2} l 1.6 1.6 l -1.6 1.6 l -1.6 -1.6 Z`} fill={pal.ink} />
            </>
          )}
        </g>
        <Picture uid={uid} name={name} pal={pal} x={win.x} y={win.y} w={win.w} h={win.h} />
        <rect x={win.x} y={win.y} width={win.w} height={win.h} stroke={pal.ink} strokeWidth="0.7" />
        <g fill={pal.ink} textAnchor="middle" className="font-serif">
          {country && (
            <text x="10.5" y="14.2" textAnchor="start" fontSize={fitSize([country], 33, 4.2, 2.8)} letterSpacing="0.35">{country}</text>
          )}
          {lines.map((l, i) => (
            <text key={i} x={STAMP_W / 2} y={(lines.length > 1 ? 72.4 : 70.6) + (i - (lines.length - 1) / 2) * (size + 0.8) + size / 3} fontSize={size} fontWeight="700">{l}</text>
          ))}
        </g>
      </svg>
      {/* The cancellation strikes the picture's top-right corner; its wavy bars run off the stamp's edge. */}
      {month && <Postmark uid={`${uid}p`} name={name} month={month} year={year} cx={54} cy={25} r={11} bars={[65, 80]} seed={seed} />}
    </>
  );
}

/** A tiny plane, drawn as one ink path. */
const PLANE = 'M -6 0.6 L 5 0.6 Q 7 0 5 -0.6 L -6 -0.6 Z M -1.5 0 L -4 4 L -2.6 4 L 1.6 0 L -2.6 -4 L -4 -4 Z M -6 0 L -7.2 2 L -6.4 2 L -4.8 0 L -6.4 -2 L -7.2 -2 Z';

/** Style B: a rubber entry stamp (round or boxed, from the name) inked onto a small passport slip. */
function PassportStamp({ name, country, month, year, lang, bare }: Props) {
  const uid = useId().replace(/:/g, '');
  const stampInk = mixHex(stampInkFor(name), SOOT, 0.12);
  const seed = hash(name.toLowerCase()) % 97;
  const round = seed % 2 === 0;
  const cx = STAMP_W / 2, cy = STAMP_H / 2;
  const date = month ? (lang === 'zh' ? `${year}年${month}` : `${month} ${year}`) : '';
  const arrived = lang === 'zh' ? '入境' : 'Arrived';
  // One ink, no wash: the picture is pure line work, like a carved rubber die.
  const pal: StampPalette = { paper: STAMP_PAPER, tint: STAMP_PAPER, mid: STAMP_PAPER, ink: stampInk };
  const R = 30, ar = R - 4.4;
  return (
    <svg aria-hidden viewBox={`0 0 ${STAMP_W} ${STAMP_H}`} className="absolute inset-0 h-full w-full overflow-visible" fill="none">
      <defs>
        <Grain id={`${uid}-grain`} seed={seed} alpha={0.12} />
        <Wear id={`${uid}-rubber`} seed={seed} strength={6} wobble={1} />
        <EngravingDefs p={uid} ink={stampInk} />
        <path id={`${uid}-top`} d={`M ${cx - ar} ${cy} a ${ar} ${ar} 0 1 1 ${2 * ar} 0`} />
        <path id={`${uid}-bot`} d={`M ${cx - ar} ${cy} a ${ar} ${ar} 0 0 0 ${2 * ar} 0`} />
        <clipPath id={`${uid}-slip`}><rect x="0.5" y="0.5" width={STAMP_W - 1} height={STAMP_H - 1} rx="1.5" /></clipPath>
        <clipPath id={`${uid}-win`}>{round ? <circle cx={cx} cy={cy} r="17" /> : <rect x="12" y="22" width="48" height="34" rx="2" />}</clipPath>
      </defs>
      {/* The passport slip the mark is pressed on: ivory with faint security lines. */}
      {!bare && (
        <>
          <rect x="0.5" y="0.5" width={STAMP_W - 1} height={STAMP_H - 1} rx="1.5" fill={STAMP_PAPER} />
          <rect x="0.5" y="0.5" width={STAMP_W - 1} height={STAMP_H - 1} rx="1.5" fill={STAMP_PAPER} filter={`url(#${uid}-grain)`} />
          <g clipPath={`url(#${uid}-slip)`}>
            {Array.from({ length: 14 }, (_, i) => <path key={i} d={`M 0 ${i * 8} L ${STAMP_W} ${i * 8 - 18}`} stroke={stampInk} strokeOpacity="0.07" strokeWidth="0.5" />)}
          </g>
        </>
      )}
      <g transform={`rotate(${(seed % 7) - 3} ${cx} ${cy})`}>
      <g data-part="postmark" className="stamp-ink" filter={`url(#${uid}-rubber)`}>
        {round ? (
          <>
            <circle cx={cx} cy={cy} r={R + 2} stroke={stampInk} strokeWidth="2" />
            <circle cx={cx} cy={cy} r={R - 0.6} stroke={stampInk} strokeWidth="0.6" />
            <circle cx={cx} cy={cy} r="18" stroke={stampInk} strokeWidth="0.9" />
            <g clipPath={`url(#${uid}-win)`}>
              <Picture uid={uid} name={name} pal={pal} x={cx - 17} y={cy - 17} w={34} h={34} />
            </g>
            <g fill={stampInk} className="font-serif">
              <text fontSize={fitSize([name], 50, 5.4, 3.6)} fontWeight="700" letterSpacing="0.3">
                <textPath href={`#${uid}-top`} startOffset="50%" textAnchor="middle">{name}</textPath>
              </text>
              <text fontSize="4" letterSpacing="0.3">
                <textPath href={`#${uid}-bot`} startOffset="50%" textAnchor="middle">{date || arrived}</textPath>
              </text>
              <path d={PLANE} transform={`translate(${cx - R + 1.2} ${cy}) rotate(-90) scale(0.42)`} />
              <path d={PLANE} transform={`translate(${cx + R - 1.2} ${cy}) rotate(90) scale(0.42)`} />
            </g>
          </>
        ) : (
          <>
            <rect x="4" y="9" width={STAMP_W - 8} height={STAMP_H - 18} rx="4" stroke={stampInk} strokeWidth="2" />
            <rect x="7" y="12" width={STAMP_W - 14} height={STAMP_H - 24} rx="2.4" stroke={stampInk} strokeWidth="0.6" />
            <g fill={stampInk} textAnchor="middle" className="font-serif">
              <text x={cx} y="19.4" fontSize="4.2" letterSpacing="0.5">{country || arrived}</text>
            </g>
            <g clipPath={`url(#${uid}-win)`}>
              <Picture uid={uid} name={name} pal={pal} x={12} y={22} w={48} h={34} />
            </g>
            <rect x="12" y="22" width="48" height="34" rx="2" stroke={stampInk} strokeWidth="0.8" />
            <g fill={stampInk} textAnchor="middle" className="font-serif">
              {nameLines(name, 12).map((l, i, all) => (
                <text key={i} x={cx} y={63.5 + i * 5.4} fontSize={fitSize(all, 52, 5.6, 3.8)} fontWeight="700">{l}</text>
              ))}
              {date && <text x={cx} y={STAMP_H - 13.6} fontSize="4.2">{date}</text>}
            </g>
            <path d={PLANE} transform={`translate(${cx - 22} ${STAMP_H - 15}) scale(0.42)`} fill={stampInk} />
          </>
        )}
      </g>
      </g>
    </svg>
  );
}

/** Style C: a die-cut luggage label: a full-colour picture, the city on a ribbon, a round month seal. */
function LuggageLabel({ name, country, month, year }: Props) {
  const uid = useId().replace(/:/g, '');
  const base = stampInkFor(name);
  const pal: StampPalette = { paper: STAMP_PAPER, ink: mixHex(base, SOOT, 0.4), tint: mixHex(base, STAMP_PAPER, 0.7), mid: mixHex(base, STAMP_PAPER, 0.38) };
  const seed = hash(name.toLowerCase()) % 97;
  const lines = nameLines(name);
  const size = fitSize(lines, 50, lines.length > 1 ? 6.4 : 8, 5);
  return (
    <>
      <svg aria-hidden viewBox={`0 0 ${STAMP_W} ${STAMP_H}`} className="absolute inset-0 h-full w-full overflow-visible" fill="none">
        <defs>
          <Grain id={`${uid}-grain`} seed={seed} alpha={0.2} />
          <EngravingDefs p={uid} ink={pal.ink} />
          <clipPath id={`${uid}-win`}><rect x="6" y="6" width={STAMP_W - 12} height="54" rx="6" /></clipPath>
        </defs>
        {/* Die-cut label: ivory edge, ink border, picture, ribbon, footer. */}
        <rect width={STAMP_W} height={STAMP_H} rx="10" fill={STAMP_PAPER} />
        <rect x="2.6" y="2.6" width={STAMP_W - 5.2} height={STAMP_H - 5.2} rx="8" fill={base} />
        <rect x="2.6" y="2.6" width={STAMP_W - 5.2} height={STAMP_H - 5.2} rx="8" fill={base} filter={`url(#${uid}-grain)`} />
        <g clipPath={`url(#${uid}-win)`}>
          <Picture uid={uid} name={name} pal={pal} x={6} y={6} w={STAMP_W - 12} h={54} />
        </g>
        <rect x="6" y="6" width={STAMP_W - 12} height="54" rx="6" stroke={STAMP_PAPER} strokeOpacity="0.8" strokeWidth="0.7" />
        {/* The ribbon across the picture's foot, its tails folded behind. */}
        <path d={`M 1 ${57 - lines.length * 2} H 9 V ${71 + lines.length * 2} H 1 L 4 ${64} Z`} fill={pal.ink} />
        <path d={`M ${STAMP_W - 1} ${57 - lines.length * 2} H ${STAMP_W - 9} V ${71 + lines.length * 2} H ${STAMP_W - 1} L ${STAMP_W - 4} 64 Z`} fill={pal.ink} />
        <rect x="5" y={55 - lines.length * 2} width={STAMP_W - 10} height={14 + lines.length * 4} rx="1" fill={STAMP_PAPER} stroke={pal.ink} strokeWidth="0.8" />
        <rect x="6.6" y={56.6 - lines.length * 2} width={STAMP_W - 13.2} height={10.8 + lines.length * 4} rx="0.6" stroke={pal.ink} strokeWidth="0.3" />
        <g fill={pal.ink} textAnchor="middle" className="font-serif" fontStyle="italic">
          {lines.map((l, i) => (
            <text key={i} x={STAMP_W / 2} y={64 + (i - (lines.length - 1) / 2) * (size + 0.8) + size / 3} fontSize={size} fontWeight="700">{l}</text>
          ))}
        </g>
        <g fill={STAMP_PAPER} textAnchor="middle" className="font-serif">
          {country && <text x={STAMP_W / 2} y={STAMP_H - 8.4} fontSize={fitSize([country], 44, 4, 3)} letterSpacing="0.4" fillOpacity="0.92">{country}</text>}
        </g>
      </svg>
      {month && (
        <svg aria-hidden viewBox={`0 0 ${STAMP_W} ${STAMP_H}`} className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" fill="none">
          <g transform={`rotate(12 ${STAMP_W - 10} 11)`}>
          <g data-part="postmark" className="stamp-ink">
            {/* A scalloped seal. */}
            <path
              d={Array.from({ length: 24 }, (_, i) => {
                const a = (i / 24) * Math.PI * 2;
                const rr = i % 2 ? 9.4 : 10.8;
                return `${i ? 'L' : 'M'} ${STAMP_W - 10 + Math.cos(a) * rr} ${11 + Math.sin(a) * rr}`;
              }).join(' ') + ' Z'}
              fill={STAMP_PAPER}
              stroke={pal.ink}
              strokeWidth="0.6"
            />
            <circle cx={STAMP_W - 10} cy="11" r="7.2" fill="none" stroke={pal.ink} strokeWidth="0.4" strokeDasharray="0.8 0.7" />
            <text x={STAMP_W - 10} y="11.4" fontSize="4.6" fontWeight="700" textAnchor="middle" fill={pal.ink} className="font-serif">{month}</text>
            {year && <text x={STAMP_W - 10} y="15.6" fontSize="2.8" textAnchor="middle" fill={pal.ink} className="font-serif">{year}</text>}
          </g>
          </g>
        </svg>
      )}
    </>
  );
}

/**
 * One collectible travel stamp, in one of three looks (see `stampStyle.ts`).
 * Colour, picture, tilt and wear come from the name alone, so a stamp looks the
 * same every time. Decorative: the row or button around it carries the words.
 */
export function CollectibleStamp({ look, name, country, month, year, lang, landing, bare }: Props & { landing?: boolean }) {
  const tilt = stampTiltFor(name) * (look === 'b' ? (bare ? 1.6 : 0.8) : 0.6);
  const body: ReactNode =
    look === 'b' ? <PassportStamp look={look} name={name} country={country} month={month} year={year} lang={lang} bare={bare} />
      : look === 'c' ? <LuggageLabel look={look} name={name} country={country} month={month} year={year} />
        : <PostageStamp look={look} name={name} country={country} month={month} year={year} />;
  return (
    <div
      data-testid="collectible-stamp"
      data-stamp-style={look}
      data-landing={landing ? 'true' : undefined}
      className={`collectible-stamp relative w-full ${landing ? 'stamp-landing' : ''}`}
      style={{ aspectRatio: `${STAMP_W} / ${STAMP_H}` }}
    >
      <div
        className="collectible-stamp-body absolute inset-0"
        style={{ transform: `rotate(${tilt}deg)`, filter: bare && look === 'b' ? undefined : 'drop-shadow(0 1px 1px hsl(0 0% 0% / 0.28)) drop-shadow(0 3px 6px hsl(0 0% 0% / 0.14))' }}
      >
        {body}
      </div>
    </div>
  );
}
