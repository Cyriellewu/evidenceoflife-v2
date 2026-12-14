import { format } from 'date-fns';
import { DoodleBlob, DoodleCircle, DoodleNode, blobLevel } from '@/components/DoodleCircle';
import { StorageImage } from '@/components/StorageImage';
import { cn } from '@/lib/utils';

interface MonthDayCellProps {
  day: Date;
  /** Days outside the shown month stay blank and load nothing. */
  inMonth: boolean;
  isToday: boolean;
  isSelected: boolean;
  /** The day's cover photo (a storage path or URL already on the moments), if any. */
  photo: string | null;
  /** How many things the day holds, and the colour of the biggest category. */
  count: number;
  color: string;
  onSelect: () => void;
  onOpenDay: () => void;
}

/**
 * One day of the month wall. A day with a photo shows it as a small cropped
 * print; a day with entries but no photo gets a felt-pen colour patch in its
 * main category colour and a small doodle; an empty day is just its number.
 * Today and the picked day are circled by hand. The number sits on top.
 */
export function MonthDayCell({ day, inMonth, isToday, isSelected, photo, count, color, onSelect, onOpenDay }: MonthDayCellProps) {
  const dateNum = day.getDate();
  const hasEntries = count > 0;
  const kind = photo ? 'photo' : hasEntries ? 'patch' : 'empty';
  const circled = isToday || isSelected;
  return (
    <button
      type="button"
      onClick={onSelect}
      onDoubleClick={onOpenDay}
      disabled={!inMonth}
      aria-current={isToday ? 'date' : undefined}
      aria-pressed={isSelected}
      data-testid="month-day-cell"
      data-date={format(day, 'yyyy-MM-dd')}
      data-kind={inMonth ? kind : 'blank'}
      className={cn(
        'group relative block min-h-[3.75rem] w-full p-[1.5px] text-left transition-transform active:scale-[0.97] motion-reduce:transition-none lg:min-h-0 lg:p-1',
        !inMonth && 'pointer-events-none opacity-0',
      )}
    >
      <span className="relative block h-full w-full">
        {inMonth && kind === 'photo' && photo && (
          <span data-testid="month-day-photo" className="absolute inset-0 overflow-hidden rounded-lg border border-border/40 bg-muted/20">
            <StorageImage src={photo} alt="" draggable={false} loading="lazy" className="block h-full w-full object-cover" />
            <span aria-hidden className="absolute inset-x-0 top-0 h-7 bg-gradient-to-b from-background/60 to-transparent" />
          </span>
        )}
        {inMonth && kind === 'patch' && (
          <span data-testid="month-day-patch" className="absolute inset-0">
            <DoodleBlob variant={dateNum} level={Math.max(2, blobLevel(count)) as 2 | 3 | 4} color={color} stretch className="inset-[1px]" />
            <span className="absolute bottom-1 right-1.5 h-3 w-3 opacity-90">
              <DoodleNode color={color} variant={dateNum} className="h-3 w-3" />
            </span>
          </span>
        )}
        <span
          className={cn(
            'relative z-10 ml-1 mt-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full px-0.5 text-footnote leading-none tabular-nums',
            circled || kind !== 'empty' ? 'font-semibold text-foreground' : 'text-foreground/65',
            kind === 'photo' && 'bg-background/55',
            kind === 'empty' && day.getDay() === 0 && !circled && 'text-destructive/70',
          )}
        >
          {dateNum}
          {inMonth && circled && (
            <DoodleCircle
              variant={dateNum}
              animate={false}
              strokeWidth={isToday ? 2 : 1.6}
              color={isToday ? undefined : 'hsl(var(--foreground) / 0.8)'}
            />
          )}
        </span>
      </span>
    </button>
  );
}
