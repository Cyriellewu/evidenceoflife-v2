import { Fragment, useRef, type KeyboardEvent } from 'react';
import { useLanguage } from '@/hooks/useLanguage';
import { cn } from '@/lib/utils';

type TodayMode = 'plan' | 'recap';

/**
 * Desktop Tasks / Recap switch. It sits in the same spot (the date header) in
 * both modes, so switching back is where switching forward was. It uses the
 * phone's words (Tasks | Timeline | Recap); desktop shows the timeline beside
 * the tasks, so one short word keeps the Day artwork at full width.
 *
 * Two handwritten words with a faint slash between: the current one in ink,
 * the other muted. No underline, fill or sliding mark (owner's pick, see
 * journal-style.md "Desktop Tasks/Recap switch").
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
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const options: Array<{ value: TodayMode; label: string; testId: string }> = [
    { value: 'plan', label: lang === 'zh' ? '任务' : 'Tasks', testId: 'today-mode-toggle-plan' },
    { value: 'recap', label: lang === 'zh' ? '回顾' : 'Recap', testId: 'today-mode-toggle-recap' },
  ];

  // Arrow keys move between the two tabs (WAI-ARIA tabs pattern, automatic activation).
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next = mode === 'plan' ? 1 : 0;
    onChange(options[next].value);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={lang === 'zh' ? '今日视图' : 'Today view'}
      data-testid="today-mode-switch"
      onKeyDown={onKeyDown}
      className={cn('inline-flex select-none items-center gap-1 font-handwriting text-subhead font-normal', className)}
    >
      {options.map((option, i) => {
        const selected = option.value === mode;
        return (
          <Fragment key={option.value}>
            {i > 0 && <span aria-hidden className="px-0.5 text-muted-foreground/45">/</span>}
            <button
              ref={el => { refs.current[i] = el; }}
              type="button"
              role="tab"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              data-testid={option.testId}
              onClick={() => { if (!selected) onChange(option.value); }}
              className={cn(
                'whitespace-nowrap rounded-full px-1.5 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selected ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {option.label}
            </button>
          </Fragment>
        );
      })}
    </div>
  );
}
