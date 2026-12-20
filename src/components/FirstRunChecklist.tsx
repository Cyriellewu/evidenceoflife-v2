import { useState } from 'react';
import { DoodleCheck, DoodleCheckbox, DoodleStrikeText, DoodleX } from '@/components/DoodleCircle';
import { DoodleChevron } from '@/components/DoodleIcons';
import { cn } from '@/lib/utils';
import type { FirstRunSteps } from '@/lib/firstRun';

interface FirstRunChecklistProps {
  steps: FirstRunSteps;
  lang: string;
  onAddTask: () => void;
  onLogMoment: () => void;
  onSeeRecap: () => void;
  onDismiss: () => void;
}

/**
 * Compact first-run checklist shown at the top of the Plan list for new
 * accounts. Each row *does* the step (focus the composer / open capture), so
 * it works on phones where the Capture button lives on the timeline pane.
 * Written straight on the page: handwriting and hand-inked boxes, no card
 * and no icon set.
 */
export function FirstRunChecklist({ steps, lang, onAddTask, onLogMoment, onSeeRecap, onDismiss }: FirstRunChecklistProps) {
  const zh = lang === 'zh';
  // Collapse to one line once the first step is done, unless reopened.
  const [expanded, setExpanded] = useState(false);
  const collapsed = steps.task && !steps.allRequiredDone && !expanded;
  const counter = `${steps.doneCount}/${steps.requiredCount}`;

  const dismissButton = (
    <button
      type="button"
      onClick={onDismiss}
      aria-label={zh ? '隐藏引导' : 'Hide guide'}
      className="-mr-2 flex h-11 w-11 flex-shrink-0 items-center justify-center text-muted-foreground/60 transition-colors hover:text-foreground/80"
    >
      <DoodleX className="h-3.5 w-3.5" />
    </button>
  );

  const shell = 'mb-2 font-handwriting animate-fade-in';

  if (steps.allRequiredDone) {
    return (
      <div data-testid="first-run-checklist" className={cn(shell, 'flex items-center gap-2')}>
        <DoodleCheck animate={false} strokeWidth={2.4} className="h-3.5 w-3.5 flex-shrink-0" />
        <p className="min-w-0 flex-1 text-subhead text-foreground/85">
          {zh ? '你的一天开始了。' : "You've started your day."}
        </p>
        <button
          type="button"
          onClick={onSeeRecap}
          className="inline-flex min-h-11 flex-shrink-0 items-center gap-1 text-subhead text-primary hover:underline"
        >
          {zh ? '看看今天的回顾' : "See today's recap"}
          <span aria-hidden>›</span>
        </button>
        {dismissButton}
      </div>
    );
  }

  if (collapsed) {
    return (
      <div data-testid="first-run-checklist" className={cn(shell, 'flex items-center gap-2')}>
        <button
          type="button"
          onClick={onLogMoment}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left text-subhead text-muted-foreground hover:text-foreground/85"
        >
          <span className="tabular-nums text-foreground/70">{counter}</span>
          <span className="text-muted-foreground/40">·</span>
          <span className="truncate">{zh ? '下一步：记录此刻' : 'Next: log a moment'}</span>
          <span aria-hidden className="flex-shrink-0">›</span>
        </button>
        <button
          type="button"
          onClick={() => setExpanded(true)}
          aria-label={zh ? '展开引导' : 'Show steps'}
          className="flex h-11 w-11 flex-shrink-0 items-center justify-center text-muted-foreground/60 hover:text-foreground/80"
        >
          <DoodleChevron size={16} className="rotate-90" />
        </button>
        {dismissButton}
      </div>
    );
  }

  const rows: { key: string; done: boolean; label: string; optional?: boolean; onClick?: () => void }[] = [
    { key: 'task', done: steps.task, label: zh ? '加一件今天要做的事' : 'Add one thing to do today', onClick: onAddTask },
    { key: 'timer', done: steps.timer, label: zh ? '可选 · 点任务上的 ▶ 开始计时' : 'Optional · tap ▶ on a task to time it', optional: true },
    { key: 'moment', done: steps.moment, label: zh ? '记录此刻' : 'Log a moment', onClick: onLogMoment },
  ];

  return (
    <div data-testid="first-run-checklist" className={shell}>
      <div className="flex items-center gap-2">
        <p className="flex-1 text-subhead text-foreground/85">{zh ? '开始使用' : 'Get started'}</p>
        <span className="text-footnote tabular-nums text-muted-foreground/60">{counter}</span>
        {dismissButton}
      </div>
      <ul>
        {rows.map(row => {
          const content = (
            <>
              <DoodleCheckbox checked={row.done} size={15} />
              <span
                className={cn(
                  'min-w-0 flex-1 truncate text-subhead',
                  row.done
                    ? 'text-muted-foreground/45'
                    : row.optional
                      ? 'text-muted-foreground/55'
                      : 'text-muted-foreground/80',
                )}
              >
                <DoodleStrikeText done={row.done}>{row.label}</DoodleStrikeText>
              </span>
            </>
          );
          return (
            <li key={row.key}>
              {row.onClick && !row.done ? (
                <button
                  type="button"
                  onClick={row.onClick}
                  className="flex h-9 w-full items-center gap-2 text-left transition-colors hover:text-foreground"
                >
                  {content}
                </button>
              ) : (
                <div className="flex h-9 items-center gap-2">{content}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
