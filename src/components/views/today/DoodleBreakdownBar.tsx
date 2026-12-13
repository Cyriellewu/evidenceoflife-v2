import { useId } from 'react';
import { sketchBlock } from './DayDistributionChart';

const W = 300;
const H = 10;

export interface BreakdownBarItem {
  key: string;
  pct: number;
  color: string;
  title: string;
}

/** Recap time-breakdown bar: hand-inked, lightly hatched segments (static). Hover titles live on an overlay. */
export function DoodleBreakdownBar({ items }: { items: BreakdownBarItem[] }) {
  const uid = useId().replace(/:/g, '');
  const total = items.reduce((n, i) => n + i.pct, 0) || 1;
  let x = 0;
  return (
    <div className="relative mt-2 h-2.5">
      <svg
        aria-hidden
        data-testid="doodle-breakdown"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        fill="none"
        className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
      >
        <defs>
          <filter id={`${uid}-ink`} x="-5%" y="-30%" width="110%" height="160%">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="1.4" />
          </filter>
          <pattern id={`${uid}-hatch`} width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
            <line x1="0" y1="0" x2="0" y2="3" stroke="hsl(var(--background))" strokeWidth="0.7" strokeOpacity="0.4" />
          </pattern>
        </defs>
        <g filter={`url(#${uid}-ink)`}>
          {items.map((item, k) => {
            const w = (item.pct / total) * W;
            const d = sketchBlock(0, k, x + 0.5, x + w - 0.5, 1, H - 1);
            x += w;
            return (
              <g key={item.key} data-testid="breakdown-seg">
                <path d={d} fill={item.color} fillOpacity={0.85} stroke={item.color} strokeWidth={1.2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                <path d={d} fill={`url(#${uid}-hatch)`} />
              </g>
            );
          })}
        </g>
      </svg>
      <div className="absolute inset-0 flex">
        {items.map((item) => (
          <div key={item.key} data-testid="breakdown-hit" style={{ width: `${item.pct}%` }} title={item.title} />
        ))}
      </div>
    </div>
  );
}
