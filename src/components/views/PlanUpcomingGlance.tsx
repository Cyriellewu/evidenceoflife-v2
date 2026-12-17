// The next deadlines, written on the page under the week strip so they are seen
// without a tap. Data comes from the dues Index already loaded. With nothing due
// it writes one quiet line and no link: there is no page worth opening.
import { cn } from '@/lib/utils';
import { useLanguage } from '@/hooks/useLanguage';
import { DoodlePin } from '@/components/DoodleIcons';
import { fillUpcoming, GLANCE_MAX, relativeDue, type GlanceDue } from '@/lib/upcomingGlance';

interface Props {
  items: GlanceDue[];
  now: Date;
  /** Accessible names (the visible text is handwritten and differs). */
  upcomingLabel: string;
  onViewDues?: () => void;
}

/** A hand-drawn "›": one uneven stroke, not a font glyph. */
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

  // "all ›" closes the due list on its last line instead of floating at the far edge of the pane.
  const allLink = onViewDues && (
    <button
      type="button"
      onClick={onViewDues}
      aria-label={upcomingLabel}
      className="-my-2 inline-flex min-h-9 shrink-0 items-center gap-1 px-1.5 font-handwriting text-footnote text-muted-foreground/80 transition-colors hover:text-foreground"
    >
      <span>{allText}</span>
      <Chevron />
    </button>
  );

  return (
    <div data-testid="plan-shortcuts" className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-2 px-1 pb-1 pt-1 font-handwriting text-subhead">
      <DoodlePin size={18} strokeWidth={1.85} className="mt-1 shrink-0 text-muted-foreground" aria-hidden />
      {shown.length === 0 ? (
        <p data-testid="plan-nothing-due" className="min-w-0 leading-snug text-muted-foreground">{t('upcoming.nothing')}</p>
      ) : (
      <ul className="min-w-0">
        {shown.map((d, i) => {
          const rel = relativeDue(d.due_date, now, t);
          const last = i === shown.length - 1;
          return (
            <li key={d.id} data-testid="plan-due-line" data-overdue={rel.overdue ? 'true' : undefined} className="flex min-w-0 items-baseline gap-2 leading-snug">
              <span className="min-w-0 truncate text-foreground/90">{d.title}</span>
              <span className={cn('shrink-0', rel.overdue ? 'text-destructive/80' : 'text-muted-foreground')}>{rel.text}</span>
              {last && allLink && <span className="ml-1 shrink-0">{allLink}</span>}
            </li>
          );
        })}
      </ul>
      )}
    </div>
  );
}
