import { format } from 'date-fns';
import { StorageImage } from '@/components/StorageImage';
import { DoodleFlag } from '@/components/doodles/DoodleFlag';
import { cn } from '@/lib/utils';
import { TAG_CATEGORY_COLORS } from '@/lib/autoTag';
import { isDoodleCategory } from '@/components/doodles/CategoryDoodle';
import { printTilt } from '@/components/Calendar/dayBlob';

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
}

/** Where each print of a stack sits (left / bottom in % of the stack box) and its tilt, front print last. */
const STACK_LAYOUT: Record<number, { x: number; r: number }[]> = {
  1: [{ x: 9, r: 0 }],
  2: [{ x: 16, r: 6 }, { x: 2, r: 0 }],
  3: [{ x: 18, r: 7 }, { x: 9, r: -5 }, { x: 0, r: 0 }],
};

/** Sunday or Saturday: Apple greys the weekend numbers. */
const isWeekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;

/**
 * One day of the month wall: Apple Calendar's month cell in the journal palette. The
 * number is the only type: footnote, semibold, tabular; weekends muted. Today is
 * accent ink, a filled accent circle when picked; any other picked day is a filled
 * ink circle. A hairline sits on top of every in-month cell so weeks read as rows.
 * Photos keep the same stack size, under the number; entries are a short colour bar.
 */
export function MonthDayCell({ day, inMonth, isToday, isSelected, photos, count, hasDue = false, categories = [], onSelect, onOpenDay }: MonthDayCellProps) {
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
