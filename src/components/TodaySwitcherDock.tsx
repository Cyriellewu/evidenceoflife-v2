import { cn } from '@/lib/utils';
import { useLanguage } from '@/hooks/useLanguage';
import { PlanPaneSwitcher, type TodayPane } from '@/components/PlanPaneSwitcher';
import type { SwitcherState } from '@/lib/scrollDirection';

/**
 * Phone Today switcher under the composer. Expanded: the full sliding
 * Tasks | Timeline | Recap control. Collapsed (reading downward): it tucks
 * away and a small hand-drawn icon button stays at the left of the strip;
 * tapping it brings the full control back. While typing (`typing`, keyboard
 * open) the whole dock is hidden so only the input shows. Only transform and
 * opacity animate, and the composer above never moves or resizes.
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
      // --today-switcher-h in index.css keeps the composer clear of it.
      style={{ bottom: 'calc(max(0.5rem, env(safe-area-inset-bottom)) - 0.25rem)' }}
    >
      <div className="relative flex min-h-[44px] items-center justify-center">
        <div
          className={cn(motion, collapsed ? 'pointer-events-none translate-y-2 scale-95 opacity-0' : 'pointer-events-auto translate-y-0 scale-100 opacity-100')}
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
            'absolute left-4 flex h-[44px] w-[44px] items-center justify-center rounded-full border border-border/50 bg-muted/80 text-foreground shadow-soft backdrop-blur-md',
            collapsed ? 'pointer-events-auto translate-x-0 opacity-100' : 'pointer-events-none -translate-x-2 opacity-0',
          )}
        >
          <SwitcherDoodle />
        </button>
      </div>
    </div>
  );
}

/** Hand-inked stack of three wobbly lines: "the views are tucked in here". */
function SwitcherDoodle() {
  return (
    <svg aria-hidden data-testid="switcher-doodle" viewBox="0 0 24 24" fill="none" className="h-5 w-5 overflow-visible" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 7.2 C8 5.8 12 8.4 16.5 6.8 C18 6.3 19.2 6.6 20 7" />
      <path d="M4.5 12.4 C8.5 11 11.5 13.6 15 12.2 C16.5 11.7 17.5 12 18.5 12.4" />
      <path d="M4 17.4 C7 16.2 10 18.6 13.5 17.2" />
    </svg>
  );
}
