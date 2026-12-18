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
 * Flat | grouped list switch. Lives in the date header next to Plan | Recap so it
 * never needs a row of its own under the task list. State is shared with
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

  // Written on the dot-grid page, not a glass pill: two ink icons, the current one
  // darker with a short pen stroke under it.
  return (
    <div role="tablist" aria-label={lang === 'zh' ? '列表布局' : 'List layout'} data-testid="plan-list-mode" className={cn('flex items-center gap-1', className)}>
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
              'relative flex h-9 w-9 items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              active ? 'text-foreground' : 'text-muted-foreground/60 hover:text-foreground',
            )}
          >
            <Icon size={15} strokeWidth={2} aria-hidden />
            <span className="sr-only">{title}</span>
            {active && (
              <svg aria-hidden data-testid="plan-list-mode-mark" viewBox="0 0 20 4" width={16} height={4} className="absolute bottom-1 left-1/2 -translate-x-1/2 text-primary" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round">
                <path d="M1.5 2.6 C6 1.4 12 1.6 18.5 2.2" />
              </svg>
            )}
          </button>
        );
      })}
    </div>
  );
}
