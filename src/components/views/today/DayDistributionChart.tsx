import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { axisHours, describeBucket, type DayDistribution } from './dayDistribution';

interface Props {
  distribution: DayDistribution;
  className?: string;
}

/** Compact time-of-day histogram: column height = minutes recorded, stacked by category colour. */
export function DayDistributionChart({ distribution, className }: Props) {
  const { buckets, bucketMin, rangeStartMin, rangeEndMin } = distribution;
  const [active, setActive] = useState<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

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
  const activeBucket = active !== null ? buckets[active] : null;
  const activeCenter = active !== null
    ? ((buckets[active].startMin + buckets[active].endMin) / 2 - rangeStartMin) / span * 100
    : 0;

  return (
    <div ref={rootRef} className={cn('relative mt-2', className)} data-testid="day-distribution" onMouseLeave={() => setActive(null)}>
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
      <div role="group" aria-label="Minutes recorded by time of day" className="flex h-12 items-end gap-[2px] border-b border-border/60 sm:h-14">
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
                'flex h-full min-w-0 flex-1 flex-col-reverse justify-start rounded-t-[3px] outline-none focus-visible:ring-1 focus-visible:ring-primary',
                filled && 'cursor-pointer',
                active === i && 'bg-muted/40',
              )}
            >
              <div
                className="flex w-full flex-col-reverse overflow-hidden rounded-t-[3px]"
                style={{ height: `${Math.max((b.totalMin / bucketMin) * 100, filled ? 4 : 0)}%` }}
              >
                {b.segments.map(s => (
                  <div key={s.tag} style={{ height: `${(s.min / b.totalMin) * 100}%`, backgroundColor: s.color }} />
                ))}
              </div>
            </div>
          );
        })}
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
