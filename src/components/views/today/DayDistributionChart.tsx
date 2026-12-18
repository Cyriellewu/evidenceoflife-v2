import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { recordedMinutes } from '@/lib/dayTime';
import { axisHours, describeBucket, formatClock, formatMinutes, type DayDistribution } from './dayDistribution';

const COL_W = 10;
const H = 56;

/** Deterministic wobble in [-1, 1] so the sketch is stable between renders (no flicker, testable). */
export function wobble(i: number, k: number): number {
  const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

/** One marker-filled block: a slightly off-square quad, hand-inked edges. */
export function sketchBlock(col: number, seg: number, x0: number, x1: number, yTop: number, yBot: number): string {
  const j = (k: number, amp: number) => wobble(col * 31 + seg, k) * amp;
  const a = [x0 + j(1, 0.6), yBot + j(2, 0.4)];
  const b = [x0 + j(3, 0.7), yTop + j(4, 0.7)];
  const c = [x1 + j(5, 0.7), yTop + j(6, 0.7)];
  const d = [x1 + j(7, 0.6), yBot + j(8, 0.4)];
  return `M${a[0].toFixed(2)} ${a[1].toFixed(2)} L${b[0].toFixed(2)} ${b[1].toFixed(2)} L${c[0].toFixed(2)} ${c[1].toFixed(2)} L${d[0].toFixed(2)} ${d[1].toFixed(2)} Z`;
}

/** A wobbly hand-ruled baseline across the whole width. */
function baselinePath(width: number): string {
  let d = `M0 ${H - 0.5}`;
  const steps = Math.max(4, Math.round(width / 40));
  for (let i = 1; i <= steps; i++) {
    const x = (width / steps) * i;
    d += ` Q${(x - width / steps / 2).toFixed(1)} ${(H - 0.5 + wobble(i, 9) * 1.1).toFixed(2)} ${x.toFixed(1)} ${(H - 0.5 + wobble(i, 5) * 0.5).toFixed(2)}`;
  }
  return d;
}

interface Props {
  distribution: DayDistribution;
  className?: string;
}

/**
 * Compact time-of-day histogram: column height = minutes recorded, stacked by category colour.
 * Drawn hand-inked like DoodleCircle (wobbly marker blocks, hatching, ruled baseline); the HTML
 * columns on top carry the labels, focus and tooltip.
 */
export function DayDistributionChart({ distribution, className }: Props) {
  const { buckets, bucketMin, rangeStartMin, rangeEndMin } = distribution;
  const [active, setActive] = useState<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const uid = useId().replace(/:/g, '');

  // Tap elsewhere dismisses the tooltip on touch devices.
  useEffect(() => {
    if (active === null) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setActive(null);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [active]);

  if (!buckets.some(b => b.totalMin > 0)) return null;

  const span = rangeEndMin - rangeStartMin;
  const hours = axisHours(distribution);
  const width = buckets.length * COL_W;
  const totalMin = recordedMinutes(buckets);
  const peak = buckets.reduce((best, b) => (b.totalMin > best.totalMin ? b : best), buckets[0]);
  const summary = `${formatMinutes(totalMin)} recorded between ${formatClock(rangeStartMin)} and ${formatClock(rangeEndMin)}; busiest ${formatClock(peak.startMin)}–${formatClock(peak.endMin)}.`;
  const activeBucket = active !== null ? buckets[active] : null;
  const activeCenter = active !== null
    ? ((buckets[active].startMin + buckets[active].endMin) / 2 - rangeStartMin) / span * 100
    : 0;

  return (
    <div ref={rootRef} className={cn('relative mt-2', className)} data-testid="day-distribution" data-style="doodle" onMouseLeave={() => setActive(null)}>
      {activeBucket && (
        <div
          role="status"
          data-testid="day-distribution-tooltip"
          className={cn(
            'pointer-events-none absolute bottom-full z-20 mb-1 whitespace-nowrap rounded-md border border-border bg-popover px-2 py-1 text-caption2 tabular-nums text-popover-foreground shadow-md',
            activeCenter < 22 ? 'left-0' : activeCenter > 78 ? 'right-0' : '-translate-x-1/2',
          )}
          style={activeCenter < 22 || activeCenter > 78 ? undefined : { left: `${activeCenter}%` }}
        >
          {describeBucket(activeBucket)}
        </div>
      )}
      <p className="sr-only">{summary}</p>
      <div role="group" aria-label="Minutes recorded by time of day" className="relative h-12 sm:h-14">
        <svg
          aria-hidden
          data-testid="doodle-distribution"
          viewBox={`0 0 ${width} ${H}`}
          preserveAspectRatio="none"
          fill="none"
          className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
        >
          <defs>
            <filter id={`${uid}-ink`} x="-5%" y="-5%" width="110%" height="110%">
              <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" result="n" />
              <feDisplacementMap in="SourceGraphic" in2="n" scale="1.4" />
            </filter>
            <pattern id={`${uid}-hatch`} width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
              <line x1="0" y1="0" x2="0" y2="3" stroke="hsl(var(--background))" strokeWidth="0.7" strokeOpacity="0.4" />
            </pattern>
          </defs>
          <g filter={`url(#${uid}-ink)`}>
            {buckets.map((b, i) => {
              if (b.totalMin <= 0) return null;
              const colH = Math.max((b.totalMin / bucketMin) * H, 3);
              let y = H;
              return b.segments.map((s, k) => {
                const h = (s.min / b.totalMin) * colH;
                const d = sketchBlock(i, k, i * COL_W + 1, i * COL_W + COL_W - 1, y - h, y);
                y -= h;
                return (
                  <g key={`${b.startMin}-${s.tag}`} data-testid="day-distribution-seg" data-tag={s.tag} data-min={s.min} data-col={i}>
                    <path d={d} fill={s.color} fillOpacity={0.85} stroke={s.color} strokeWidth={1.2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                    <path d={d} fill={`url(#${uid}-hatch)`} />
                  </g>
                );
              });
            })}
          </g>
          <path
            data-testid="doodle-distribution-baseline"
            d={baselinePath(width)}
            stroke="hsl(var(--muted-foreground) / 0.55)"
            strokeWidth={1.6}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            className="doodle-wipe"
          />
        </svg>
        <div className="relative flex h-full items-end">
          {buckets.map((b, i) => {
            const label = describeBucket(b);
            const filled = b.totalMin > 0;
            return (
              <div
                key={b.startMin}
                data-testid="day-distribution-col"
                aria-label={label}
                tabIndex={filled ? 0 : undefined}
                onMouseEnter={() => filled && setActive(i)}
                onFocus={() => filled && setActive(i)}
                onBlur={() => setActive(null)}
                onClick={() => filled && setActive(i)}
                className={cn(
                  'h-full min-w-0 flex-1 rounded-t-[3px] outline-none focus-visible:ring-1 focus-visible:ring-primary',
                  filled && 'cursor-pointer',
                  active === i && 'bg-muted/40',
                )}
              />
            );
          })}
        </div>
      </div>
      <div className="relative mt-0.5 h-4" aria-hidden>
        {hours.map((h, i) => {
          const pct = ((h * 60 - rangeStartMin) / span) * 100;
          const edge = i === 0 && pct < 4 ? '' : i === hours.length - 1 && pct > 96 ? '-translate-x-full' : '-translate-x-1/2';
          return (
            <span key={h} className={cn('absolute top-0 text-caption2 tabular-nums text-muted-foreground/70', edge)} style={{ left: `${pct}%` }}>
              {h}
            </span>
          );
        })}
      </div>
    </div>
  );
}
