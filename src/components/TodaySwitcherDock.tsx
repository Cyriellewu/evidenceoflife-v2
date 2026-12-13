import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { dockMeasureBlocked, subscribeDockMeasure } from '@/lib/dockMeasure';
import { useLanguage } from '@/hooks/useLanguage';
import { PlanPaneSwitcher, type TodayPane } from '@/components/PlanPaneSwitcher';
import { DoodleClock, DoodleNote } from '@/components/DoodleIcons';
import type { SwitcherState } from '@/lib/scrollDirection';

/**
 * Phone Today switcher under the composer. Expanded: the full sliding
 * Tasks | Timeline | Recap control sits below the input. Collapsed (reading
 * downward): the three tabs fold into ONE small pill showing the current
 * mode's icon, on the SAME row as the input, immediately to its left. The
 * input slides down to the bottom edge and narrows by `--today-pill-w`
 * (html[data-today-switcher="collapsed"], index.css), so the pill is never
 * below the input. Scrolling back up, or tapping the pill, expands again.
 * While typing (`typing`, keyboard open) the whole dock is hidden so only the
 * input shows. Transitions honour prefers-reduced-motion.
 */
export function TodaySwitcherDock({
  state,
  pane,
  todayMode,
  onTodayModeChange,
  onExpand,
  typing = false,
}: {
  state: SwitcherState;
  pane: TodayPane;
  todayMode: 'plan' | 'recap';
  onTodayModeChange: (mode: 'plan' | 'recap') => void;
  onExpand: () => void;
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
      const wrap = document.querySelector('.today-dock-shift');
      if (wrap) setPillLeft(Math.round(wrap.getBoundingClientRect().left));
    };
    measure();
    const raf = requestAnimationFrame(measure);
    const unsubscribe = subscribeDockMeasure(measure);
    return () => { cancelAnimationFrame(raf); unsubscribe(); };
  }, [pane, state]);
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
      // Sits a little lower than the composer's base inset (closer to the thumb);
      // --today-switcher-h in index.css keeps the composer clear of it (expanded).
      style={{ bottom: 'calc(max(0.5rem, env(safe-area-inset-bottom)) - 0.25rem)' }}
    >
      <div className="relative flex min-h-[44px] items-center justify-center">
        <div
          className={cn(motion, 'origin-bottom-left', collapsed ? 'pointer-events-none -translate-x-3 translate-y-2 scale-90 opacity-0' : 'pointer-events-auto translate-y-0 scale-100 opacity-100')}
          aria-hidden={collapsed}
          // inert keeps the hidden segments out of the tab order and AT tree.
          {...(collapsed ? { inert: '' as unknown as boolean } : {})}
        >
          <PlanPaneSwitcher
            className="bg-muted/80 shadow-soft backdrop-blur-md"
            buttonClassName="min-h-[44px] px-4 text-footnote"
            todayMode={todayMode}
            onTodayModeChange={onTodayModeChange}
          />
        </div>
        <button
          type="button"
          data-testid="today-switcher-chip"
          onClick={onExpand}
          tabIndex={collapsed ? 0 : -1}
          aria-hidden={!collapsed}
          aria-label={lang === 'zh' ? `${labels[pane]}，展开切换` : `${labels[pane]}, show view switcher`}
          className={cn(
            motion,
            'glass-thin absolute flex h-[44px] w-[44px] items-center justify-center rounded-full text-foreground',
            collapsed ? 'pointer-events-auto translate-x-0 scale-100 opacity-100' : 'pointer-events-none translate-x-3 scale-90 opacity-0',
          )}
          // Same baseline as the composer (max(0.75rem, safe inset)), measured from the dock's own bottom.
          style={{ left: pillLeft ?? 8, bottom: 'calc(max(0.75rem, env(safe-area-inset-bottom)) - (max(0.5rem, env(safe-area-inset-bottom)) - 0.25rem))' }}
        >
          <SwitcherDoodle pane={pane} />
        </button>
      </div>
    </div>
  );
}

/** The current mode's hand-inked icon: tasks list, clock for the timeline, note for the recap. */
function SwitcherDoodle({ pane }: { pane: TodayPane }) {
  return (
    <span data-testid="switcher-doodle" data-pane={pane} className="flex h-5 w-5 items-center justify-center">
      {pane === 'timeline' ? (
        <DoodleClock size={20} strokeWidth={1.8} />
      ) : pane === 'recap' ? (
        <DoodleNote size={20} strokeWidth={1.8} />
      ) : (
        <svg aria-hidden viewBox="0 0 24 24" fill="none" className="h-5 w-5 overflow-visible" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <path d="M3.8 6.6 C4.6 7.6 5.2 8.2 5.9 8.8 C7 7.4 7.9 6 8.9 4.9" />
          <path d="M12.2 7 C14.6 6.6 17.4 7.1 20.2 6.8" />
          <path d="M3.9 13.1 C4.7 14.1 5.3 14.7 6 15.3 C7.1 13.9 8 12.5 9 11.4" />
          <path d="M12.3 13.6 C14.5 13.3 17 13.7 19.6 13.4" />
          <path d="M4.2 19.4 C6.8 19 9 19.6 10.4 19.2 M12.4 20 C14.6 19.7 16.6 20.1 18.4 19.8" />
        </svg>
      )}
    </span>
  );
}
