import { format } from 'date-fns';
import { DoodleCircle, DoodleUnderline } from '@/components/DoodleCircle';
import { CategoryDoodle } from '@/components/doodles/CategoryDoodle';
import { StorageImage } from '@/components/StorageImage';
import { DoodleFlag } from '@/components/doodles/DoodleFlag';
import { cn } from '@/lib/utils';
import { TAG_CATEGORY_COLORS } from '@/lib/autoTag';
import { isDoodleCategory } from '@/components/doodles/CategoryDoodle';
import { printTilt } from '@/components/Calendar/dayBlob';
import type { CalendarType } from '@/lib/calendarType';

interface MonthDayCellProps {
  day: Date;
  /** Days outside the shown month stay blank and load nothing. */
  inMonth: boolean;
  isToday: boolean;
  isSelected: boolean;
  /** The day's photos for its stack, cover first, at most three (paths already on the moments). */
  photos: string[];
  /** How many things the day holds. */
  count: number;
  /** An open deadline falls on this (today or later) day. */
  hasDue?: boolean;
  /** The day's top category words, most frequent first. */
  categories?: string[];
  onSelect: () => void;
  onOpenDay: () => void;
  /**
   * `?calType` look. `classic` (the default here) is the journal wall as it was;
   * `compact` keeps its marks on smaller numbers; `quiet` is Apple-like: a small
   * bold number (today in the accent, the picked day a filled circle), a hairline
   * above the week, the photo stack under the number, a short colour bar for entries.
   */
  look?: CalendarType;
}

/** A loose hand-drawn loop around a square print, the same pen as the date circle. viewBox 40x40. */
const LOOP_PATHS = [
  'M8 4 C16 1.5 26 1.8 32 4 C38 7 38.5 14 38 21 C37.6 29 36 35 29 37.5 C22 39 13 38.6 8 36 C2.5 33 1.6 26 2 19 C2.4 11 4.5 5.5 11 3.2 C17 1.8 24 2 30 3.6',
  'M10 3 C18 1.4 27 2 33 5 C38.4 8.4 38.6 16 38.2 23 C37.8 30 35 36 28 38 C20 39.4 12 38.8 7 35.6 C2.2 32 1.8 24 2.2 17 C2.8 10 5.6 4.6 12 2.8 C19 1.6 26 2.4 31 4.4',
] as const;

