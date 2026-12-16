import { format } from 'date-fns';
import { DoodleCircle } from '@/components/DoodleCircle';
import { CategoryDoodle } from '@/components/doodles/CategoryDoodle';
import { StorageImage } from '@/components/StorageImage';
import { cn } from '@/lib/utils';
import { printTilt } from '@/components/Calendar/dayBlob';

interface MonthDayCellProps {
  day: Date;
  /** Days outside the shown month stay blank and load nothing. */
  inMonth: boolean;
  isToday: boolean;
  isSelected: boolean;
  /** The day's cover photo (a storage path or URL already on the moments), if any. */
  photo: string | null;
  /** Further photos on the day beyond the cover; shown as "+n". */
  morePhotos?: number;
  /** How many things the day holds. */
  count: number;
  /** The day's top category words (up to 3), drawn as small doodles when there is no photo. */
  categories?: string[];
  onSelect: () => void;
  onOpenDay: () => void;
}

/**
 * One day of the month wall, always the same shape: the date numeral top-left,
 * then at most one thing in the lower right. A day with a photo pins it as a
 * small tilted print; a day with entries but no photo shows its top categories
 * as tiny ink doodles; an empty day is just its number. Today wears a hand-drawn
 * ring in the accent; the picked day gets a soft accent tint.
 */
export function MonthDayCell({ day, inMonth, isToday, isSelected, photo, morePhotos = 0, count, categories = [], onSelect, onOpenDay }: MonthDayCellProps) {
  const dateNum = day.getDate();
  const kind = photo ? 'photo' : count > 0 ? 'marks' : 'empty';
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
      data-selected={isSelected ? 'true' : undefined}
      className={cn(
        'group relative flex min-h-[3.75rem] w-full flex-col items-start justify-start rounded-lg p-1 text-left transition-colors active:scale-[0.97] motion-reduce:transition-none lg:min-h-0 lg:p-1.5',
        isSelected ? 'bg-primary/10' : 'hover:bg-secondary/40',
        !inMonth && 'pointer-events-none opacity-0',
      )}
    >
      <span
        className={cn(
          'relative inline-flex h-6 min-w-6 items-center justify-center px-0.5 text-subhead leading-none tabular-nums',
          isToday || isSelected ? 'font-semibold text-foreground' : 'text-foreground/70',
        )}
      >
        {dateNum}
        {inMonth && isToday && <DoodleCircle variant={dateNum} animate={false} strokeWidth={1.6} />}
      </span>
      {inMonth && kind === 'photo' && photo && (
        <>
          <span
            data-testid="month-day-photo"
            style={{ transform: `rotate(${printTilt(dateNum)}deg)` }}
            className="absolute bottom-1.5 right-1.5 block h-[50%] max-h-[5.5rem] max-w-[calc(100%-1.25rem)] lg:h-[62%] aspect-[5/6] overflow-hidden rounded-[2px] border-[3px] border-b-[7px] border-white bg-white shadow-sm ring-1 ring-black/5"
          >
            <StorageImage src={photo} alt="" draggable={false} loading="lazy" className="block h-full w-full object-cover" />
          </span>
          {morePhotos > 0 && (
            <span data-testid="month-day-more" className="absolute bottom-1 left-1.5 text-caption2 leading-none tabular-nums text-muted-foreground lg:bottom-2">
              +{morePhotos}
            </span>
          )}
        </>
      )}
      {inMonth && kind === 'marks' && (
        <span data-testid="month-day-marks" className="absolute bottom-1.5 left-1.5 flex max-w-[calc(100%-0.75rem)] items-center gap-0.5 text-muted-foreground lg:bottom-2 lg:left-2 lg:gap-1">
          {(categories.length > 0 ? categories : ['']).map((c, i) => (
            <CategoryDoodle key={`${c}-${i}`} category={c} size={20} className="h-4 w-4 lg:h-5 lg:w-5" decorative strokeWidth={1.5} testId="month-day-doodle" />
          ))}
        </span>
      )}
    </button>
  );
}
