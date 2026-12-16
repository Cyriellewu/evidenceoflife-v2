import { format } from 'date-fns';
import { DoodleCircle, DoodleUnderline } from '@/components/DoodleCircle';
import { CategoryDoodle } from '@/components/doodles/CategoryDoodle';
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
  /** The day's cover photo (a storage path or URL already on the moments), if any. */
  photo: string | null;
  /** Further photos on the day beyond the cover; shown as "+n". */
  morePhotos?: number;
  /** How many things the day holds. */
  count: number;
  /** An open deadline falls on this (today or later) day. */
  hasDue?: boolean;
  /** The day's top category words, most frequent first; only the first is drawn, as one mark, when there is no photo. */
  categories?: string[];
  onSelect: () => void;
  onOpenDay: () => void;
}

/**
 * One day of the month wall, always the same shape: the date numeral on top,
 * then at most one mark centred under it. A day with a photo pins a small
 * rounded print with a tiny "+n" on its corner; a day with entries but no photo
 * shows its dominant activity as one hand-drawn doodle (a plain dot for an
 * unknown activity) in that activity's colour; an empty day is just its number.
 * The picked day is circled in the accent like a date marked with a pen; today,
 * when not picked, gets a short accent underline. A day with an open deadline (today or
 * later) carries a tiny hand-drawn flag in its top-right corner, clear of the date, the photo and the circle.
 */
export function MonthDayCell({ day, inMonth, isToday, isSelected, photo, morePhotos = 0, count, hasDue = false, categories = [], onSelect, onOpenDay }: MonthDayCellProps) {
  const dateNum = day.getDate();
  const kind = photo ? 'photo' : count > 0 ? 'marks' : 'empty';
  const top = (categories[0] ?? '').trim().toLowerCase();
  const known = isDoodleCategory(top);
  const markColor = known ? TAG_CATEGORY_COLORS[top] : 'hsl(var(--primary))';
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
      data-due={inMonth && hasDue ? 'true' : undefined}
      className={cn(
        'group relative flex min-h-[3.75rem] w-full flex-col items-center justify-start rounded-lg p-1 text-center transition-colors active:scale-[0.97] motion-reduce:transition-none lg:min-h-0 lg:p-1.5',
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
        {inMonth && isSelected && <DoodleCircle variant={dateNum} animate={false} strokeWidth={1.6} />}
        {inMonth && isToday && !isSelected && <DoodleUnderline variant={dateNum} animate={false} strokeWidth={1.6} />}
      </span>
      {inMonth && hasDue && (
        <DoodleFlag className="absolute right-0.5 top-0.5 h-2.5 w-2.5 text-foreground/70 lg:right-1.5 lg:top-1.5" />
      )}
      {inMonth && kind === 'photo' && photo && (
        <span className="relative mt-1 block h-[1.9rem] w-[1.9rem] lg:mt-1.5 lg:h-10 lg:w-10">
          <span
            data-testid="month-day-photo"
            style={{ transform: `rotate(${printTilt(dateNum)}deg)` }}
            className="block h-full w-full overflow-hidden rounded-md border border-border/60 bg-secondary"
          >
            <StorageImage src={photo} alt="" draggable={false} loading="lazy" className="block h-full w-full object-cover" />
          </span>
          {morePhotos > 0 && (
            <span data-testid="month-day-more" className="absolute bottom-0 -right-0.5 rounded-sm bg-background/80 px-0.5 text-caption2 leading-none tabular-nums text-muted-foreground">
              {morePhotos > 9 ? '9+' : `+${morePhotos}`}
            </span>
          )}
        </span>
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
