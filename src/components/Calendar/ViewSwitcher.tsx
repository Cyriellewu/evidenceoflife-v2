import { cn } from '@/lib/utils';
import { PeriodSwitcher } from '@/components/PeriodSwitcher';
import { PERIODS_WITH_DAY } from '@/lib/periods';
import type { CalendarViewMode } from '@/lib/calendarSwipe';

interface ViewSwitcherProps {
  viewMode: CalendarViewMode;
  onViewModeChange: (mode: CalendarViewMode) => void;
  className?: string;
}

/**
 * The one place to switch Day / Week / Month / Year: the shared slashed words
 * (`PeriodSwitcher` over `SlashedTabs`). No default-view pin: the calendar
 * remembers the last chosen view by itself (pm audit #16).
 */
export function ViewSwitcher({ viewMode, onViewModeChange, className }: ViewSwitcherProps) {
  return (
    <div data-testid="calendar-view-switcher" className={cn('flex min-w-0 items-center gap-1.5', className)}>
      <PeriodSwitcher
        ariaLabel="Calendar view"
        value={viewMode}
        periods={PERIODS_WITH_DAY}
        onChange={onViewModeChange}
      />
    </div>
  );
}
