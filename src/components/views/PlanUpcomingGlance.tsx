// TEMPORARY: three looks for "the next deadlines are visible on Plan without a tap".
// Picked with ?upcoming=a|b|c (src/lib/upcomingGlance.ts). Delete the losers and the switch once chosen.
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { DoodleBowl, DoodlePin } from '@/components/DoodleIcons';
import { WashiTape } from '@/components/views/today/RecapScrapbook';
import { relativeDue, type GlanceDue, type UpcomingVariant } from '@/lib/upcomingGlance';

interface Props {
  variant: UpcomingVariant;
  items: GlanceDue[];
  now: Date;
  lang: string;
  upcomingLabel: string;
  foodLabel: string;
  onViewDues?: () => void;
  onOpenFood?: () => void;
}

/** A hand-drawn "›": two uneven strokes, not a font glyph. */
function Chevron({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 8 12" width={8} height={12} fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M1.6 1.4 C3.4 3.4 5.4 5 6.4 6.1 C5.2 7.5 3.2 9.4 1.8 10.7" />
    </svg>
  );
}

/** Tiny pennant on a stick, drawn with an uneven hand. */
export function DoodleFlag({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 12 14" width={11} height={13} fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M2.6 12.8 C2.5 9.4 2.7 5.6 2.6 1.4" />
      <path d="M2.8 1.8 C5.4 1 8 2.9 10.4 2.3 C9.5 3.6 9.3 4.6 10.2 6 C7.6 6.7 5.2 5.1 2.9 6" fill="currentColor" fillOpacity={0.25} />
    </svg>
  );
}

function DueLine({ due, now, lang, short = false }: { due: GlanceDue; now: Date; lang: string; short?: boolean }) {
  const rel = relativeDue(due.due_date, now, lang, short);
  return (
    <li className="flex min-w-0 items-baseline gap-1.5 leading-snug">
      <span className="min-w-0 truncate text-foreground/90">{due.title}</span>
      <span className="shrink-0 text-muted-foreground/60">·</span>
      <span className={cn('shrink-0', rel.overdue ? 'text-destructive/80' : 'text-muted-foreground')}>{rel.text}</span>
    </li>
  );
}

function AllLink({ lang, label, onClick, className }: { lang: string; label: string; onClick?: () => void; className?: string }) {
  if (!onClick) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={cn('inline-flex min-h-9 shrink-0 items-center gap-1 px-1.5 font-handwriting text-footnote text-muted-foreground transition-colors hover:text-foreground', className)}
    >
      <span>{lang === 'zh' ? '全部' : 'all'}</span>
      <Chevron />
    </button>
  );
}

function FoodLink({ label, onClick, children, className }: { label: string; onClick?: () => void; children: ReactNode; className?: string }) {
  if (!onClick) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={cn('inline-flex min-h-9 items-center gap-1.5 font-handwriting text-muted-foreground transition-colors hover:text-foreground', className)}
    >
      {children}
    </button>
  );
}

export function PlanUpcomingGlance({ variant, items, now, lang, upcomingLabel, foodLabel, onViewDues, onOpenFood }: Props) {
  const zh = lang === 'zh';
  const empty = items.length === 0;
  const emptyText = zh ? '近期没有截止' : 'nothing due soon';
  const foodText = zh ? `${foodLabel}？` : `${foodLabel.toLowerCase()}?`;

  if (variant === 'b') {
    return (
      <div data-testid="plan-shortcuts" className="px-1 pb-2 pt-3">
        <div className="note-tone note-cream relative -rotate-1 rounded-[3px] border border-[color:var(--note-line)] bg-[color:var(--note-surface)] px-3 pb-2 pt-3.5 font-handwriting text-subhead text-[color:var(--note-ink)] shadow-sm motion-reduce:rotate-0">
          <WashiTape corner="left" tilt={-3} />
          {empty ? (
            <p className="py-1 text-muted-foreground">{emptyText}</p>
          ) : (
            <ul className="space-y-0.5">
              {items.map(d => <DueLine key={d.id} due={d} now={now} lang={lang} />)}
            </ul>
          )}
          <div className="-mb-1 mt-0.5 flex justify-start">
            <AllLink lang={lang} label={upcomingLabel} onClick={onViewDues} className="-ml-1.5" />
          </div>
        </div>
        {onOpenFood && (
          <div className="-mt-7 flex justify-end pr-3">
            <FoodLink
              label={foodLabel}
              onClick={onOpenFood}
              className="note-tone note-sage relative z-10 gap-1.5 rounded-[3px] border border-[color:var(--note-line)] bg-[color:var(--note-surface)] px-2.5 text-footnote text-[color:var(--note-ink)] shadow-sm rotate-2 motion-reduce:rotate-0 hover:text-[color:var(--note-ink)]"
            >
              <DoodleBowl size={20} strokeWidth={1.8} />
              <span>{foodText}</span>
            </FoodLink>
          </div>
        )}
      </div>
    );
  }

  if (variant === 'c') {
    const next = items[0];
    const rel = next ? relativeDue(next.due_date, now, lang, true) : null;
    return (
      <div data-testid="plan-shortcuts" className="flex items-center gap-1 px-2 pb-1 pt-1 font-handwriting text-subhead">
        {next && rel ? (
          <p className="flex min-w-0 flex-1 items-baseline gap-1 text-foreground/90">
            <span className="shrink-0 text-muted-foreground">{zh ? '下一个：' : 'next:'}</span>
            <span className="min-w-0 truncate">{next.title},</span>
            <span className={cn('shrink-0', rel.overdue ? 'text-destructive/80' : 'text-muted-foreground')}>{rel.text}</span>
          </p>
        ) : (
          <p className="min-w-0 flex-1 truncate text-muted-foreground">{emptyText}</p>
        )}
        <AllLink lang={lang} label={upcomingLabel} onClick={onViewDues} />
        <FoodLink label={foodLabel} onClick={onOpenFood} className="h-9 w-9 justify-center text-muted-foreground">
          <DoodleBowl size={22} strokeWidth={1.8} />
        </FoodLink>
      </div>
    );
  }

  // A: margin note, written straight on the page.
  return (
    <div data-testid="plan-shortcuts" className="px-1 pb-1 pt-1 font-handwriting text-subhead">
      <div className="flex items-start gap-2">
        <DoodlePin size={18} strokeWidth={1.85} className="mt-1 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0 flex-1">
          {empty ? (
            <p className="leading-snug text-muted-foreground">{emptyText}</p>
          ) : (
            <ul>
              {items.map(d => <DueLine key={d.id} due={d} now={now} lang={lang} />)}
            </ul>
          )}
        </div>
        <AllLink lang={lang} label={upcomingLabel} onClick={onViewDues} className="-mt-0.5" />
      </div>
      <div className="-mt-1 flex justify-end">
        <FoodLink label={foodLabel} onClick={onOpenFood} className="text-footnote">
          <DoodleBowl size={18} strokeWidth={1.8} />
          <span>{foodText}</span>
        </FoodLink>
      </div>
    </div>
  );
}
