import { useId, type CSSProperties } from 'react';
import { CityLandmark, landmarkFor } from '@/components/CityLandmark';
import { STAMP_PAPER, stampInkFor, stampTiltFor } from '@/lib/travelStamps';

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h;
};

/** Tooth positions along one edge, so the perforation always ends on a hole-free corner. */
function teeth(len: number, step: number): number[] {
  const n = Math.round(len / step);
  return Array.from({ length: n - 1 }, (_, i) => ((i + 1) * len) / n);
}

/** A hand-ruled wavy cancel bar from x0 to x1 at height y. */
function wave(x0: number, y: number, x1: number): string {
  let d = `M ${x0} ${y}`;
  for (let x = x0, up = true; x < x1; x += 6, up = !up) d += ` Q ${x + 3} ${y + (up ? -2.4 : 2.4)} ${Math.min(x + 6, x1)} ${y}`;
  return d;
}

function splitName(name: string): string[] {
  const chars = Array.from(name);
  if (chars.length <= 11 || !/\s/.test(name)) return [name];
  const mid = name.length / 2;
  let best = -1;
  for (let i = 0; i < name.length; i++) if (/\s/.test(name[i]) && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
  return [name.slice(0, best).trim(), name.slice(best + 1).trim()];
}

interface TravelStampProps {
  kind: 'city' | 'country';
  name: string;
  /** Month and year for the cancel ring, already in the UI language. Omit when there is no date. */
  month?: string;
  year?: string;
  className?: string;
  style?: CSSProperties;
}

/**
 * One travel stamp: a perforated ivory stamp printed in one muted ink, with a round
 * cancel carrying the first-visit month. Cities show their landmark doodle (or the
 * initial); countries are larger and carry the name. Ink, tilt and wear come from
 * the name alone, so a stamp looks the same every time. Decorative: the button
 * around it carries the words.
 */
export function TravelStamp({ kind, name, month, year, className, style }: TravelStampProps) {
  const uid = useId().replace(/:/g, '');
  const ink = stampInkFor(name);
  const tilt = stampTiltFor(name);
  const seed = hash(name.toLowerCase()) % 97;
  const country = kind === 'country';
  const W = country ? 140 : 92;
  const H = country ? 100 : 112;
  const landmark = country ? null : landmarkFor(name);
  const initial = Array.from(name.trim())[0]?.toUpperCase() ?? '·';
  const lines = splitName(name);
  const nameSize = country
    ? Math.max(10, 21 - Math.max(0, Math.max(...lines.map((l) => Array.from(l).length)) - 6) * 1.1)
    : Math.min(12.5, Math.max(7, (month ? 48 : 72) / (Array.from(name).length * (/\P{ASCII}/u.test(name) ? 1 : 0.56))));
  const cancel = country ? { cx: 108, cy: 74, r: 21 } : { cx: 72, cy: 97, r: 19 };
  // The landmark window, as fractions of the stamp, so the doodle can sit over the SVG.
  const win = { x: 10, y: 10, w: W - 20, h: 54 };

  return (
    <div
      data-testid={country ? 'travel-stamp-country' : 'travel-stamp-city'}
      data-ink={ink}
      className={`relative motion-reduce:!rotate-0 ${className ?? ''}`}
      style={{ aspectRatio: `${W} / ${H}`, transform: `rotate(${tilt}deg)`, filter: 'drop-shadow(0 1px 1.5px hsl(0 0% 0% / 0.28))', ...style }}
    >
      <svg aria-hidden viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full overflow-visible" fill="none">
        <defs>
          <mask id={`${uid}-perf`}>
            <rect width={W} height={H} fill="#fff" />
            {teeth(W, 7).flatMap((x) => [<circle key={`t${x}`} cx={x} cy={0} r={2} fill="#000" />, <circle key={`b${x}`} cx={x} cy={H} r={2} fill="#000" />])}
            {teeth(H, 7).flatMap((y) => [<circle key={`l${y}`} cx={0} cy={y} r={2} fill="#000" />, <circle key={`r${y}`} cx={W} cy={y} r={2} fill="#000" />])}
          </mask>
          <filter id={`${uid}-wear`} x="-5%" y="-5%" width="110%" height="110%">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={seed} result="n" />
            <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -7 5.0" result="keep" />
            <feComposite in="SourceGraphic" in2="keep" operator="in" />
          </filter>
        </defs>
        <rect width={W} height={H} fill={STAMP_PAPER} mask={`url(#${uid}-perf)`} />
        <g filter={`url(#${uid}-wear)`} stroke={ink} strokeLinecap="round">
          <rect x="6" y="6" width={W - 12} height={H - 12} strokeWidth="1" strokeOpacity="0.8" />
          {country && <rect x="9" y="9" width={W - 18} height={H - 18} strokeWidth="0.6" strokeOpacity="0.6" />}
          {!country && <rect x={win.x - 1} y={win.y - 1} width={win.w + 2} height={win.h + 2} strokeWidth="0.7" strokeOpacity="0.7" />}
          {month && (
            <>
              {country && [0, 1, 2, 3].map((i) => (
                <path key={i} d={wave(14, cancel.cy - 6 + i * 4.5, cancel.cx - cancel.r + 1)} strokeWidth="1" strokeOpacity="0.5" />
              ))}
              <circle cx={cancel.cx} cy={cancel.cy} r={cancel.r} fill={STAMP_PAPER} fillOpacity="0.88" strokeWidth="1.6" strokeOpacity="0.9" />
              <circle cx={cancel.cx} cy={cancel.cy} r={cancel.r - 3.2} strokeWidth="0.6" strokeOpacity="0.75" />
            </>
          )}
        </g>
        <g filter={`url(#${uid}-wear)`} fill={ink} textAnchor="middle" className="font-serif">
          {country ? (
            lines.map((l, i) => (
              <text key={i} x={W / 2} y={(month ? 41 : 52) + (i - (lines.length - 1) / 2) * (nameSize + 2)} fontSize={nameSize} fontWeight="600">{l}</text>
            ))
          ) : (
            <text x={month ? 10 : W / 2} y="78" fontSize={nameSize} fontWeight="600" textAnchor={month ? 'start' : 'middle'}>{name}</text>
          )}
          {month && (
            <>
              <text x={cancel.cx} y={cancel.cy - 1} fontSize={country ? 11 : 9.2} fontWeight="600">{month}</text>
              <text x={cancel.cx} y={cancel.cy + (country ? 11 : 9.5)} fontSize={country ? 9.5 : 8}>{year}</text>
            </>
          )}
          {!landmark && !country && <text x={win.x + win.w / 2} y={win.y + win.h / 2 + 14} fontSize="38" fontWeight="600" fillOpacity="0.8">{initial}</text>}
        </g>
      </svg>
      {landmark && (
        <div
          className="absolute overflow-hidden"
          style={{ left: `${(win.x / W) * 100}%`, top: `${(win.y / H) * 100}%`, width: `${(win.w / W) * 100}%`, height: `${(win.h / H) * 100}%` }}
        >
          <CityLandmark landmark={landmark} className="h-full w-full" />
        </div>
      )}
    </div>
  );
}
