import { Fragment, useRef, type KeyboardEvent } from 'react';
import { SketchOutline } from '@/components/doodles/SketchOutline';
import { useLanguage } from '@/hooks/useLanguage';
import { cn } from '@/lib/utils';

type TodayMode = 'plan' | 'recap';
type SwitchLook = 'a' | 'b' | 'c';

// TEMPORARY: `?modeSwitch=a|b|c` lets the owner compare three looks; the pick
// becomes the only one and the param goes (journal-style.md, "Desktop Tasks/Recap switch").
function switchLook(): SwitchLook {
  try {
    const raw = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('modeSwitch');
    return raw === 'b' || raw === 'c' ? raw : 'a';
  } catch {
    return 'a';
  }
}

/**
 * Desktop Tasks | Recap switch. It sits in the same spot (the date header) in
 * both modes, so switching back is where switching forward was. It uses the
 * phone's words (Tasks | Timeline | Recap); desktop shows the timeline beside
 * the tasks, so one short word keeps the Day artwork at full width.
 *
 * Looks (owner choosing):
 * - a: two handwritten words, the current one in ink inside a pencilled loop.
 * - b: one small paper-toned segment, the current half softly filled.
 * - c: "Tasks / Recap", the current word in ink, the other muted; no mark.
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
  const look = switchLook();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const options: Array<{ value: TodayMode; label: string; testId: string }> = [
    { value: 'plan', label: lang === 'zh' ? '任务' : 'Tasks', testId: 'today-mode-toggle-plan' },
    { value: 'recap', label: lang === 'zh' ? '回顾' : 'Recap', testId: 'today-mode-toggle-recap' },
  ];

  // Arrow keys move between the two tabs (WAI-ARIA tabs pattern, automatic activation).
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next = options[mode === 'plan' ? 1 : 0];
    onChange(next.value);
    refs.current[mode === 'plan' ? 1 : 0]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={lang === 'zh' ? '今日视图' : 'Today view'}
      data-testid="today-mode-switch"
      data-look={look}
      onKeyDown={onKeyDown}
      className={cn(
        'inline-flex select-none items-center font-handwriting font-normal',
        look === 'b' ? 'rounded-full bg-muted/70 p-[3px] text-footnote' : 'gap-1 text-subhead',
        className,
      )}
    >
      {options.map((option, i) => {
        const selected = option.value === mode;
        return (
          <Fragment key={option.value}>
            {look === 'c' && i > 0 && (
              <span aria-hidden className="px-0.5 text-muted-foreground/45">/</span>
            )}
            <button
              ref={el => { refs.current[i] = el; }}
              type="button"
              role="tab"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              data-testid={option.testId}
              onClick={() => { if (!selected) onChange(option.value); }}
              className={cn(
                'relative whitespace-nowrap rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                look === 'a' && 'px-3.5 py-1.5',
                look === 'b' && cn('px-4 py-1', selected && 'bg-background shadow-[0_1px_2px_hsl(var(--foreground)/0.08)]'),
                look === 'c' && 'px-1.5 py-1.5',
                selected ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {look === 'a' && selected && (
                <SketchOutline seed={`today-mode-${option.value}`} color="hsl(var(--primary))" radius={11} width={1.4} className="opacity-80" />
              )}
              {option.label}
            </button>
          </Fragment>
        );
      })}
    </div>
  );
}
