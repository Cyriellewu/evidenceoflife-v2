import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { dockMeasureBlocked, subscribeDockMeasure } from '@/lib/dockMeasure';
import { useLanguage } from '@/hooks/useLanguage';
import { PlanPaneSwitcher, type TodayPane } from '@/components/PlanPaneSwitcher';
import type { SwitcherState } from '@/lib/scrollDirection';

/**
 * Phone Today switcher under the composer. Expanded: the full sliding
 * Tasks | Timeline | Recap control sits below the input. Collapsed (the
 * default): ONE small pill naming the current pane (Tasks, Timeline or Recap,
 * the same words as the desktop switch), on the SAME row as the input,
 * immediately to its left. The input narrows by `--today-pill-w`, which this
 * dock sets to the pill's measured width, so the pill is never below the input. Only tapping the pill
 * expands; picking a pane, scrolling down or tapping outside collapses.
 * While typing (`typing`, keyboard open) the whole dock is hidden so only the
 * input shows. Transitions honour prefers-reduced-motion.
 */
export function TodaySwitcherDock({
  state,
  pane,
  todayMode,
  onTodayModeChange,
  onExpand,
  onCollapse,
  typing = false,
}: {
  state: SwitcherState;
  pane: TodayPane;
  todayMode: 'plan' | 'recap';
  onTodayModeChange: (mode: 'plan' | 'recap') => void;
  onExpand: () => void;
  /** A pane was picked from the expanded control. */
  onCollapse?: () => void;
  /** A text field has focus: hide the dock entirely. */
  typing?: boolean;
}) {
  const { lang } = useLanguage();
  const collapsed = state === 'collapsed';
  // Line the pill up with the composer's own left edge (its fixed wrapper, which
  // does not move when it narrows), so pill + input read as one row.
  const [pillLeft, setPillLeft] = useState<number | null>(null);
  useEffect(() => {
    const measure = () => {
      if (dockMeasureBlocked()) return;
      // Both panes' composers can be mounted mid-switch: use the one on screen.
      const wraps = Array.from(document.querySelectorAll<HTMLElement>('.today-dock-shift'));
      const onScreen = wraps.find((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.left >= 0 && r.left < window.innerWidth;
      }) ?? wraps[0];
      if (onScreen) setPillLeft(Math.round(onScreen.getBoundingClientRect().left));
    };
    measure();
    const raf = requestAnimationFrame(measure);
    // A pane switch slides the new pane in; measure again once it has landed,
    // or the pill keeps a mid-slide position and overlaps the input.
    const settle = [320, 700].map((ms) => window.setTimeout(measure, ms));
    const unsubscribe = subscribeDockMeasure(measure);
    return () => { cancelAnimationFrame(raf); settle.forEach(clearTimeout); unsubscribe(); };
  }, [pane, state]);
  // The pill's width follows its word; the composer narrows by exactly that much.
  const chipRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const root = document.documentElement;
    const chip = chipRef.current;
    if (!collapsed || typing || !chip) return;
    const sync = () => {
      const width = chip.offsetWidth;
      if (width > 0) root.style.setProperty('--today-pill-w', `${width + 10}px`);
    };
    sync();
    // The handwriting font arrives after first paint and widens the word: follow it.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(sync);
    observer?.observe(chip);
    return () => { observer?.disconnect(); root.style.removeProperty('--today-pill-w'); };
  }, [collapsed, typing, pane, lang]);
  const labels: Record<TodayPane, string> = {
    list: lang === 'zh' ? '任务' : 'Tasks',
    timeline: lang === 'zh' ? '时间轴' : 'Timeline',
    recap: lang === 'zh' ? '回顾' : 'Recap',
  };
  const motion = 'transition-[transform,opacity] duration-[250ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none';

  return (
    <div
      data-testid="today-switcher-dock"
      data-state={typing ? 'hidden' : state}
      aria-hidden={typing}
      {...(typing ? { inert: '' as unknown as boolean } : {})}
      className={cn('pointer-events-none fixed inset-x-0 z-[45] md:hidden', motion, typing && 'translate-y-3 opacity-0')}
      // Hugs the bottom edge (--today-dock-bottom: safe inset - 0.75rem, min 0.25rem);
      // --today-switcher-h in index.css keeps the composer clear of it (expanded).
      style={{ bottom: 'var(--today-dock-bottom)' }}
    >
      <div className="relative flex min-h-[44px] items-center justify-center">
        <div
          className={cn(motion, 'origin-bottom-left', collapsed ? 'pointer-events-none -translate-x-3 translate-y-2 scale-90 opacity-0' : 'pointer-events-auto translate-y-0 scale-100 opacity-100')}
          aria-hidden={collapsed}
          onClick={onCollapse}
          // inert keeps the hidden segments out of the tab order and AT tree.
          {...(collapsed ? { inert: '' as unknown as boolean } : {})}
        >
          <PlanPaneSwitcher
            variant="glass"
            className="glass-capsule"
            thumbClassName="glass-capsule-strong"
            buttonClassName="min-h-[44px] px-4 text-footnote"
            todayMode={todayMode}
            onTodayModeChange={onTodayModeChange}
          />
        </div>
        <button
          type="button"
          ref={chipRef}
          data-testid="today-switcher-chip"
          onClick={onExpand}
          tabIndex={collapsed ? 0 : -1}
          aria-hidden={!collapsed}
          aria-label={lang === 'zh' ? `${labels[pane]}，展开切换` : `${labels[pane]}, show view switcher`}
          className={cn(
            motion,
            'glass-capsule absolute flex h-[46px] min-w-[46px] items-center justify-center rounded-full px-3.5 font-handwriting text-subhead text-foreground',
            collapsed ? 'pointer-events-auto translate-x-0 scale-100 opacity-100' : 'pointer-events-none translate-x-3 scale-90 opacity-0',
          )}
          // Same baseline as the composer (max(0.75rem, safe inset) + --today-switcher-h, which the
          // phone's bottom row raises), measured from the dock's own bottom.
          style={{ left: pillLeft ?? 8, bottom: 'calc(max(0.75rem, env(safe-area-inset-bottom)) + var(--today-switcher-h, 0px) - var(--today-dock-bottom))' }}
        >
          <span data-testid="switcher-word" aria-hidden className="whitespace-nowrap leading-none">{labels[pane]}</span>
        </button>
      </div>
    </div>
  );
}
