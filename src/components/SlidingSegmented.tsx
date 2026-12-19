import { useCallback, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { fractionAt, snapFraction, thumbAt } from '@/lib/segmentSnap';

export interface SlidingSegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  testId?: string;
  onSelect: () => void;
}

const EASE = 'transform 250ms cubic-bezier(0.32, 0.72, 0, 1), width 250ms cubic-bezier(0.32, 0.72, 0, 1)';
const DRAG_START_PX = 4;

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * THE segmented control. Default look is ink on the journal page: plain words,
 * the current one darker with a hand-drawn pen stroke under it that slides
 * between options. `variant="glass"` keeps the translucent glass pill for
 * controls that float over scrolling content (the phone Today dock). Every 2+ joined tab group in the
 * app should use this rather than hand-rolling buttons. It scrolls
 * horizontally when it overflows its container.
 *
 * Segmented control whose selected pill slides between options (iOS / Claude
 * app feel). Option widths are measured, so unequal labels work. The pill is
 * draggable: it follows the finger and snaps to the nearest segment on
 * release (with a velocity projection). `progress` (a fractional index) lets
 * a host drive the pill live, e.g. while swiping the content. Honors
 * prefers-reduced-motion (no easing, instant snap).
 */
export function SlidingSegmented<T extends string>({
  options,
  value,
  ariaLabel,
  className,
  thumbClassName,
  buttonClassName,
  pad = 2,
  progress = null,
  variant = 'ink',
}: {
  /** 'ink' (default): words + sliding pen stroke. 'glass': floating glass pill. */
  variant?: 'ink' | 'glass';
  options: Array<SlidingSegmentedOption<T>>;
  value: T;
  ariaLabel: string;
  className?: string;
  /** Overrides the selected-segment thumb's default tint (e.g. a brighter glass). */
  thumbClassName?: string;
  buttonClassName?: string;
  /** Inner padding in px around the options; the thumb is inset by the same amount. */
  pad?: number;
  /** Fractional index driven by the host (null = follow `value`). */
  progress?: number | null;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLSpanElement>(null);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const metrics = useRef<{ lefts: number[]; widths: number[] }>({ lefts: [], widths: [] });
  const [measured, setMeasured] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const selectedIndex = options.findIndex(o => o.value === value);
  const drag = useRef<{ id: number; startX: number; f0: number; grab: number; active: boolean; samples: Array<[number, number]>; raf: number; f: number } | null>(null);
  const suppressClick = useRef(false);
  const everPlaced = useRef(false);

  const place = useCallback((f: number, animate: boolean) => {
    const el = thumbRef.current;
    const { lefts, widths } = metrics.current;
    if (!el || lefts.length === 0) return;
    const { x, w } = thumbAt(f, lefts, widths);
    el.style.transition = animate && everPlaced.current && !reducedMotion() ? EASE : 'none';
    el.style.transform = `translateX(${x}px)`;
    el.style.width = `${w}px`;
    everPlaced.current = true;
  }, []);

  const measure = useCallback(() => {
    const btns = buttonRefs.current.slice(0, options.length);
    if (btns.some(b => !b || b.offsetWidth === 0)) return false;
    metrics.current = { lefts: btns.map(b => b!.offsetLeft), widths: btns.map(b => b!.offsetWidth) };
    const root = rootRef.current;
    if (root) setOverflowing(root.scrollWidth > root.clientWidth + 1);
    return true;
  }, [options.length]);

  // Re-place whenever the selection, host progress or layout changes.
  useLayoutEffect(() => {
    const apply = () => {
      if (!measure()) return;
      setMeasured(true);
      if (drag.current?.active) return;
      if (progress != null) place(progress, false);
      else if (selectedIndex >= 0) place(selectedIndex, true);
      // Bring the selected option into view horizontally inside the track only.
      // scrollIntoView also scrolls every ancestor, including the document, so a
      // switcher in a sticky/hiding bar used to push the whole page down.
      const sel = buttonRefs.current[selectedIndex];
      const root = rootRef.current;
      if (sel && root && root.scrollWidth > root.clientWidth + 1) {
        const left = sel.offsetLeft;
        const right = left + sel.offsetWidth;
        let target: number | null = null;
        if (left < root.scrollLeft) target = left;
        else if (right > root.scrollLeft + root.clientWidth) target = right - root.clientWidth;
        if (target != null) {
          if (typeof root.scrollTo === 'function') root.scrollTo({ left: target, behavior: reducedMotion() ? 'auto' : 'smooth' });
          else root.scrollLeft = target;
        }
      }
    };
    apply();
    // Web fonts (the handwriting labels) can land after the first measure; a stale
    // "overflowing" read leaves touch-pan-x on and the browser eats the thumb drag.
    let live = true;
    document.fonts?.ready?.then(() => { if (live) apply(); });
    if (typeof ResizeObserver === 'undefined') return () => { live = false; };
    const ro = new ResizeObserver(() => { everPlaced.current = false; apply(); });
    buttonRefs.current.forEach(b => b && ro.observe(b));
    // The track itself too: a dock that grows open re-measures once it has its
    // full width, so an "overflowing" read taken mid-animation (which hands the
    // horizontal pan to the browser and kills the thumb drag) does not stick.
    if (rootRef.current) ro.observe(rootRef.current);
    return () => { live = false; ro.disconnect(); };
  }, [selectedIndex, options.length, progress, measure, place]);

  const fingerX = (e: ReactPointerEvent) => e.clientX - (rootRef.current?.getBoundingClientRect().left ?? 0);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (selectedIndex < 0 || !measure()) return;
    const x = fingerX(e);
    const { lefts, widths } = metrics.current;
    drag.current = { id: e.pointerId, startX: e.clientX, f0: selectedIndex, grab: fractionAt(x, lefts, widths), active: false, samples: [[performance.now(), e.clientX]], raf: 0, f: selectedIndex };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (!d.active) {
      if (Math.abs(e.clientX - d.startX) < DRAG_START_PX) return;
      d.active = true;
      try { rootRef.current?.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    }
    const { lefts, widths } = metrics.current;
    const cur = fractionAt(fingerX(e), lefts, widths);
    d.f = Math.min(options.length - 1, Math.max(0, d.f0 + (cur - d.grab)));
    d.samples.push([performance.now(), e.clientX]);
    if (d.samples.length > 6) d.samples.shift();
    if (!d.raf) {
      d.raf = requestAnimationFrame(() => {
        d.raf = 0;
        place(d.f, false);
      });
    }
  };

  const finish = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (d.raf) cancelAnimationFrame(d.raf);
    if (!d.active) return; // a tap: the button's click handles it
    suppressClick.current = true;
    window.setTimeout(() => { suppressClick.current = false; }, 0);
    try { rootRef.current?.releasePointerCapture(e.pointerId); } catch { /* already released */ }
    const [t0, x0] = d.samples[0];
    const [t1, x1] = d.samples[d.samples.length - 1];
    const { widths } = metrics.current;
    const perSeg = (widths.reduce((a, b) => a + b, 0) / Math.max(1, widths.length)) || 1;
    const velocityPerMs = t1 > t0 ? (x1 - x0) / (t1 - t0) / perSeg : 0;
    const target = cancelled ? selectedIndex : snapFraction(d.f, velocityPerMs, options.length);
    place(target, true);
    if (target !== selectedIndex) options[target]?.onSelect();
  };

  return (
    <div
      ref={rootRef}
      role="tablist"
      aria-label={ariaLabel}
      data-testid="sliding-segmented"
      data-no-pane-swipe
      data-overflowing={overflowing || undefined}
      data-variant={variant}
      className={cn(
        'relative [scrollbar-width:none] [&::-webkit-scrollbar]:hidden inline-flex w-auto max-w-full select-none items-center overflow-x-auto',
        variant === 'glass' ? 'glass-thin rounded-full' : 'gap-0.5',
        // Dragging the thumb needs vertical-only touch; once it overflows the browser owns horizontal pans.
        overflowing ? 'touch-pan-x' : 'touch-pan-y',
        className,
      )}
      style={{ padding: pad }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => finish(e, false)}
      onPointerCancel={(e) => finish(e, true)}
    >
      <span
        ref={thumbRef}
        aria-hidden
        data-testid="sliding-thumb"
        className={cn(
          'pointer-events-none absolute left-0',
          variant === 'glass'
            ? cn('rounded-full', thumbClassName ?? 'bg-foreground/10 shadow-[0_1px_2px_hsl(var(--foreground)/0.08)] ring-1 ring-inset ring-foreground/10')
            : 'flex items-end justify-center',
        )}
        style={{ top: pad, bottom: pad, width: 0, opacity: measured ? 1 : 0 }}
      >
        {variant === 'ink' && (
          // A short uneven pen stroke under the current word, not a filled pill.
          <svg data-testid="sliding-ink" viewBox="0 0 40 4" preserveAspectRatio="none" className="mb-0.5 h-[3px] w-[55%]" fill="none" stroke="hsl(var(--primary))" strokeWidth={1.8} strokeLinecap="round">
            <path d="M1.5 2.7 C10 1.3 26 1.5 38.5 2.3" vectorEffect="non-scaling-stroke" />
          </svg>
        )}
      </span>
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
            onClick={() => { if (suppressClick.current) return; if (!selected) option.onSelect(); }}
            className={cn(
              // Chrome is WenKai at its regular weight, like the picker page's tabs.
              'relative z-10 shrink-0 whitespace-nowrap rounded-full font-handwriting font-normal transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              selected ? 'text-foreground' : variant === 'glass' ? 'text-foreground/50 hover:text-foreground/80' : 'text-muted-foreground hover:text-foreground',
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
