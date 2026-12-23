// The next deadlines, written on the page under the week strip so they are seen
// without a tap. Data comes from the dues Index already loaded. With nothing due
// the one quiet line is itself the way in to all the dues (owner: "you can tap it").
//
// Owner (2026-12-23): "这样写好乱" about title + "Fri • in 2 days" + "all ›" on the last row.
// Every date is now one word (see relativeDue), and three tidy layouts are offered behind a
// temporary `?dues=a|b|c` (default a) for the owner to choose; the losers get removed.
import { cn } from '@/lib/utils';
import { useLanguage } from '@/hooks/useLanguage';
import { DoodleThumbtack } from '@/components/doodles';
import { fillUpcoming, GLANCE_MAX, relativeDue, type GlanceDue } from '@/lib/upcomingGlance';

export type DuesLayout = 'a' | 'b' | 'c';

/** Temporary owner switch: `?dues=a|b|c`, default a. */
export function readDuesLayout(search: string = typeof window !== 'undefined' ? window.location.search : ''): DuesLayout {
  const v = new URLSearchParams(search).get('dues');
  return v === 'b' || v === 'c' ? v : 'a';
}

interface Props {
  items: GlanceDue[];
  now: Date;
  /** Accessible names (the visible text is handwritten and differs). */
  upcomingLabel: string;
  onViewDues?: () => void;
  /** Overrides `?dues=` (tests). */
  layout?: DuesLayout;
}

/** A hand-drawn "›": one uneven stroke, not a font glyph. Only on the empty-state line. */
function Chevron() {
  return (
    <svg aria-hidden viewBox="0 0 8 12" width={8} height={12} fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round">
      <path d="M1.6 1.4 C3.4 3.4 5.4 5 6.4 6.1 C5.2 7.5 3.2 9.4 1.8 10.7" />
    </svg>
  );
}

export function PlanUpcomingGlance({ items, now, upcomingLabel, onViewDues, layout }: Props) {
  const { t, lang } = useLanguage();
  const variant = layout ?? readDuesLayout();
  const shown = items.slice(0, GLANCE_MAX);
  const more = items.length - shown.length;
  const allText = more > 0 ? fillUpcoming(t('upcoming.allMore'), { n: more }) : t('upcoming.all');
  const dated = shown.map(d => ({ ...d, rel: relativeDue(d.due_date, now, t) }));
  const dateTone = (overdue: boolean) => (overdue ? 'text-destructive/80' : 'text-muted-foreground');

  // "all" is its own quiet word, never glued to a due line; no arrow.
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

  if (variant === 'b') {
    // (b) One quiet sentence that wraps: "Due: Return library books (yesterday) · Essay draft (Fri) · Rent (Sat)  all".
    const zh = lang === 'zh';
    return (
      <div data-testid="plan-shortcuts" data-layout="b" className="px-2 pb-1 pt-1 font-handwriting text-subhead leading-relaxed">
        <span className="text-muted-foreground">{t('upcoming.due')}{zh ? '：' : ': '}</span>
        <ul className="inline">
          {dated.map((d, i) => (
            <li key={d.id} data-testid="plan-due-line" data-overdue={d.rel.overdue ? 'true' : undefined} className="inline">
              {/* A title and its date stay on one line together unless the title alone is wider than the line. */}
              <span className="inline-block max-w-full">
                <span className="text-foreground/90">{d.title}</span>
                <span className={dateTone(d.rel.overdue)}>{zh ? `（${d.rel.text}）` : ` (${d.rel.text})`}</span>
              </span>
              {i < dated.length - 1 && <span aria-hidden className="text-muted-foreground/60">{' · '}</span>}
            </li>
          ))}
        </ul>
        {allLink('-my-2 ml-3 align-baseline')}
      </div>
    );
  }

  if (variant === 'c') {
    // (c) A diary margin: the date words in a narrow right-aligned left column, titles beside them,
    // "all" under the titles. The dates replace the thumbtack in the margin.
    return (
      <div data-testid="plan-shortcuts" data-layout="c" className="px-1 pb-1 pt-1 font-handwriting text-subhead">
        <ul className="grid grid-cols-[minmax(2.75rem,auto)_minmax(0,1fr)] gap-x-3 leading-snug">
          {dated.map(d => (
            <li key={d.id} data-testid="plan-due-line" data-overdue={d.rel.overdue ? 'true' : undefined} className="col-span-2 grid grid-cols-subgrid items-baseline">
              <span className={cn('text-right text-footnote', dateTone(d.rel.overdue))}>{d.rel.text}</span>
              <span className="min-w-0 break-words text-foreground/90">{d.title}</span>
            </li>
          ))}
          {onViewDues && <li className="col-start-2">{allLink('-mb-2 -mt-1.5 -ml-0.5 px-0.5')}</li>}
        </ul>
      </div>
    );
  }

  // (a) Title left, one date word right-aligned in a muted column; "all" a quiet line below.
  return (
    <div data-testid="plan-shortcuts" data-layout="a" className="px-2 pb-1 pt-1 font-handwriting text-subhead">
      <ul className="grid grid-cols-[minmax(0,auto)_auto] justify-start gap-x-6 leading-snug">
        {dated.map(d => (
          <li key={d.id} data-testid="plan-due-line" data-overdue={d.rel.overdue ? 'true' : undefined} className="col-span-2 grid grid-cols-subgrid items-baseline">
            <span className="min-w-0 break-words text-foreground/90">{d.title}</span>
            <span className={cn('text-right', dateTone(d.rel.overdue))}>{d.rel.text}</span>
          </li>
        ))}
      </ul>
      {allLink('-mb-2 -mt-1.5 -ml-0.5 px-0.5')}
    </div>
  );
}
