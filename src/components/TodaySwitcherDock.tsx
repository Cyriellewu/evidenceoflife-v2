import { cn } from '@/lib/utils';
import { useLanguage } from '@/hooks/useLanguage';
import { PlanPaneSwitcher, type TodayPane } from '@/components/PlanPaneSwitcher';
import type { SwitcherState } from '@/lib/scrollDirection';

/**
 * Phone Today switcher under the composer. Expanded: the full sliding
 * Tasks | Timeline | Recap control. Collapsed (reading downward): it tucks
 * away and a compact chip with the current pane stays at the left of the
 * strip; tapping the chip brings the full control back. Only transform and
 * opacity animate, and the composer above never moves or resizes.
 */
export function TodaySwitcherDock({
  state,
  pane,
  todayMode,
  onTodayModeChange,
  onExpand,
}: {
  state: SwitcherState;
  pane: TodayPane;
  todayMode: 'plan' | 'recap';
  onTodayModeChange: (mode: 'plan' | 'recap') => void;
  onExpand: () => void;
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
      data-state={state}
      className="pointer-events-none fixed inset-x-0 z-[45] md:hidden"
      style={{ bottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}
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
            'absolute left-4 flex min-h-[44px] items-center rounded-full border border-border/50 bg-muted/80 px-4 text-footnote font-semibold tracking-tight text-foreground shadow-soft backdrop-blur-md',
            collapsed ? 'pointer-events-auto translate-x-0 opacity-100' : 'pointer-events-none -translate-x-2 opacity-0',
          )}
        >
          {labels[pane]}
        </button>
      </div>
    </div>
  );
}
