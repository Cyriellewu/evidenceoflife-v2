// The next deadlines, written on the page under the week strip so they are seen
// without a tap. Data comes from the dues Index already loaded. With nothing due
// the one quiet line is itself the way in to all the dues (owner: "you can tap it").
//
// Owner (2026-12-23): "这样写好乱" about title + "Fri • in 2 days" + "all ›" on the last row.
// Every date is now one word (see relativeDue), written in a diary margin left of its title
// (owner picked this layout, "c", over a date column and a one-line sentence).
import { cn } from '@/lib/utils';
import { useLanguage } from '@/hooks/useLanguage';
import { DoodleThumbtack } from '@/components/doodles';
import { fillUpcoming, GLANCE_MAX, relativeDue, type GlanceDue } from '@/lib/upcomingGlance';

interface Props {
  items: GlanceDue[];
  now: Date;
  /** Accessible names (the visible text is handwritten and differs). */
  upcomingLabel: string;
  onViewDues?: () => void;
}

/** A hand-drawn "›": one uneven stroke, not a font glyph. Only on the empty-state line. */
function Chevron() {
  return (
    <svg aria-hidden viewBox="0 0 8 12" width={8} height={12} fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round">
      <path d="M1.6 1.4 C3.4 3.4 5.4 5 6.4 6.1 C5.2 7.5 3.2 9.4 1.8 10.7" />
    </svg>
  );
}

export function PlanUpcomingGlance({ items, now, upcomingLabel, onViewDues }: Props) {
  const { t } = useLanguage();
  const shown = items.slice(0, GLANCE_MAX);
  const more = items.length - shown.length;
  const allText = more > 0 ? fillUpcoming(t('upcoming.allMore'), { n: more }) : t('upcoming.all');
  const dated = shown.map(d => ({ ...d, rel: relativeDue(d.due_date, now, t) }));
  const dateTone = (overdue: boolean) => (overdue ? 'text-destructive/80' : 'text-muted-foreground');

  // "all" trails the last due as a small muted word (owner: not on its own line); no arrow.
  const allLink = (className?: string) =>
    onViewDues && (
      <button
        type="button"
        onClick={onViewDues}
        aria-label={upcomingLabel}
        className={cn(
          'inline-flex min-h-9 items-center font-handwriting text-footnote text-muted-foreground/80 transition-colors hover:text-foreground',
          className,
        )}
      >
        {allText}
      </button>
    );

  if (shown.length === 0) {
    return (
      <div data-testid="plan-shortcuts" className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-2 px-1 pb-1 pt-1 font-handwriting text-subhead">
        <DoodleThumbtack size={20} className="mt-0.5 shrink-0 text-muted-foreground" />
        {onViewDues ? (
          <button
            type="button"
            data-testid="plan-nothing-due"
            onClick={onViewDues}
            className="-my-3 flex min-h-11 min-w-0 items-center gap-1 justify-self-start text-left leading-snug text-muted-foreground transition-colors hover:text-foreground"
          >
            <span>{t('upcoming.nothing')}</span>
            <Chevron />
          </button>
        ) : (
          <p data-testid="plan-nothing-due" className="min-w-0 leading-snug text-muted-foreground">{t('upcoming.nothing')}</p>
        )}
      </div>
    );
  }

  // A diary margin: the date words in a narrow right-aligned left column, titles beside them,
  // "all" trailing the last title. The dates replace the thumbtack in the margin.
  return (
    <div data-testid="plan-shortcuts" className="px-1 pb-1 pt-1 font-handwriting text-subhead">
      <ul className="grid grid-cols-[minmax(2.75rem,auto)_minmax(0,1fr)] gap-x-3 leading-snug">
        {dated.map((d, i) => (
          <li key={d.id} data-testid="plan-due-line" data-overdue={d.rel.overdue ? 'true' : undefined} className="col-span-2 grid grid-cols-subgrid items-baseline">
            <span className={cn('text-right text-footnote', dateTone(d.rel.overdue))}>{d.rel.text}</span>
            <span className="min-w-0 break-words text-foreground/90">
              {d.title}
              {i === dated.length - 1 && allLink('-my-3 ml-3 align-baseline px-0.5')}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
