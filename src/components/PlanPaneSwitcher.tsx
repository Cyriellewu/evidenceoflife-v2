import { useEffect, useState, useSyncExternalStore } from 'react';
import { useLanguage } from '@/hooks/useLanguage';
import { markPaneDirection } from '@/lib/todayPaneSwipe';
import { getPaneProgress, subscribePaneProgress } from '@/lib/todayPaneProgress';
import { SlidingSegmented } from '@/components/SlidingSegmented';

export const PLAN_MOBILE_PANE_EVENT = 'plan-mobile-pane-change';

export type PlanMobilePane = 'list' | 'timeline';

// The phone Plan pane is remembered in memory only: switching Tasks/Timeline
// within a visit sticks, but a fresh app open (or coming back to Plan from
// another page, see Index) always starts on Tasks. It used to persist in
// localStorage, so a phone that last left the Timeline reopened on Timeline.
let currentPlanMobilePane: PlanMobilePane = 'list';

export function readPlanMobilePane(): PlanMobilePane {
  return currentPlanMobilePane;
}

export function writePlanMobilePane(pane: PlanMobilePane) {
  currentPlanMobilePane = pane;
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(PLAN_MOBILE_PANE_EVENT, { detail: pane }));
}

/**
 * Compact Tasks | Timeline switch for phone chrome.
 * Sized to content — never stretches across the header (that fought the date layout).
 */
export function PlanPaneSwitcher({
  className,
  thumbClassName,
  variant,
  buttonClassName = 'px-3.5 py-1.5 text-footnote',
  todayMode = 'plan',
  onTodayModeChange,
}: {
  className?: string;
  thumbClassName?: string;
  variant?: 'ink' | 'glass';
  buttonClassName?: string;
  todayMode?: 'plan' | 'recap';
  onTodayModeChange?: (mode: 'plan' | 'recap') => void;
}) {
  const { lang } = useLanguage();
  const [pane, setPane] = useState<PlanMobilePane>(() => readPlanMobilePane());

  useEffect(() => {
    const onChange = (event: Event) => {
      const next = (event as CustomEvent<PlanMobilePane>).detail;
      if (next === 'list' || next === 'timeline') setPane(next);
    };
    window.addEventListener(PLAN_MOBILE_PANE_EVENT, onChange);
    return () => window.removeEventListener(PLAN_MOBILE_PANE_EVENT, onChange);
  }, []);

  const progress = useSyncExternalStore(subscribePaneProgress, getPaneProgress, () => null);
  const value: TodayPane = todayMode === 'recap' ? 'recap' : pane;
  const goTo = (target: TodayPane) => {
    markPaneDirection(value, target);
    if (target === 'recap') {
      onTodayModeChange?.('recap');
      return;
    }
    writePlanMobilePane(target);
    if (todayMode === 'recap') onTodayModeChange?.('plan');
  };

  return (
    <SlidingSegmented<TodayPane>
      ariaLabel={lang === 'zh' ? '今日视图' : 'Today view'}
      value={value}
      progress={progress}
      className={className}
      thumbClassName={thumbClassName}
      variant={variant}
      buttonClassName={buttonClassName}
      options={[
        { value: 'list', label: lang === 'zh' ? '任务' : 'Tasks', onSelect: () => goTo('list') },
        { value: 'timeline', label: lang === 'zh' ? '时间轴' : 'Timeline', onSelect: () => goTo('timeline') },
        ...(onTodayModeChange
          ? [{ value: 'recap' as const, label: lang === 'zh' ? '回顾' : 'Recap', testId: 'today-mode-recap', onSelect: () => goTo('recap') }]
          : []),
      ]}
    />
  );
}

export type TodayPane = PlanMobilePane | 'recap';
