import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface SlidingSegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  testId?: string;
  onSelect: () => void;
}

/**
 * Segmented control whose selected pill slides between options (iOS / Claude
 * app feel): translateX + width with a spring-like ease. Option widths are
 * measured, so unequal labels work. Honors prefers-reduced-motion.
 */
export function SlidingSegmented<T extends string>({
  options,
  value,
  ariaLabel,
  className,
  buttonClassName,
  pad = 2,
}: {
  options: Array<SlidingSegmentedOption<T>>;
  value: T;
  ariaLabel: string;
  className?: string;
  buttonClassName?: string;
  /** Inner padding in px around the options; the thumb is inset by the same amount. */
  pad?: number;
}) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [thumb, setThumb] = useState<{ x: number; w: number } | null>(null);
  const [ready, setReady] = useState(false);
  const selectedIndex = options.findIndex(o => o.value === value);

  useLayoutEffect(() => {
    const measure = () => {
      const el = buttonRefs.current[selectedIndex];
      if (!el || el.offsetWidth === 0) return;
      setThumb(prev => (prev && prev.x === el.offsetLeft && prev.w === el.offsetWidth ? prev : { x: el.offsetLeft, w: el.offsetWidth }));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    buttonRefs.current.forEach(b => b && ro.observe(b));
    return () => ro.disconnect();
  }, [selectedIndex, options.length]);

  // Enable the transition only after the first measured paint so the thumb
  // never animates in from 0 on mount.
  useLayoutEffect(() => {
    if (!thumb || ready) return;
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, [thumb, ready]);

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn('relative inline-flex w-auto items-center rounded-full border border-border/50 bg-muted/40', className)}
      style={{ padding: pad }}
    >
      {thumb && selectedIndex >= 0 && (
        <span
          aria-hidden
          data-testid="sliding-thumb"
          className={cn(
            'pointer-events-none absolute left-0 rounded-full bg-background shadow-[0_1px_2px_hsl(var(--foreground)/0.08)]',
            ready && 'transition-[transform,width] duration-[250ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none',
          )}
          style={{ transform: `translateX(${thumb.x}px)`, width: thumb.w, top: pad, bottom: pad }}
        />
      )}
      {options.map((option, i) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={el => { buttonRefs.current[i] = el; }}
            type="button"
            role="tab"
            aria-selected={selected}
            data-testid={option.testId}
            onClick={() => { if (!selected) option.onSelect(); }}
            className={cn(
              'relative z-10 rounded-full font-semibold tracking-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              selected ? 'text-foreground' : 'text-foreground/50 hover:text-foreground/80',
              buttonClassName,
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
