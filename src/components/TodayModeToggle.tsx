import { SlidingSegmented } from '@/components/SlidingSegmented';
import { useLanguage } from '@/hooks/useLanguage';

type TodayMode = 'plan' | 'recap';

/**
 * Desktop Plan | Recap switch. It sits in the same spot (the date header) in
 * both modes, so switching back is where switching forward was. It uses the
 * phone's three words: desktop shows Tasks and Timeline side by side, so the
 * first option names both (the phone switches Tasks | Timeline | Recap).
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
    <SlidingSegmented<TodayMode>
      ariaLabel={lang === 'zh' ? '今日视图' : 'Today view'}
      value={mode}
      pad={3}
      className={className}
      buttonClassName="px-4 py-1.5 text-footnote"
      options={[
        { value: 'plan', label: lang === 'zh' ? '任务 · 时间轴' : 'Tasks · Timeline', testId: 'today-mode-toggle-plan', onSelect: () => onChange('plan') },
        { value: 'recap', label: lang === 'zh' ? '回顾' : 'Recap', testId: 'today-mode-toggle-recap', onSelect: () => onChange('recap') },
      ]}
    />
  );
}
