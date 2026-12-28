import { useEffect, useState } from 'react';
import { LayoutGrid, List } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/hooks/useLanguage';

export type PlanListMode = 'grouped' | 'flat';

export const PLAN_LIST_MODE_KEY = 'plan-list-default';
export const PLAN_LIST_MODE_EVENT = 'plan-list-mode-change';

export function readPlanListMode(): PlanListMode {
  if (typeof window === 'undefined') return 'flat';
  try {
    return localStorage.getItem(PLAN_LIST_MODE_KEY) === 'grouped' ? 'grouped' : 'flat';
  } catch {
    return 'flat';
  }
}

export function writePlanListMode(mode: PlanListMode) {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(PLAN_LIST_MODE_KEY, mode); } catch { /* storage unavailable */ }
  window.dispatchEvent(new CustomEvent(PLAN_LIST_MODE_EVENT, { detail: mode }));
}

/**
 * Flat | grouped list switch. Sits at the right end of the Done row under the
 * task list, so it never needs a row of its own. State is shared with
 * PlanView through localStorage plus a window event, like the mobile pane switch.
 */
export function PlanListModeToggle({ className, compact = false }: { className?: string; compact?: boolean }) {
  const { lang, t } = useLanguage();
  const [mode, setMode] = useState<PlanListMode>(() => readPlanListMode());

  useEffect(() => {
    const onChange = (event: Event) => {
      const next = (event as CustomEvent<PlanListMode>).detail;
      if (next === 'grouped' || next === 'flat') setMode(next);
    };
    window.addEventListener(PLAN_LIST_MODE_EVENT, onChange);
    return () => window.removeEventListener(PLAN_LIST_MODE_EVENT, onChange);
  }, []);

  const options: Array<{ value: PlanListMode; title: string; Icon: typeof List }> = [
    { value: 'flat', title: t('plan.flat') || 'Flat list', Icon: List },
    { value: 'grouped', title: t('plan.grouped') || 'Grouped by segment', Icon: LayoutGrid },
  ];

  if (compact) {
    // Phone header has no room for two buttons: one icon that flips the layout.
    const next = options.find(o => o.value !== mode) ?? options[0];
    return (
      <button
        type="button"
        onClick={() => { setMode(next.value); writePlanListMode(next.value); }}
        title={next.title}
        aria-label={next.title}
        className={cn(
          'flex h-8 w-8 items-center justify-center rounded-full border border-border/40 bg-muted/30 text-muted-foreground/80 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          className,
        )}
      >
        <next.Icon size={15} strokeWidth={2} />
      </button>
    );
  }

  // A quiet segmented icon pair (owner, 2026-12-28: no pen-stroke underline
  // toggle). One faint track; the current icon sits on a slightly lighter step.
  return (
    <div
      role="tablist"
      aria-label={lang === 'zh' ? '列表布局' : 'List layout'}
      data-testid="plan-list-mode"
      className={cn('inline-flex items-center rounded-lg bg-foreground/[0.05] p-0.5', className)}
    >
      {options.map(({ value, title, Icon }) => {
        const active = mode === value;
        return (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={active}
            title={title}
            data-testid={`plan-list-mode-${value}`}
            onClick={() => { setMode(value); writePlanListMode(value); }}
            className={cn(
              // after: widens the tap area to 44px tall without growing the control.
              "relative flex h-7 w-9 items-center after:absolute after:-inset-y-2 after:inset-x-0 after:content-[''] justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active ? 'bg-foreground/[0.09] text-foreground/85' : 'text-muted-foreground/55 hover:text-foreground',
            )}
          >
            <Icon size={14} strokeWidth={2} aria-hidden />
            <span className="sr-only">{title}</span>
          </button>
        );
      })}
    </div>
  );
}
