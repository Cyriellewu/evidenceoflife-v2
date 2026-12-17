import { SlidingSegmented } from '@/components/SlidingSegmented';
import { useLanguage } from '@/hooks/useLanguage';
import { PERIOD_LABEL, type Period } from '@/lib/periods';

/**
 * THE period switcher: ink tabs over a fixed set (see `@/lib/periods`). Calendar,
 * Day route and Revisit all render this one component, so the words and the look
 * never drift apart. `periods` picks the set (with or without Day).
 */
export function PeriodSwitcher<P extends Period>({
  value,
  periods,
  onChange,
  ariaLabel,
  testId,
  className,
  buttonClassName = 'px-2.5 py-1 text-footnote sm:px-3.5',
}: {
  value: P;
  periods: readonly P[];
  onChange: (next: P) => void;
  ariaLabel: string;
  testId?: string;
  className?: string;
  buttonClassName?: string;
}) {
  const { lang } = useLanguage();
  return (
    <div data-testid={testId} className="min-w-0 max-w-full">
      <SlidingSegmented<P>
        ariaLabel={ariaLabel}
        value={value}
        className={className}
        buttonClassName={buttonClassName}
        options={periods.map((p) => ({
          value: p,
          label: lang === 'zh' ? PERIOD_LABEL[p].zh : PERIOD_LABEL[p].en,
          onSelect: () => onChange(p),
        }))}
      />
    </div>
  );
}