function HandLoop({ variant }: { variant: number }) {
  return (
    <svg
      aria-hidden
      data-testid="month-day-loop"
      viewBox="0 0 40 40"
      fill="none"
      preserveAspectRatio="none"
      className="pointer-events-none absolute -inset-[4px] h-[calc(100%+8px)] w-[calc(100%+8px)] overflow-visible lg:-inset-[8px] lg:h-[calc(100%+16px)] lg:w-[calc(100%+16px)]"
    >
      <path d={LOOP_PATHS[variant % LOOP_PATHS.length]} stroke="hsl(var(--primary))" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Where each print of a stack sits (left / bottom in % of the stack box) and its tilt, front print last. */
const STACK_LAYOUT: Record<number, { x: number; r: number }[]> = {
  1: [{ x: 9, r: 0 }],
  2: [{ x: 16, r: 6 }, { x: 2, r: 0 }],
  3: [{ x: 18, r: 7 }, { x: 9, r: -5 }, { x: 0, r: 0 }],
};

/**
 * One day of the month wall. A day with photos is a small stack of up to three
 * real prints fanned on the diagonal, the cover in front with the date written
 * on its paper corner; the picked day is one hand-drawn loop round the whole
 * stack (date and photos circled together) and today, when not picked, gets a
 * short underline under it. The only number in a cell is the date: a photo
 * count beside it ("+4", "9+") read like a second date.
 *
 * A day without photos is the plain numeral (circled when picked, underlined
 * when today) and, if it holds entries, one activity doodle or dot in that
 * activity's colour; an empty day is just its number. An open deadline (today
 * or later) puts a tiny flag in the top-right corner.
 */
export function MonthDayCell(props: MonthDayCellProps) {
  return props.look === 'quiet' ? <QuietDayCell {...props} /> : <JournalDayCell {...props} />;
}

/** Sunday or Saturday: Apple greys the weekend numbers. */
const isWeekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;

/**
 * `?calType=quiet`: Apple Calendar's month cell in the journal palette. The
 * number is the only type: footnote, semibold, tabular; weekends muted. Today is
 * accent ink, a filled accent circle when picked; any other picked day is a filled
 * ink circle. A hairline sits on top of every in-month cell so weeks read as rows.
 * Photos keep the same stack size, under the number; entries are a short colour bar.
 */
function QuietDayCell({ day, inMonth, isToday, isSelected, photos, count, hasDue = false, categories = [], onSelect, onOpenDay }: MonthDayCellProps) {
  const dateNum = day.getDate();
  const stack = photos.filter(Boolean).slice(0, 3);
  const kind = stack.length > 0 ? 'photo' : count > 0 ? 'marks' : 'empty';
  const top = (categories[0] ?? '').trim().toLowerCase();
  const markColor = isDoodleCategory(top) ? TAG_CATEGORY_COLORS[top] : 'hsl(var(--primary))';
  const layout = STACK_LAYOUT[stack.length] ?? [];
  const order = stack.map((src, i) => ({ src, i })).reverse();

  return (
    <button
      type="button"
      onClick={onSelect}
      onDoubleClick={onOpenDay}
      disabled={!inMonth}
      aria-current={isToday ? 'date' : undefined}
      aria-pressed={isSelected}
      data-testid="month-day-cell"
      data-look="quiet"
      data-date={format(day, 'yyyy-MM-dd')}
      data-kind={inMonth ? kind : 'blank'}
      data-selected={isSelected ? 'true' : undefined}
      data-due={inMonth && hasDue ? 'true' : undefined}
      className={cn(
        'group relative flex min-h-[3.25rem] w-full flex-col items-center justify-start border-t border-border/50 px-0.5 pb-1 pt-1 text-center transition-colors active:opacity-70 motion-reduce:transition-none lg:min-h-0 lg:pt-1.5',
        !inMonth && 'pointer-events-none opacity-0',
      )}
    >
      <span
        data-testid="month-day-num"
        className={cn(
          'inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-footnote font-semibold leading-none tabular-nums',
          isSelected && isToday && 'bg-primary text-primary-foreground',
          isSelected && !isToday && 'bg-foreground text-background',
          !isSelected && isToday && 'text-primary',
          !isSelected && !isToday && (isWeekend(day) ? 'text-muted-foreground' : 'text-foreground'),
        )}
      >
        {dateNum}
      </span>
      {inMonth && kind === 'photo' && (
        <span data-testid="month-day-stack" className="relative mt-0.5 block h-[2.1rem] w-[2.1rem] lg:mt-1 lg:h-[4.5rem] lg:w-[4.5rem]">
          {order.map(({ src, i }, k) => {
            const front = i === 0;
            const pos = layout[k];
            const tilt = front ? printTilt(dateNum) : pos.r;
            return (
              <span
                key={src}
                data-testid={front ? 'month-day-photo' : undefined}
                style={{ left: `${pos.x}%`, bottom: `${pos.x}%`, transform: `rotate(${tilt}deg)` }}
                className="absolute h-[82%] w-[82%] rounded-[3px] bg-card p-[1.5px] shadow-sm ring-1 ring-foreground/15"
              >
                <span data-testid="month-day-print" className="relative block h-full w-full overflow-hidden rounded-[2px] bg-secondary">
                  <StorageImage src={src} alt="" draggable={false} loading="lazy" className="block h-full w-full object-cover" />
                </span>
              </span>
            );
          })}
        </span>
      )}
      {inMonth && hasDue && (
        <DoodleFlag className="absolute right-0.5 top-1 z-10 h-2.5 w-2.5 text-muted-foreground lg:right-1.5 lg:top-1.5" />
      )}
      {inMonth && kind === 'marks' && (
        <span data-testid="month-day-marks" className="mt-1 flex items-center justify-center">
          <span data-testid="month-day-bar" aria-hidden className="block h-[3px] w-4 rounded-full lg:w-6" style={{ backgroundColor: markColor }} />
        </span>
      )}
    </button>
  );
}

/** The journal wall (`classic`) and its smaller-type twin (`compact`). */
function JournalDayCell({ day, inMonth, isToday, isSelected, photos, count, hasDue = false, categories = [], onSelect, onOpenDay, look = 'classic' }: MonthDayCellProps) {
  const compact = look === 'compact';
  const dateNum = day.getDate();
  const stack = photos.filter(Boolean).slice(0, 3);
  const kind = stack.length > 0 ? 'photo' : count > 0 ? 'marks' : 'empty';
  const top = (categories[0] ?? '').trim().toLowerCase();
  const known = isDoodleCategory(top);
  const markColor = known ? TAG_CATEGORY_COLORS[top] : 'hsl(var(--primary))';
  const layout = STACK_LAYOUT[stack.length] ?? [];
  // Painted back to front: the cover (photos[0]) is the last, top print.
  const order = stack.map((src, i) => ({ src, i })).reverse();

  return (
    <button
      type="button"
      onClick={onSelect}
      onDoubleClick={onOpenDay}
      disabled={!inMonth}
      aria-current={isToday ? 'date' : undefined}
      aria-pressed={isSelected}
      data-testid="month-day-cell"
      data-look={look}
      data-date={format(day, 'yyyy-MM-dd')}
      data-kind={inMonth ? kind : 'blank'}
      data-selected={isSelected ? 'true' : undefined}
      data-due={inMonth && hasDue ? 'true' : undefined}
      className={cn(
        'group relative flex w-full',
        compact ? 'min-h-[2.75rem]' : 'min-h-[3.75rem]',
        'flex-col items-center justify-start rounded-lg p-1 text-center transition-colors active:scale-[0.97] motion-reduce:transition-none lg:min-h-0 lg:p-1.5',
        !inMonth && 'pointer-events-none opacity-0',
      )}
    >
      {inMonth && kind === 'photo' ? (
        <span data-testid="month-day-stack" className="relative mt-1 block h-[2.1rem] w-[2.1rem] lg:mt-1 lg:h-[4.5rem] lg:w-[4.5rem]">
          {order.map(({ src, i }, k) => {
            const front = i === 0;
            const pos = layout[k];
            const tilt = front ? printTilt(dateNum) : pos.r;
            return (
              <span
                key={src}
                data-testid={front ? 'month-day-photo' : undefined}
                style={{ left: `${pos.x}%`, bottom: `${pos.x}%`, transform: `rotate(${tilt}deg)` }}
                className="absolute h-[82%] w-[82%] rounded-[3px] bg-card p-[1.5px] shadow-sm ring-1 ring-foreground/15"
              >
                <span data-testid="month-day-print" className="relative block h-full w-full overflow-hidden rounded-[2px] bg-secondary">
                  <StorageImage src={src} alt="" draggable={false} loading="lazy" className="block h-full w-full object-cover" />
                  {front && (
                    <span
                      data-testid="month-day-num"
                      className={cn(
                        'absolute left-0 top-0 rounded-br-[5px] bg-background/90 px-[3px] text-caption leading-tight tabular-nums lg:px-1 lg:text-subhead',
                        isToday || isSelected ? 'font-semibold text-foreground' : 'text-foreground/80',
                      )}
                    >
                      {dateNum}
                    </span>
                  )}
                </span>
              </span>
            );
          })}
          {isSelected && <HandLoop variant={dateNum} />}
          {isToday && !isSelected && <DoodleUnderline variant={dateNum} animate={false} strokeWidth={1.6} className="-bottom-2" />}
        </span>
      ) : (
        <span
          className={cn(
            'relative inline-flex h-6 min-w-6 items-center justify-center px-0.5 leading-none tabular-nums',
            compact ? 'text-footnote' : 'text-subhead',
            isToday || isSelected ? 'font-semibold text-foreground' : 'text-foreground/70',
          )}
        >
          {dateNum}
          {inMonth && isSelected && <DoodleCircle variant={dateNum} animate={false} strokeWidth={1.6} />}
          {inMonth && isToday && !isSelected && <DoodleUnderline variant={dateNum} animate={false} strokeWidth={1.6} />}
        </span>
      )}
      {inMonth && hasDue && (
        <DoodleFlag className="absolute right-0.5 top-0.5 z-10 h-2.5 w-2.5 text-foreground/70 lg:right-1.5 lg:top-1.5" />
      )}
      {inMonth && kind === 'marks' && (
        <span data-testid="month-day-marks" className="mt-1.5 flex items-center justify-center lg:mt-2">
          {known ? (
            <CategoryDoodle category={top} size={20} className="h-4 w-4 lg:h-5 lg:w-5" decorative strokeWidth={1.6} style={{ color: markColor }} testId="month-day-doodle" />
          ) : (
            <span data-testid="month-day-dot" aria-hidden className="block h-2 w-2 rounded-full" style={{ backgroundColor: markColor }} />
          )}
        </span>
      )}
    </button>
  );
}
