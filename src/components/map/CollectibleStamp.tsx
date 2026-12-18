import { useId, type ReactNode } from 'react';
import { CityLandmark, landmarkFor } from '@/components/CityLandmark';
import { STAMP_INKS, STAMP_PAPER, stampInkFor, stampTiltFor } from '@/lib/travelStamps';
import type { StampStyle } from '@/lib/stampStyle';
import './collectibleStamp.css';

/** Width x height of every stamp slot, in SVG units (1 unit = 1 CSS px at the strip's size). */
export const STAMP_W = 72;
export const STAMP_H = 90;

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h;
};

/** Up to two lines, split at the space nearest the middle. Never cut: the font shrinks instead. */
function nameLines(name: string): string[] {
  if (Array.from(name).length <= 10 || !/\s/.test(name)) return [name];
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
function wave(x0: number, y: number, x1: number): string {
  let d = `M ${x0} ${y}`;
  for (let x = x0, up = true; x < x1; x += 5, up = !up) d += ` Q ${x + 2.5} ${y + (up ? -1.8 : 1.8)} ${Math.min(x + 5, x1)} ${y}`;
  return d;
}

/** Ink wear: speckled gaps like a real rubber stamp or an old print. */
function Wear({ id, seed, strength = 5 }: { id: string; seed: number; strength?: number }) {
  return (
    <filter id={id} x="-10%" y="-10%" width="120%" height="120%">
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={seed} result="n" />
      <feColorMatrix in="n" type="matrix" values={`0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -${strength + 2} ${strength}`} result="keep" />
      <feComposite in="SourceGraphic" in2="keep" operator="in" />
    </filter>
  );
}

const box = (x: number, y: number, w: number, h: number) => ({
  left: `${(x / STAMP_W) * 100}%`, top: `${(y / STAMP_H) * 100}%`, width: `${(w / STAMP_W) * 100}%`, height: `${(h / STAMP_H) * 100}%`,
});

interface Props {
  look: StampStyle;
  name: string;
  month?: string;
  year?: string;
  lang?: string;
}

/** Style A: perforated ivory postage stamp, landmark window, round postmark over the top-right corner. */
function PostageStamp({ name, month, year }: Props) {
  const uid = useId().replace(/:/g, '');
  const ink = stampInkFor(name);
  const seed = hash(name.toLowerCase()) % 97;
  const landmark = landmarkFor(name);
  const lines = nameLines(name);
  const size = fitSize(lines, 58, 9, 6);
  const win = { x: 8, y: 8, w: 56, h: 52 };
  const ring = { cx: 55, cy: 17, r: 14 };
  const initial = Array.from(name.trim())[0]?.toUpperCase() ?? '·';
  const teeth = (len: number, step: number) => {
    const n = Math.round(len / step);
    return Array.from({ length: n - 1 }, (_, i) => ((i + 1) * len) / n);
  };
  return (
    <>
      <svg aria-hidden viewBox={`0 0 ${STAMP_W} ${STAMP_H}`} className="absolute inset-0 h-full w-full overflow-visible" fill="none">
        <defs>
          <mask id={`${uid}-perf`} data-part="perforation">
            <rect width={STAMP_W} height={STAMP_H} fill="#fff" />
            {teeth(STAMP_W, 6).flatMap((x) => [<circle key={`t${x}`} cx={x} cy={0} r={1.9} fill="#000" />, <circle key={`b${x}`} cx={x} cy={STAMP_H} r={1.9} fill="#000" />])}
            {teeth(STAMP_H, 6).flatMap((y) => [<circle key={`l${y}`} cx={0} cy={y} r={1.9} fill="#000" />, <circle key={`r${y}`} cx={STAMP_W} cy={y} r={1.9} fill="#000" />])}
          </mask>
          <filter id={`${uid}-grain`}>
            <feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="2" seed={seed} />
            <feColorMatrix type="matrix" values="0 0 0 0 0.45  0 0 0 0 0.38  0 0 0 0 0.28  0 0 0 0.16 0" />
            <feComposite in2="SourceGraphic" operator="in" />
          </filter>
          <Wear id={`${uid}-wear`} seed={seed} />
        </defs>
        <g mask={`url(#${uid}-perf)`}>
          <rect width={STAMP_W} height={STAMP_H} fill={STAMP_PAPER} />
          <rect width={STAMP_W} height={STAMP_H} fill={STAMP_PAPER} filter={`url(#${uid}-grain)`} />
        </g>
        <g filter={`url(#${uid}-wear)`} stroke={ink}>
          <rect x="4.5" y="4.5" width={STAMP_W - 9} height={STAMP_H - 9} strokeWidth="0.9" strokeOpacity="0.85" />
          <rect x={win.x - 0.8} y={win.y - 0.8} width={win.w + 1.6} height={win.h + 1.6} strokeWidth="0.6" strokeOpacity="0.7" />
        </g>
        <g filter={`url(#${uid}-wear)`} fill={ink} textAnchor="middle" className="font-serif">
          {lines.map((l, i) => (
            <text key={i} x={STAMP_W / 2} y={73 + (i - (lines.length - 1) / 2) * (size + 1.5) + size / 3} fontSize={size} fontWeight="600">{l}</text>
          ))}
          {!landmark && <text x={win.x + win.w / 2} y={win.y + win.h / 2 + 12} fontSize="34" fontWeight="600" fillOpacity="0.8">{initial}</text>}
        </g>
      </svg>
      {landmark && (
        <div className="absolute overflow-hidden" style={box(win.x, win.y, win.w, win.h)}>
          <CityLandmark landmark={landmark} className="h-full w-full" />
        </div>
      )}
      {month && (
        <svg aria-hidden viewBox={`0 0 ${STAMP_W} ${STAMP_H}`} className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" fill="none">
          <defs>
            <Wear id={`${uid}-ink`} seed={seed + 3} strength={4} />
            <path id={`${uid}-arc`} d={`M ${ring.cx - ring.r + 3.4} ${ring.cy} a ${ring.r - 3.4} ${ring.r - 3.4} 0 1 1 ${2 * (ring.r - 3.4)} 0`} />
          </defs>
          <g data-part="postmark" className="stamp-ink" filter={`url(#${uid}-ink)`} stroke={ink} fill={ink}>
            {[0, 1, 2].map((i) => (
              <path key={i} d={wave(win.x + 2, ring.cy - 4 + i * 4, ring.cx - ring.r - 1)} fill="none" strokeWidth="0.9" strokeOpacity="0.55" />
            ))}
            <circle cx={ring.cx} cy={ring.cy} r={ring.r} fill="none" strokeWidth="1.3" strokeOpacity="0.9" />
            <circle cx={ring.cx} cy={ring.cy} r={ring.r - 6.6} fill="none" strokeWidth="0.5" strokeOpacity="0.7" />
            <text stroke="none" fontSize={Math.min(3.6, 34 / Math.max(Array.from(name).length * 0.6, 1))} className="font-serif" letterSpacing="0.2">
              <textPath href={`#${uid}-arc`} startOffset="50%" textAnchor="middle">{name}</textPath>
            </text>
            <text stroke="none" x={ring.cx} y={ring.cy + 0.6} fontSize="4.6" fontWeight="700" textAnchor="middle" className="font-serif">{month}</text>
            <text stroke="none" x={ring.cx} y={ring.cy + 5} fontSize="3.6" textAnchor="middle" className="font-serif">{year}</text>
          </g>
        </svg>
      )}
    </>
  );
}

/** A tiny plane, drawn as one ink path. */
const PLANE = 'M -6 0.6 L 5 0.6 Q 7 0 5 -0.6 L -6 -0.6 Z M -1.5 0 L -4 4 L -2.6 4 L 1.6 0 L -2.6 -4 L -4 -4 Z M -6 0 L -7.2 2 L -6.4 2 L -4.8 0 L -6.4 -2 L -7.2 -2 Z';

/** Style B: an inked passport entry mark (oval or box from the name), pressed straight on the page. */
function PassportStamp({ name, month, year, lang }: Props) {
  const uid = useId().replace(/:/g, '');
  const ink = stampInkFor(name);
  const seed = hash(name.toLowerCase()) % 97;
  const oval = seed % 2 === 0;
  const lines = nameLines(name);
  const size = fitSize(lines, oval ? 46 : 52, 8.5, 5.6);
  const cy = STAMP_H / 2;
  const arrived = lang === 'zh' ? '入境' : 'arrived';
  return (
    <svg aria-hidden viewBox={`0 0 ${STAMP_W} ${STAMP_H}`} className="absolute inset-0 h-full w-full overflow-visible" fill="none">
      <defs>
        <filter id={`${uid}-rubber`} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="2" seed={seed} result="wob" />
          <feDisplacementMap in="SourceGraphic" in2="wob" scale="1.6" xChannelSelector="R" yChannelSelector="G" result="d" />
          <feTurbulence type="fractalNoise" baseFrequency="0.95" numOctaves="2" seed={seed + 1} result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -6 4.6" result="keep" />
          <feComposite in="d" in2="keep" operator="in" />
        </filter>
      </defs>
      <g data-part="postmark" className="stamp-ink" filter={`url(#${uid}-rubber)`} stroke={ink} fill={ink}>
        {oval ? (
          <>
            <ellipse cx={STAMP_W / 2} cy={cy} rx="34" ry="27" fill="none" strokeWidth="2" />
            <ellipse cx={STAMP_W / 2} cy={cy} rx="30" ry="23" fill="none" strokeWidth="0.7" />
          </>
        ) : (
          <>
            <rect x="2" y={cy - 26} width={STAMP_W - 4} height="52" rx="5" fill="none" strokeWidth="2" />
            <rect x="5.5" y={cy - 22.5} width={STAMP_W - 11} height="45" rx="3" fill="none" strokeWidth="0.7" />
          </>
        )}
        <g stroke="none" textAnchor="middle" className="font-serif">
          <text x={STAMP_W / 2} y={cy - 12.5} fontSize="5" letterSpacing="0.6">{arrived}</text>
          {lines.map((l, i) => (
            <text key={i} x={STAMP_W / 2} y={cy + 1 + (i - (lines.length - 1) / 2) * (size + 1) + size / 3} fontSize={size} fontWeight="700">{l}</text>
          ))}
          {month && <text x={STAMP_W / 2} y={cy + 17} fontSize="5.6" fontWeight="600">{lang === 'zh' ? `${year}年${month}` : `${month} ${year}`}</text>}
        </g>
        <path d={PLANE} transform={`translate(${STAMP_W / 2 - 20} ${cy - 14}) rotate(-18) scale(0.8)`} stroke="none" />
      </g>
    </svg>
  );
}

/** Style C: a die-cut luggage label: ivory edge, ink body, landmark medallion, the city across a band. */
function LuggageLabel({ name, month, year }: Props) {
  const uid = useId().replace(/:/g, '');
  const ink = stampInkFor(name);
  const seed = hash(name.toLowerCase()) % 97;
  const landmark = landmarkFor(name);
  const lines = nameLines(name);
  const size = fitSize(lines, 58, 10, 6.2);
  const med = { cx: STAMP_W / 2, cy: 30, r: 19 };
  const initial = Array.from(name.trim())[0]?.toUpperCase() ?? '·';
  return (
    <>
      <svg aria-hidden viewBox={`0 0 ${STAMP_W} ${STAMP_H}`} className="absolute inset-0 h-full w-full overflow-visible" fill="none">
        <defs>
          <filter id={`${uid}-grain`}>
            <feTurbulence type="fractalNoise" baseFrequency="1.2" numOctaves="2" seed={seed} />
            <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.12 0" />
            <feComposite in2="SourceGraphic" operator="in" />
          </filter>
        </defs>
        <rect x="0" y="0" width={STAMP_W} height={STAMP_H} rx="11" fill={STAMP_PAPER} />
        <rect x="3.5" y="3.5" width={STAMP_W - 7} height={STAMP_H - 7} rx="8" fill={ink} />
        <rect x="3.5" y="3.5" width={STAMP_W - 7} height={STAMP_H - 7} rx="8" fill={ink} filter={`url(#${uid}-grain)`} />
        <path d={`M 3.5 56 H ${STAMP_W - 3.5}`} stroke={STAMP_PAPER} strokeOpacity="0.55" strokeWidth="0.6" strokeDasharray="1.5 1.5" />
        <path d={`M 3.5 ${STAMP_H - 14} H ${STAMP_W - 3.5}`} stroke={STAMP_PAPER} strokeOpacity="0.55" strokeWidth="0.6" strokeDasharray="1.5 1.5" />
        <circle cx={med.cx} cy={med.cy} r={med.r + 1.6} fill={STAMP_PAPER} />
        {!landmark && <text x={med.cx} y={med.cy + 9} fontSize="26" fontWeight="600" textAnchor="middle" fill={ink} className="font-serif">{initial}</text>}
        <g fill={STAMP_PAPER} textAnchor="middle" className="font-serif" fontStyle="italic">
          {lines.map((l, i) => (
            <text key={i} x={STAMP_W / 2} y={66 + (i - (lines.length - 1) / 2) * (size + 1) + size / 3} fontSize={size} fontWeight="700">{l}</text>
          ))}
          {year && <text x={STAMP_W / 2} y={STAMP_H - 6.5} fontSize="5" fontStyle="normal" fillOpacity="0.85" letterSpacing="0.8">{year}</text>}
        </g>
      </svg>
      {landmark && (
        <div className="absolute overflow-hidden rounded-full" style={box(med.cx - med.r, med.cy - med.r, med.r * 2, med.r * 2)}>
          <CityLandmark landmark={landmark} className="h-full w-full scale-110" />
        </div>
      )}
      {month && (
        <svg aria-hidden viewBox={`0 0 ${STAMP_W} ${STAMP_H}`} className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" fill="none">
          <g data-part="postmark" className="stamp-ink">
            <circle cx={STAMP_W - 9} cy="10" r="10" fill={STAMP_PAPER} stroke={ink} strokeWidth="1.2" />
            <circle cx={STAMP_W - 9} cy="10" r="7.6" fill="none" stroke={ink} strokeWidth="0.5" strokeDasharray="1 0.8" />
            <text x={STAMP_W - 9} y="11.8" fontSize="5.4" fontWeight="700" textAnchor="middle" fill={ink} className="font-serif">{month}</text>
          </g>
        </svg>
      )}
    </>
  );
}

/**
 * One collectible travel stamp for the Map shelf, in one of three looks (see
 * `stampStyle.ts`). Colour, tilt and wear come from the name alone, so a stamp
 * looks the same every time. Decorative: the button around it carries the words.
 */
export function CollectibleStamp({ look, name, month, year, lang, landing }: Props & { landing?: boolean }) {
  const tilt = stampTiltFor(name) * (look === 'b' ? 2.2 : 1);
  const body: ReactNode =
    look === 'b' ? <PassportStamp look={look} name={name} month={month} year={year} lang={lang} />
      : look === 'c' ? <LuggageLabel look={look} name={name} month={month} year={year} />
        : <PostageStamp look={look} name={name} month={month} year={year} />;
  return (
    <div
      data-testid="collectible-stamp"
      data-stamp-style={look}
      data-landing={landing ? 'true' : undefined}
      className={`collectible-stamp relative w-full ${landing ? 'stamp-landing' : ''}`}
      style={{ aspectRatio: `${STAMP_W} / ${STAMP_H}` }}
    >
      <div
        className="absolute inset-0"
        style={{ transform: `rotate(${tilt}deg)`, filter: look === 'b' ? undefined : 'drop-shadow(0 1px 1.5px hsl(0 0% 0% / 0.3))' }}
      >
        {body}
      </div>
    </div>
  );
}

/** A faint outline where the next stamp will go, in the same shape as the look. */
export function EmptyStampSlot({ look }: { look: StampStyle }) {
  return (
    <svg aria-hidden viewBox={`0 0 ${STAMP_W} ${STAMP_H}`} className="h-auto w-full text-foreground/15" fill="none">
      {look === 'b' ? (
        // On the ivory passport page: a faint ink outline, not the page-text colour.
        <ellipse cx={STAMP_W / 2} cy={STAMP_H / 2} rx="33" ry="26" stroke={STAMP_INKS[0]} strokeOpacity="0.22" strokeWidth="1" strokeDasharray="2 3" />
      ) : (
        <rect x="2" y="2" width={STAMP_W - 4} height={STAMP_H - 4} rx={look === 'c' ? 10 : 1} stroke="currentColor" strokeWidth="1" strokeDasharray="2 3" />
      )}
    </svg>
  );
}
