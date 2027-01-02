import { format, getDaysInMonth } from 'date-fns';
import { cn } from '@/lib/utils';

/** The month to show: this month if anything is recorded in it, else the month of the latest recorded day. */
export function monthStripAnchor(recordedDays: ReadonlySet<string>, now: Date): Date | null {
  const thisMonth = format(now, 'yyyy-MM');
  let latest = '';
  for (const day of recordedDays) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    if (day.startsWith(thisMonth)) return now;
    if (day > latest && day <= format(now, 'yyyy-MM-dd')) latest = day;
  }
  if (!latest) return null;
  const [y, m] = latest.split('-').map(Number);
  return new Date(y, m - 1, 1);
}

/**
 * Me's glimpse of a month (owner, 2027-01: the page "stopped at the top" and
 * felt bare). One small ink dot per day: filled where something was recorded,
 * a ring on today, the same faint dot for every other day. No per-day numbers
 * and nothing about days without a record (no "out of"). It shows this month,
 * or the latest month with a record when this one is still empty, and hides
 * for a brand-new account. Reads the same recorded-days set as the line under
 * the name, so it adds no query.
 */
export function MonthStrip({ recordedDays, lang, now = new Date() }: {
  recordedDays: ReadonlySet<string>;
  lang: string;
  now?: Date;
}) {
  const anchor = monthStripAnchor(recordedDays, now);
  if (!anchor) return null;
  const zh = lang === 'zh';
  const isThisMonth = format(anchor, 'yyyy-MM') === format(now, 'yyyy-MM');
  const sameYear = anchor.getFullYear() === now.getFullYear();
  const total = getDaysInMonth(anchor);
  const prefix = format(anchor, 'yyyy-MM-');
  const days = Array.from({ length: total }, (_, i) => {
    const d = i + 1;
    return { d, recorded: recordedDays.has(`${prefix}${String(d).padStart(2, '0')}`) };
  });
  const count = days.filter(x => x.recorded).length;
  const m = anchor.getMonth() + 1;
  const month = zh
    ? (sameYear ? `${m}月` : `${anchor.getFullYear()}年${m}月`)
    : format(anchor, sameYear ? 'MMMM' : 'MMMM yyyy');
  const countLabel = zh ? `${count} 天` : `${count} ${count === 1 ? 'day' : 'days'}`;

  return (
    <section data-testid="profile-month" className="min-w-0 max-w-md px-1">
      <div className="mb-3 flex items-baseline gap-3">
        <h2 className="font-handwriting text-title3 text-foreground">{month}</h2>
        <span className="font-handwriting text-subhead text-muted-foreground">{countLabel}</span>
      </div>
      <div
        role="img"
        aria-label={zh ? `${month}：记录了 ${count} 天` : `${month}: ${countLabel} recorded`}
        className="flex items-center justify-between gap-px"
      >
        {days.map(({ d, recorded }) => {
          const today = isThisMonth && d === now.getDate();
          return (
            <span key={d} aria-hidden="true" data-testid={recorded ? 'profile-month-day-recorded' : undefined} className="flex h-4 w-2.5 items-center justify-center">
              <span
                className={cn(
                  'block rounded-full',
                  recorded ? 'h-2 w-2 bg-primary' : today ? 'h-2 w-2 border border-foreground/60' : 'h-1 w-1 bg-foreground/20',
                  recorded && today && 'ring-1 ring-foreground/60 ring-offset-1 ring-offset-background',
                )}
              />
            </span>
          );
        })}
      </div>
      <div aria-hidden="true" className="mt-1 flex justify-between font-handwriting text-caption2 text-muted-foreground">
        <span>1</span>
        <span>{total}</span>
      </div>
    </section>
  );
}
