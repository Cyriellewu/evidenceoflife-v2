import { useState } from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SlidingSegmented } from '@/components/SlidingSegmented';
import { VIEW_ORDER, type CalendarViewMode } from '@/lib/calendarSwipe';

interface ViewSwitcherProps {
  viewMode: CalendarViewMode;
  onViewModeChange: (mode: CalendarViewMode) => void;
  onSetDefault?: (mode: CalendarViewMode) => void;
  className?: string;
}

const LABELS: Record<CalendarViewMode, string> = { day: 'Day', week: 'Week', month: 'Month', year: 'Year' };

/**
 * The one place to switch Day / Week / Month / Year: the shared glass
 * SlidingSegmented (draggable thumb, reduced-motion aware) plus the default-view pin.
 */
export function ViewSwitcher({ viewMode, onViewModeChange, onSetDefault, className }: ViewSwitcherProps) {
  const [savedDefault, setSavedDefault] = useState<string | null>(() => {
    try { return localStorage.getItem('calendar-default-view'); } catch { return null; }
  });
  const [showSaved, setShowSaved] = useState(false);

  const handleSetDefault = () => {
    onSetDefault?.(viewMode);
    setSavedDefault(viewMode);
    setShowSaved(true);
    setTimeout(() => setShowSaved(false), 1500);
  };

  return (
    <div data-testid="calendar-view-switcher" className={cn('flex min-w-0 items-center gap-1.5', className)}>
      <SlidingSegmented
        ariaLabel="Calendar view"
        value={viewMode}
        buttonClassName="px-2.5 py-1 text-footnote sm:px-3.5"
        options={VIEW_ORDER.map((key) => ({ value: key, label: LABELS[key], onSelect: () => onViewModeChange(key) }))}
      />
      <button
        type="button"
        onClick={handleSetDefault}
        className={cn(
          'flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-subhead transition-all',
          savedDefault === viewMode
            ? 'text-primary bg-primary/10'
            : 'text-muted-foreground hover:text-foreground hover:bg-secondary',
        )}
        title={savedDefault === viewMode ? 'Default view' : 'Set as default view'}
        aria-label={savedDefault === viewMode ? 'Default view' : 'Set as default view'}
      >
        {/* A hand-drawn pushpin: outline until this view is pinned as the default. */}
        {showSaved ? <Check size={14} /> : <DoodleDefaultPin filled={savedDefault === viewMode} />}
      </button>
    </div>
  );
}

/** Small hand-drawn pushpin; the head fills in once the view is the default. */
function DoodleDefaultPin({ filled }: { filled: boolean }) {
  return (
    <svg
      data-testid="default-view-pin"
      data-filled={filled ? 'true' : 'false'}
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path
        d="M8.6 3.4c2.3-.5 4.6-.4 6.9.1-.3 1.3-.9 2.2-1.6 2.9l.6 4.2c1.6.7 2.8 1.8 3.3 3.3-3.8.5-7.6.6-11.5.1.4-1.6 1.5-2.7 3.1-3.4l.5-4.3C9.3 5.6 8.8 4.6 8.6 3.4Z"
        fill={filled ? 'currentColor' : 'none'}
        fillOpacity={filled ? 0.85 : 0}
      />
      <path d="M12.1 13.6c-.2 2.4-.1 4.7.2 7" />
    </svg>
  );
}
