import { useLayoutEffect, useRef } from 'react';
import { scrollAnchorWithinContainers } from '@/lib/scrollAnchor';
import { format, isToday } from 'date-fns';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/hooks/useLanguage';
import { useIsDarkMode } from '@/hooks/useIsDarkMode';
import { getActivityTextColor } from '@/lib/activityColors';
import { autoClassifyTag } from '@/lib/autoTag';
import { DoodleCircle, DoodleNode, DoodleUnderline } from '@/components/DoodleCircle';
import { DoodleWavyDivider } from '@/components/doodles';
import { CategoryDoodle, isDoodleCategory } from '@/components/doodles/CategoryDoodle';
import type { TimeEvent } from '@/components/Calendar/WeekView';
import { formatClockTime } from '@/lib/timeFormat';

const WEEKDAYS_CN = ['日', '一', '二', '三', '四', '五', '六'];

interface WeekAgendaProps {
  days: Date[];
  eventsByDay: Map<string, TimeEvent[]>;
  onDayClick?: (date: Date) => void;
  onSelect: (event: TimeEvent, dateStr: string) => void;
}

const startMin = (e: TimeEvent) => e.startHour * 60 + e.startMinute;
const sortEvents = (events: TimeEvent[]) => [...events].sort((a, b) => startMin(a) - startMin(b));

/**
 * The phone Week page: seven days written down the page like a handwritten
 * agenda. No boxes or pills: a day is a heading and its events are lines
 * (category doodle, time, title), tinted with the activity colour.
 */
export function WeekAgenda({ days, eventsByDay, onDayClick, onSelect }: WeekAgendaProps) {
  const { lang } = useLanguage();
  const zh = lang === 'zh';
  const isDark = useIsDarkMode();
  const todayRef = useRef<HTMLSpanElement | null>(null);
  const weekKey = format(days[0], 'yyyy-MM-dd');

  // A week that contains today opens on today's lines; any other week opens at its top.
  // The page scrolls inside the calendar body, so the anchor logic walks its containers.
  useLayoutEffect(() => {
    const timers = [0, 60, 360].map(ms => window.setTimeout(() => {
      if (todayRef.current) scrollAnchorWithinContainers(todayRef.current);
    }, ms));
    return () => timers.forEach(t => window.clearTimeout(t));
  }, [weekKey]);

  return (
    <div data-testid="week-agenda" className="px-4 pb-24 pt-1">
      {days.map((day, dayIndex) => {
        const dateStr = format(day, 'yyyy-MM-dd');
        const events = sortEvents(eventsByDay.get(dateStr) ?? []);
        const today = isToday(day);
        const weekday = zh ? `周${WEEKDAYS_CN[day.getDay()]}` : format(day, 'EEE');
        const lines = events.map(e => {
          const tag = e.tags?.[0] ?? autoClassifyTag(e.title);
          const time = formatClockTime(new Date(2000, 0, 1, e.startHour, e.startMinute));
          return (
            <li key={e.id}>
              <button
                type="button"
                onClick={() => onSelect(e, dateStr)}
                className="flex min-h-9 w-full items-start gap-2 py-1 text-left"
              >
                <span className="mt-0.5 flex h-5 w-[18px] shrink-0 items-center justify-center" style={{ color: e.color }}>
                  {isDoodleCategory(tag)
                    ? <CategoryDoodle category={tag} decorative size={18} />
                    : <DoodleNode variant={e.title.length} color="currentColor" />}
                </span>
                <span className="mt-0.5 w-[4.25rem] shrink-0 text-footnote tabular-nums text-muted-foreground">{time}</span>
                <span
                  className="min-w-0 flex-1 line-clamp-2 font-handwriting text-subhead leading-snug"
                  style={{ color: getActivityTextColor(e.color, isDark, 'strong') }}
                >
                  {e.title}
                </span>
              </button>
            </li>
          );
        });

        return (
          <section
            key={dateStr}
            data-testid="week-agenda-day"
            data-date={dateStr}
            className="relative py-2"
          >
            {dayIndex > 0 && <DoodleWavyDivider size={8} className="mx-auto mb-1.5 text-border" />}
            {today && <span ref={todayRef} aria-hidden className="pointer-events-none absolute -top-24 h-px" />}
            <button
              type="button"
              onClick={() => onDayClick?.(day)}
              className="flex min-h-9 items-baseline gap-2 text-left"
              aria-label={format(day, 'EEEE, MMMM d')}
            >
              <span className={cn('relative px-1 font-handwriting text-title3', today ? 'text-foreground' : events.length ? 'text-foreground/90' : 'text-muted-foreground')}>
                {weekday} {format(day, 'd')}
                {today && <DoodleUnderline variant={day.getDate()} animate={false} strokeWidth={1.8} />}
              </span>
            </button>
            {events.length > 0 && <ul className="mt-0.5 space-y-0.5 pl-1">{lines}</ul>}
          </section>
        );
      })}
    </div>
  );
}
