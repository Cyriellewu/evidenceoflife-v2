import { Fragment, useRef, type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';

export interface SlashedTabOption<K extends string> {
  value: K;
  label: string;
  testId?: string;
}

/**
 * Two (or more) handwritten words with a faint slash between: the current one
 * in ink, the others muted. No underline, fill or sliding mark (owner's pick,
 * see journal-style.md "Desktop Tasks/Recap switch"). Owner, 2026-12-30: this
 * is the app's one tab style, so every switcher (Tasks / Recap, Deadlines /
 * Habits, Map sort, Day / Week / Month / Year, Settings, postcard templates)
 * renders it. `buttonClassName` sizes the words (e.g. a 44px phone target).
 */
export function SlashedTabs<K extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  testId,
  className,
  buttonClassName,
}: {
  options: SlashedTabOption<K>[];
  value: K;
  onChange: (value: K) => void;
  ariaLabel: string;
  testId?: string;
  className?: string;
  /** Extra classes on each word, e.g. `min-h-[44px]` for a phone tap target. */
  buttonClassName?: string;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  // Arrow keys move between the tabs (WAI-ARIA tabs pattern, automatic activation).
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const current = Math.max(0, options.findIndex(o => o.value === value));
    const step = e.key === 'ArrowRight' ? 1 : -1;
    const next = (current + step + options.length) % options.length;
    onChange(options[next].value);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      data-testid={testId}
      onKeyDown={onKeyDown}
      className={cn('inline-flex select-none items-center gap-1 font-handwriting text-subhead font-normal', className)}
    >
      {options.map((option, i) => {
        const selected = option.value === value;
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
                buttonClassName,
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
