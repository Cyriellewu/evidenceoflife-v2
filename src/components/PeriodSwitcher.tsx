import { SlashedTabs } from '@/components/SlashedTabs';
import { useLanguage } from '@/hooks/useLanguage';
import { PERIOD_LABEL, type Period } from '@/lib/periods';

/**
 * THE period switcher over a fixed set (see `@/lib/periods`). Calendar, Day
 * route and Revisit all render this one component, so the words never drift
 * apart. It is the app's one tab style, the slashed words (`SlashedTabs`,
 * owner 2026-12-30): "Day / Week / Month / Year". `periods` picks the set (with
 * or without Day). Each word is a 44px target on a phone.
 */
export function PeriodSwitcher<P extends Period>({
  value,
  periods,
  onChange,
  ariaLabel,
  testId,
  className,
}: {
  value: P;
  periods: readonly P[];
  onChange: (next: P) => void;
  ariaLabel: string;
  testId?: string;
  className?: string;
}) {
  const { lang } = useLanguage();
  return (
    <SlashedTabs<P>
      ariaLabel={ariaLabel}
      testId={testId}
      value={value}
      onChange={onChange}
      className={className}
      buttonClassName="inline-flex min-h-[44px] items-center md:min-h-0"
      options={periods.map((p) => ({
        value: p,
        label: lang === 'zh' ? PERIOD_LABEL[p].zh : PERIOD_LABEL[p].en,
      }))}
    />
  );
}
