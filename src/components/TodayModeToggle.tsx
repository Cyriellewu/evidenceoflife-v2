import { useLanguage } from '@/hooks/useLanguage';
import { SlashedTabs } from '@/components/SlashedTabs';

type TodayMode = 'plan' | 'recap';

/**
 * Desktop Tasks / Recap switch. It sits in the same spot (the date header) in
 * both modes, so switching back is where switching forward was. It uses the
 * phone's words (Tasks | Timeline | Recap); desktop shows the timeline beside
 * the tasks, so one short word keeps the Day artwork at full width.
 *
 * Two handwritten words with a faint slash between (SlashedTabs): the current
 * one in ink, the other muted. No underline, fill or sliding mark (owner's
 * pick, see journal-style.md "Desktop Tasks/Recap switch").
 */
export function TodayModeToggle({
  mode,
  onChange,
  className,
}: {
  mode: TodayMode;
  onChange: (mode: TodayMode) => void;
  className?: string;
}) {
  const { lang } = useLanguage();
  return (
    <SlashedTabs<TodayMode>
      ariaLabel={lang === 'zh' ? '今日视图' : 'Today view'}
      testId="today-mode-switch"
      value={mode}
      onChange={onChange}
      className={className}
      options={[
        { value: 'plan', label: lang === 'zh' ? '任务' : 'Tasks', testId: 'today-mode-toggle-plan' },
        { value: 'recap', label: lang === 'zh' ? '回顾' : 'Recap', testId: 'today-mode-toggle-recap' },
      ]}
    />
  );
}
