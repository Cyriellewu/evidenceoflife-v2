import { useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSwipeGesture } from '@/hooks/useSwipeGesture';
import { stepViewMode, VIEW_ORDER, type CalendarViewMode } from '@/lib/calendarSwipe';

interface ViewSwitcherProps {
  viewMode: CalendarViewMode;
  onViewModeChange: (mode: CalendarViewMode) => void;
  onSetDefault?: (mode: CalendarViewMode) => void;
  className?: string;
}

const LABELS: Record<CalendarViewMode, string> = { day: 'Day', week: 'Week', month: 'Month', year: 'Year' };

/**
 * The one place to switch Day / Week / Month / Year. A glass thumb slides under
 * the selected segment (transform only, so it stays on the compositor and is
 * switched off by prefers-reduced-motion); swiping the control steps through
 * the views too. Segments are equal width, so the thumb is index * 100%.
 */
export function ViewSwitcher({ viewMode, onViewModeChange, onSetDefault, className }: ViewSwitcherProps) {
  const [savedDefault, setSavedDefault] = useState<string | null>(() => {
    try { return localStorage.getItem('calendar-default-view'); } catch { return null; }
  });
  const [showSaved, setShowSaved] = useState(false);
  const trackRef = useRef<HTMLDivElement>(null);
  const index = Math.max(0, VIEW_ORDER.indexOf(viewMode));

  useSwipeGesture(trackRef, {
    axis: 'x',
    onSwipe: (dir) => {
      const next = stepViewMode(viewMode, dir);
      if (next !== viewMode) onViewModeChange(next);
    },
  });

  const handleSetDefault = () => {
    onSetDefault?.(viewMode);
    setSavedDefault(viewMode);
    setShowSaved(true);
    setTimeout(() => setShowSaved(false), 1500);
  };

  return (
    <div className={cn('flex min-w-0 items-center gap-1.5', className)}>
      <div
        ref={trackRef}
        role="tablist"
        aria-label="Calendar view"
        data-testid="calendar-view-switcher"
        className="glass-thin relative grid min-w-0 grid-flow-col auto-cols-fr rounded-full p-0.5"
      >
        <span
          aria-hidden
          data-testid="view-switcher-thumb"
          className="pointer-events-none absolute inset-y-0.5 left-0.5 rounded-full bg-foreground/10 shadow-[0_1px_2px_hsl(var(--foreground)/0.08)] ring-1 ring-inset ring-foreground/10 transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
          style={{
            width: `calc((100% - 0.25rem) / ${VIEW_ORDER.length})`,
            transform: `translateX(${index * 100}%)`,
          }}
        />
        {VIEW_ORDER.map((key) => {
          const selected = viewMode === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => { if (!selected) onViewModeChange(key); }}
              className={cn(
                'relative z-10 rounded-full px-2.5 py-1 text-footnote font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3.5',
                selected ? 'text-foreground' : 'text-foreground/50 hover:text-foreground/80',
              )}
            >
              {LABELS[key]}
            </button>
          );
        })}
      </div>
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
