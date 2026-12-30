import { cn } from '@/lib/utils';
import type { DueWithStats } from '@/hooks/useDues';
import { useAnchoredNow } from '@/hooks/useAnchoredNow';
import { useLanguage } from '@/hooks/useLanguage';
import { deadlineDateWord } from '@/lib/deadlineDisplay';
import { DoodleCheckbox, DoodleStrikeText } from '@/components/DoodleCircle';

/**
 * A deadline row shaped like a Plan task: a round ring on the left (complete /
 * bring back), the title (wraps, never cut), one muted meta line. Tapping the
 * title opens the full DueCard, so steps / reminders / links / delete stay one tap away.
 */
export function DeadlineRow({
  due,
  expanded,
  onToggleExpand,
  onComplete,
  completed = false,
}: {
  due: DueWithStats;
  expanded: boolean;
  onToggleExpand: () => void;
  /** Marks done, or — for a completed row — brings it back. */
  onComplete: () => void;
  completed?: boolean;
}) {
  const { lang, t } = useLanguage();
  const now = useAnchoredNow();
  const steps = due.steps?.length ?? 0;
  const stepsDone = due.steps?.filter(s => s.is_completed).length ?? 0;
  const variant = due.id.charCodeAt(0) || 0;
  // Nothing to say → no meta line (as on Plan). A done row's ring already says "done".
  const meta = [
    !completed && due.due_date ? deadlineDateWord(due.due_date, now, t) : null,
    steps > 0 ? `${stepsDone}/${steps}` : null,
  ].filter(Boolean).join(' · ');

  return (
    <div data-testid="deadline-row" className="flex min-h-11 w-full items-start gap-2 px-1.5 py-2 md:gap-3">
      <button
        type="button"
        onClick={onComplete}
        aria-label={completed
          ? (lang === 'zh' ? `把「${due.title}」标为未完成` : `Mark “${due.title}” not done`)
          : (lang === 'zh' ? `完成「${due.title}」` : `Complete “${due.title}”`)}
        // 44px hit area; negative margins keep the 17px ring on the title's first line (same as Plan).
        className="-mb-[22px] -ml-3 -mr-3 -mt-[11px] flex h-11 w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <DoodleCheckbox round checked={completed} size={17} variant={variant} className="m-px" />
      </button>
      <button
        type="button"
        onClick={onToggleExpand}
        aria-expanded={expanded}
        className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className={cn(
          'min-w-0 break-words font-serif text-subhead leading-snug md:text-body md:leading-tight',
          completed ? 'text-muted-foreground' : 'text-foreground dark:text-foreground/72',
        )}>
          <DoodleStrikeText done={completed} variant={variant}>{due.title}</DoodleStrikeText>
        </span>
        {meta && (
          <span data-testid="deadline-row-meta" className="font-handwriting text-footnote tabular-nums text-muted-foreground/70">
            {meta}
          </span>
        )}
      </button>
    </div>
  );
}
