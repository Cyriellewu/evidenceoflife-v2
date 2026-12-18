import { format } from 'date-fns';
import { DoodleCircle, DoodleUnderline } from '@/components/DoodleCircle';
import { CategoryDoodle } from '@/components/doodles/CategoryDoodle';
import { StorageImage } from '@/components/StorageImage';
import { DoodleFlag } from '@/components/doodles/DoodleFlag';
import { cn } from '@/lib/utils';
import { TAG_CATEGORY_COLORS } from '@/lib/autoTag';
import { isDoodleCategory } from '@/components/doodles/CategoryDoodle';
import { printTilt } from '@/components/Calendar/dayBlob';
import type { MonthStyle } from '@/lib/monthStyle';

interface MonthDayCellProps {
  day: Date;
  /** Days outside the shown month stay blank and load nothing. */
  inMonth: boolean;
  isToday: boolean;
  isSelected: boolean;
  /** The day's cover photo (a storage path or URL already on the moments), if any. */
  photo: string | null;
  /** Further photos on the day beyond the cover. Never written as a number (it read like a date). */
  morePhotos?: number;
  /** How many things the day holds. */
  count: number;
  /** An open deadline falls on this (today or later) day. */
  hasDue?: boolean;
  /** The day's top category words, most frequent first. */
  categories?: string[];
  /** Which photo look (`?monthStyle=`): a = photo tile, b = print stack, c = ink marks. */
  look?: MonthStyle;
  onSelect: () => void;
  onOpenDay: () => void;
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
      className="pointer-events-none absolute -inset-[5px] h-[calc(100%+10px)] w-[calc(100%+10px)] overflow-visible lg:-inset-[10px] lg:h-[calc(100%+20px)] lg:w-[calc(100%+20px)]"
    >
      <path d={LOOP_PATHS[variant % LOOP_PATHS.length]} stroke="hsl(var(--primary))" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** A small filled ink blot, not a perfect dot. viewBox 10x10. */
const DOT_PATHS = [
  'M5 1.2 C7.6 1 9.2 3 8.9 5.4 C8.6 7.8 6.6 9 4.6 8.8 C2.4 8.6 1 6.8 1.2 4.6 C1.4 2.6 2.8 1.3 5 1.2 Z',
  'M4.6 1.3 C7 0.9 9 2.6 8.8 5 C8.7 7.4 7 8.9 4.9 8.8 C2.8 8.7 1.1 7.2 1.2 5 C1.3 2.9 2.6 1.6 4.6 1.3 Z',
] as const;

function InkDot({ color, variant }: { color: string; variant: number }) {
  return (
    <svg data-testid="month-day-dot" aria-hidden viewBox="0 0 10 10" className="h-[7px] w-[7px] lg:h-2 lg:w-2" style={{ color }}>
      <path d={DOT_PATHS[variant % DOT_PATHS.length]} fill="currentColor" />
    </svg>
  );
}

/** A tiny hand-inked print (frame, hill, sun): "this day has photos" without showing them. viewBox 16x14. */
function PhotoMark() {
  return (
    <svg data-testid="month-day-photo-mark" aria-hidden viewBox="0 0 16 14" fill="none" className="h-3 w-3.5 text-primary lg:h-3.5 lg:w-4">
      <path d="M1.6 2 C5.5 1.5 10.5 1.7 14.4 1.6 C14.6 5.2 14.5 8.8 14.3 12.3 C10.2 12.6 5.6 12.5 1.7 12.3 C1.4 8.8 1.5 5.4 1.6 2" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />
      <path d="M2.4 10.8 C4.2 8.4 5.6 7.2 7 8.6 C8.2 9.8 9.4 7.6 10.6 6.6 C11.8 5.8 12.8 7.4 13.6 8.6" stroke="currentColor" strokeWidth={1.1} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="10.6" cy="4.4" r="1.1" fill="currentColor" />
    </svg>
  );
}

const PRINT_BACKS = [
  { transform: 'translate(3px, 1px) rotate(7deg)' },
  { transform: 'translate(-3px, 2px) rotate(-6deg)' },
] as const;

/**
 * One day of the month wall. The date numeral sits on top; the day's photos
 * follow the chosen look (`?monthStyle=`):
 *
 * - **a** (default) the photo is the day: the cover fills a small tilted print,
 *   the date is written on a paper corner of it, more photos peek out as one or
 *   two print edges behind, and the picked day is one hand-drawn loop around the
 *   whole print (date and photo circled together).
 * - **b** a stack of up to three tiny prints under the circled date, one per
 *   photo; only the front print loads an image.
 * - **c** ink only: hand-drawn dots in the day's activity colours (up to three)
 *   and a small inked print mark on a photo day. Photos stay on the day page.
 *
 * In every look the only number in a cell is the date: the old "+9" badge read
 * like a second date. A day with entries but no photo (a and b) shows one
 * activity doodle or dot; an empty day is just its number. A picked day without
 * a photo tile is circled like a date marked with a pen; today, when not picked,
 * gets a short accent underline. An open deadline (today or later) puts a tiny
 * flag in the top-right corner.
 */
export function MonthDayCell({ day, inMonth, isToday, isSelected, photo, morePhotos = 0, count, hasDue = false, categories = [], look = 'a', onSelect, onOpenDay }: MonthDayCellProps) {
  const dateNum = day.getDate();
  const kind = photo ? 'photo' : count > 0 ? 'marks' : 'empty';
  const photoCount = photo ? 1 + Math.max(0, morePhotos) : 0;
  const top = (categories[0] ?? '').trim().toLowerCase();
  const known = isDoodleCategory(top);
  const markColor = known ? TAG_CATEGORY_COLORS[top] : 'hsl(var(--primary))';
  const tile = inMonth && look === 'a' && kind === 'photo' && photo;

  const numeral = (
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
  );

  const singleMark = (
    <span data-testid="month-day-marks" className="mt-1.5 flex items-center justify-center lg:mt-2">
      {known ? (
        <CategoryDoodle category={top} size={20} className="h-4 w-4 lg:h-5 lg:w-5" decorative strokeWidth={1.6} style={{ color: markColor }} testId="month-day-doodle" />
      ) : (
        <span data-testid="month-day-dot" aria-hidden className="block h-2 w-2 rounded-full" style={{ backgroundColor: markColor }} />
      )}
    </span>
  );

  const inkMarks = () => {
    const cats = categories.slice(0, 3).map(c => c.trim().toLowerCase());
    const colors = cats.length > 0
      ? cats.map(c => (isDoodleCategory(c) ? TAG_CATEGORY_COLORS[c] : 'hsl(var(--primary))'))
      : count > 0 ? ['hsl(var(--primary))'] : [];
    return (
      <span data-testid="month-day-marks" className="mt-1.5 flex items-center justify-center gap-[3px] lg:mt-2 lg:gap-1">
        {kind === 'photo' && <PhotoMark />}
        {colors.map((c, i) => <InkDot key={i} color={c} variant={dateNum + i} />)}
      </span>
    );
  };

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
      data-look={look}
      data-selected={isSelected ? 'true' : undefined}
      data-due={inMonth && hasDue ? 'true' : undefined}
      className={cn(
        'group relative flex min-h-[3.75rem] w-full flex-col items-center justify-start rounded-lg p-1 text-center transition-colors active:scale-[0.97] motion-reduce:transition-none lg:min-h-0 lg:p-1.5',
        !inMonth && 'pointer-events-none opacity-0',
      )}
    >
      {tile ? (
        <span
          data-testid="month-day-photo"
          style={{ transform: `rotate(${printTilt(dateNum)}deg)` }}
          className="relative mt-1 block h-[2rem] w-[2rem] lg:mt-1 lg:h-[4.25rem] lg:w-[4.25rem]"
        >
          {PRINT_BACKS.slice(0, Math.min(2, photoCount - 1)).map((s, i) => (
            <span key={i} data-testid="month-day-edge" aria-hidden style={s} className="absolute inset-0 rounded-[3px] bg-card shadow-sm ring-1 ring-foreground/15" />
          ))}
          <span className="absolute inset-0 overflow-hidden rounded-[3px] bg-secondary shadow-sm ring-1 ring-foreground/10">
            <StorageImage src={photo} alt="" draggable={false} loading="lazy" className="block h-full w-full object-cover" />
          </span>
          <span
            data-testid="month-day-num"
            className={cn(
              'absolute left-0 top-0 rounded-br-[5px] rounded-tl-[3px] bg-background/90 px-1 text-footnote leading-tight tabular-nums lg:text-subhead',
              isToday || isSelected ? 'font-semibold text-foreground' : 'text-foreground/80',
            )}
          >
            {dateNum}
          </span>
          {isSelected && <HandLoop variant={dateNum} />}
          {isToday && !isSelected && <DoodleUnderline variant={dateNum} animate={false} strokeWidth={1.6} className="-bottom-2.5" />}
        </span>
      ) : (
        numeral
      )}
      {inMonth && hasDue && (
        <DoodleFlag className="absolute right-0.5 top-0.5 z-10 h-2.5 w-2.5 text-foreground/70 lg:right-1.5 lg:top-1.5" />
      )}
      {inMonth && look === 'b' && kind === 'photo' && photo && (
        <span data-testid="month-day-stack" className="relative mt-1 block h-[1.9rem] w-[1.9rem] lg:mt-1.5 lg:h-11 lg:w-11">
          {PRINT_BACKS.slice(0, Math.min(2, photoCount - 1)).reverse().map((s, i) => (
            <span key={i} data-testid="month-day-print" aria-hidden style={s} className="absolute inset-0 rounded-[2px] bg-card p-[2px] pb-[5px] shadow-sm ring-1 ring-foreground/15">
              <span className="block h-full w-full bg-muted" />
            </span>
          ))}
          <span data-testid="month-day-print" style={{ transform: `rotate(${printTilt(dateNum)}deg)` }} className="absolute inset-0 rounded-[2px] bg-card p-[2px] pb-[5px] shadow-sm ring-1 ring-foreground/15">
            <span data-testid="month-day-photo" className="block h-full w-full overflow-hidden bg-secondary">
              <StorageImage src={photo} alt="" draggable={false} loading="lazy" className="block h-full w-full object-cover" />
            </span>
          </span>
        </span>
      )}
      {inMonth && look === 'c' && kind !== 'empty' && inkMarks()}
      {inMonth && look !== 'c' && kind === 'marks' && singleMark}
    </button>
  );
}
