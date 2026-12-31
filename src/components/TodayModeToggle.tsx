import { useEffect, useState } from 'react';
import { useLanguage } from '@/hooks/useLanguage';
import { SlashedTabs } from '@/components/SlashedTabs';
import {
  PLAN_MOBILE_PANE_EVENT,
  readPlanMobilePane,
  writePlanMobilePane,
  type PlanMobilePane,
} from '@/components/PlanPaneSwitcher';

type TodayMode = 'plan' | 'recap';
type TodayTab = PlanMobilePane | 'recap';

/**
 * Desktop Tasks / Recap switch. It sits in the same spot (the date header) in
 * both modes, so switching back is where switching forward was. It uses the
 * phone's words (Tasks | Timeline | Recap); desktop shows the timeline beside
 * the tasks, so one short word keeps the Day artwork at full width.
 *
 * `withTimeline` (a narrow desktop window, where Plan shows one pane at a time
 * like the phone) adds the phone's middle word, Timeline, between the two.
 *
 * Two handwritten words with a faint slash between (SlashedTabs): the current
 * one in ink, the other muted. No underline, fill or sliding mark (owner's
 * pick, see journal-style.md "Desktop Tasks/Recap switch").
 */
export function TodayModeToggle({
  mode,
  onChange,
  className,
  withTimeline = false,
}: {
  mode: TodayMode;
  onChange: (mode: TodayMode) => void;
  className?: string;
  withTimeline?: boolean;
}) {
  const { lang } = useLanguage();
  const [pane, setPane] = useState<PlanMobilePane>(() => readPlanMobilePane());
  useEffect(() => {
    if (!withTimeline) return undefined;
    const onPane = (event: Event) => {
      const next = (event as CustomEvent<PlanMobilePane>).detail;
      if (next === 'list' || next === 'timeline') setPane(next);
    };
    setPane(readPlanMobilePane());
    window.addEventListener(PLAN_MOBILE_PANE_EVENT, onPane);
    return () => window.removeEventListener(PLAN_MOBILE_PANE_EVENT, onPane);
  }, [withTimeline]);

  const tasks = lang === 'zh' ? '任务' : 'Tasks';
  const recap = lang === 'zh' ? '回顾' : 'Recap';
  if (!withTimeline) {
    return (
      <SlashedTabs<TodayMode>
        ariaLabel={lang === 'zh' ? '今日视图' : 'Today view'}
        testId="today-mode-switch"
        value={mode}
        onChange={onChange}
        className={className}
        options={[
          { value: 'plan', label: tasks, testId: 'today-mode-toggle-plan' },
          { value: 'recap', label: recap, testId: 'today-mode-toggle-recap' },
        ]}
      />
    );
  }
  const value: TodayTab = mode === 'recap' ? 'recap' : pane;
  return (
    <SlashedTabs<TodayTab>
      ariaLabel={lang === 'zh' ? '今日视图' : 'Today view'}
      testId="today-mode-switch"
      value={value}
      onChange={(next) => {
        if (next === 'recap') {
          onChange('recap');
          return;
        }
        writePlanMobilePane(next);
        if (mode === 'recap') onChange('plan');
      }}
      className={className}
      options={[
        { value: 'list', label: tasks, testId: 'today-mode-toggle-plan' },
        { value: 'timeline', label: lang === 'zh' ? '时间轴' : 'Timeline', testId: 'today-mode-toggle-timeline' },
        { value: 'recap', label: recap, testId: 'today-mode-toggle-recap' },
      ]}
    />
  );
}
