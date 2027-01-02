import { scrollAnchorWithinContainers } from '@/lib/scrollAnchor';
import { nowScrollTop } from '@/components/Calendar/nowScroll';
import { DoodleNowLine, DoodleWobbleDefs } from '@/components/DoodleCircle';
import { useMemo, useEffect, useLayoutEffect, useRef, useState, useCallback } from 'react';
import { format, parseISO, addDays, isToday } from 'date-fns';
import { weekStartOf } from '@/lib/weekStart';
import { cn, isImeEnter } from '@/lib/utils';
import { DayRecord, Moment } from '@/types';
import { Todo } from '@/hooks/useTodos';
import { ImportedEvent } from '@/hooks/useImportedEvents';
import { useLanguage } from '@/hooks/useLanguage';
import { EventDetailPopup } from '@/components/Calendar/EventDetailPopup';
import { useIsDarkMode } from '@/hooks/useIsDarkMode';
import { getActivityAccentColor } from '@/lib/activityColors';
import { useWorkTypes } from '@/hooks/useWorkTypes';
import { WORK_TYPE_META } from '@/lib/workType';
import { StorageImage } from '@/components/StorageImage';
import { momentTitle } from '@/components/views/today/todayHelpers';
import { WeekAgenda } from '@/components/Calendar/WeekAgenda';
import { useSlotCreateGuard, defaultSlotRange, SLOT_MOVE_THRESHOLD_PX } from '@/components/Calendar/useSlotCreateGuard';
import { formatClockHM, formatClockTime } from '@/lib/timeFormat';
import { mergeFocusSessionsIntoTasks, widenSlotToSessions } from '@/lib/focusSessionMerge';
import { fitColumns, visualMinutes } from '@/components/Calendar/blockFit';
import { calendarBlockPaint, type CalendarBlockState } from '@/components/Calendar/planBlockPaint';
import { titleLineCount, wholeLinesPx } from '@/lib/titleFit';

const WEEKDAYS_CN = ['日', '一', '二', '三', '四', '五', '六'];
const HOURS = Array.from({ length: 24 }, (_, i) => i);
const HOUR_HEIGHT = 72;

export interface TimeEvent {
  id: string;
  title: string;
  startHour: number;
  startMinute: number;
  durationMinutes: number;
  color: string;
  hasPhotos?: boolean;
  type: 'moment' | 'todo' | 'imported';
  emoji?: string;
  photos?: string[];
  location?: string;
  description?: string;
  tags?: string[];
  /** Plan-timeline paint state (hatched done, grained logged, quiet future). */
  state?: CalendarBlockState;
}

interface WeekViewProps {
  currentDate: Date;
  dayRecords: Map<string, DayRecord>;
  todos: Todo[];
  importedEvents: ImportedEvent[];
  onDayClick?: (date: Date) => void;
  onTimeSlotClick?: (date: Date, hour: number) => void;
  onAddEvent?: (date: Date, startHour: number, startMinute: number, endHour: number, endMinute: number, title?: string) => void;
  onDeleteEvent?: (id: string, type: 'moment' | 'todo' | 'imported') => void;
  onRenameEvent?: (id: string, type: 'moment' | 'todo' | 'imported', newTitle: string) => void;
  /** Phones: write the week down the page as an agenda instead of seven crushed time columns. */
  agenda?: boolean;
}

function getHourFromISO(iso: string): { hour: number; minute: number } {
  const d = parseISO(iso);
  return { hour: d.getHours(), minute: d.getMinutes() };
}

function getTodoDisplayTime(todo: Todo): { hour: number; minute: number; durationMinutes: number } {
  const startIso = todo.plan_started_at || todo.timer_started_at || todo.created_at;
  const start = parseISO(startIso);
  const startMin = start.getHours() * 60 + start.getMinutes();

  if (todo.plan_started_at && todo.plan_ended_at) {
    const end = parseISO(todo.plan_ended_at);
    const endMin = end.getHours() * 60 + end.getMinutes();
    return {
      hour: start.getHours(),
      minute: start.getMinutes(),
      durationMinutes: Math.max(15, endMin - startMin),
    };
  }

  if (todo.timer_started_at) {
    if (todo.timer_ended_at) {
      const end = parseISO(todo.timer_ended_at);
      const endMin = end.getHours() * 60 + end.getMinutes();
      return {
        hour: start.getHours(),
        minute: start.getMinutes(),
        durationMinutes: Math.max(15, endMin - startMin),
      };
    }

    if (todo.timer_seconds && todo.timer_seconds > 0) {
      return {
        hour: start.getHours(),
        minute: start.getMinutes(),
        durationMinutes: Math.max(15, Math.round(todo.timer_seconds / 60)),
      };
    }
  }

  return {
    hour: start.getHours(),
    minute: start.getMinutes(),
    durationMinutes: 45,
  };
}

function getMomentDisplayTime(moment: Moment): { hour: number; minute: number; durationMinutes: number } {
  const startIso = moment.timer_started_at || moment.createdAt;
  const start = parseISO(startIso);
  const startMin = start.getHours() * 60 + start.getMinutes();

  if (moment.timer_started_at && moment.timer_ended_at) {
    const end = parseISO(moment.timer_ended_at);
    const endMin = end.getHours() * 60 + end.getMinutes();
    return {
      hour: start.getHours(),
      minute: start.getMinutes(),
      durationMinutes: Math.max(15, endMin - startMin),
    };
  }

  if (moment.timer_started_at && moment.timer_seconds && moment.timer_seconds > 0) {
    return {
      hour: start.getHours(),
      minute: start.getMinutes(),
      durationMinutes: Math.max(15, Math.round(moment.timer_seconds / 60)),
    };
  }

  return {
    hour: start.getHours(),
    minute: start.getMinutes(),
    durationMinutes: 30,
  };
}

function assignColumns(events: TimeEvent[], minutesOf: (e: TimeEvent) => number = e => visualMinutes(e.durationMinutes, HOUR_HEIGHT)): Array<{ event: TimeEvent; col: number; totalCols: number }> {
  if (events.length === 0) return [];
  const sorted = [...events].sort((a, b) => {
    const aStart = a.startHour * 60 + a.startMinute;
    const bStart = b.startHour * 60 + b.startMinute;
    return aStart - bStart || a.durationMinutes - b.durationMinutes;
  });

  const columns: { endMin: number }[][] = [];
  const assignments = new Map<string, { col: number }>();

  for (const ev of sorted) {
    const startMin = ev.startHour * 60 + ev.startMinute;
    const endMin = startMin + minutesOf(ev);
    let placed = false;
    for (let c = 0; c < columns.length; c++) {
      const lastInCol = columns[c][columns[c].length - 1];
      if (lastInCol.endMin <= startMin) {
        columns[c].push({ endMin });
        assignments.set(ev.id, { col: c });
        placed = true;
        break;
      }
    }
    if (!placed) {
      columns.push([{ endMin }]);
      assignments.set(ev.id, { col: columns.length - 1 });
    }
  }

  const parent = new Map<string, string>();
  const find = (id: string): string => {
    if (!parent.has(id)) parent.set(id, id);
    if (parent.get(id) !== id) parent.set(id, find(parent.get(id)!));
    return parent.get(id)!;
  };
  const union = (a: string, b: string) => { parent.set(find(a), find(b)); };

  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const aStart = sorted[i].startHour * 60 + sorted[i].startMinute;
      const aEnd = aStart + minutesOf(sorted[i]);
      const bStart = sorted[j].startHour * 60 + sorted[j].startMinute;
      if (bStart < aEnd) union(sorted[i].id, sorted[j].id);
    }
  }

  const groups = new Map<string, string[]>();
  for (const ev of sorted) {
    const root = find(ev.id);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root)!.push(ev.id);
  }

  const groupMaxCols = new Map<string, number>();
  for (const [root, ids] of groups) {
    let maxCol = 0;
    for (const id of ids) maxCol = Math.max(maxCol, assignments.get(id)!.col);
    groupMaxCols.set(root, maxCol + 1);
  }

  return sorted.map(ev => ({
    event: ev,
    col: assignments.get(ev.id)!.col,
    totalCols: groupMaxCols.get(find(ev.id))!,
  }));
}

export function WeekView({ currentDate, dayRecords, todos, importedEvents, onDayClick, onTimeSlotClick, onAddEvent, onDeleteEvent, onRenameEvent, agenda = false }: WeekViewProps) {
  const { lang } = useLanguage();
  const isDarkMode = useIsDarkMode();
  const { getWorkType } = useWorkTypes();
  const weekStart = weekStartOf(currentDate);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const scrollRef = useRef<HTMLDivElement>(null);
  const initialScrollAnchorRef = useRef<HTMLDivElement>(null);
  const [dragCreate, setDragCreate] = useState<{ day: Date; startMin: number; endMin: number } | null>(null);
  const isCreatingRef = useRef(false);
  // Touch/pen: tap shows a ghost chip, a second tap or a long-press creates;
  // a move or scroll never does. Mouse keeps drag-to-create.
  const touchPressRef = useRef(false);
  const mouseOriginRef = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const [draftRange, setDraftRange] = useState<{ day: Date; startMin: number; endMin: number } | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const draftInputRef = useRef<HTMLInputElement>(null);
  const [selectedEvent, setSelectedEvent] = useState<TimeEvent | null>(null);
  const [selectedEventDate, setSelectedEventDate] = useState<string | null>(null);

  // Width of the seven day columns, so a block can grow to hold its whole wrapped title.
  const daysRef = useRef<HTMLDivElement>(null);
  const [dayWidthPx, setDayWidthPx] = useState(0);
  useLayoutEffect(() => {
    const el = daysRef.current;
    if (!el) return undefined;
    const measure = () => setDayWidthPx(el.clientWidth / 7);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [agenda]);

  const dayEventsMap = useMemo(() => {
    const map = new Map<string, TimeEvent[]>();
    weekDays.forEach(day => {
      const dateStr = format(day, 'yyyy-MM-dd');
      const events: TimeEvent[] = [];

      importedEvents
        .filter(e => format(parseISO(e.start_time), 'yyyy-MM-dd') === dateStr)
        .forEach(e => {
          const start = getHourFromISO(e.start_time);
          let duration = 60;
          if (e.end_time) {
            const end = getHourFromISO(e.end_time);
            duration = Math.max(30, (end.hour * 60 + end.minute) - (start.hour * 60 + start.minute));
          }
          events.push({
            id: e.id, title: e.title,
            startHour: start.hour, startMinute: start.minute,
            durationMinutes: duration,
            color: getActivityAccentColor({ title: e.title, fallback: 'hsl(var(--accent))', isDarkMode }) || 'hsl(var(--accent))',
            type: 'imported',
            state: e.is_completed ? 'done' : parseISO(e.end_time || e.start_time) <= new Date() ? 'logged' : 'future',
            location: e.location || undefined,
            description: e.description || undefined,
          });
        });

      // Only place todos that have a real time anchor (planned or tracked) on the
      // grid. Unscheduled backlog tasks have no time and would otherwise stack at
      // their creation time.
      const dayTodos = todos
        .filter(t => t.date === dateStr && !t.date.startsWith('_due_') && (t.plan_started_at || t.timer_started_at));
      // A task's logged focus sessions are drawn as part of the task, not again as moments.
      const sessions = mergeFocusSessionsIntoTasks(dayTodos, dayRecords.get(dateStr)?.moments ?? []);
      dayTodos
        .forEach(t => {
          const display = widenSlotToSessions(getTodoDisplayTime(t), sessions.byTodo.get(t.id));
          const workType = getWorkType({ entity: 'todo', id: t.id, title: t.title, tags: t.tags });
          const color = getActivityAccentColor({ title: t.title, tags: t.tags, isDarkMode })
            || WORK_TYPE_META[workType]?.color
            || 'hsl(var(--primary))';
          events.push({
            id: t.id, title: t.title,
            startHour: display.hour, startMinute: display.minute,
            durationMinutes: display.durationMinutes,
            color,
            type: 'todo',
            state: t.is_completed ? 'done' : t.timer_started_at ? 'logged' : 'future',
            tags: t.tags,
          });
        });

      const record = dayRecords.get(dateStr);
      if (record) {
        record.moments.forEach(m => {
          if (sessions.hiddenMomentIds.has(m.id)) return;
          const display = getMomentDisplayTime(m);
          const title = momentTitle(m.text) || m.emoji || '';
          const workType = getWorkType({ entity: 'moment', id: m.id, text: title, tags: m.tags });
          const color = getActivityAccentColor({ title, tags: m.tags, isDarkMode })
            || WORK_TYPE_META[workType]?.color
            || '#D5AE4C';
          events.push({
            id: m.id, title: title || '·',
            startHour: display.hour, startMinute: display.minute,
            durationMinutes: display.durationMinutes,
            color,
            hasPhotos: m.photos && m.photos.length > 0,
            type: 'moment',
            state: 'logged',
            emoji: m.emoji,
            photos: m.photos?.length > 0 ? m.photos : undefined,
            location: m.location?.name,
            tags: m.tags,
          });
        });
      }

      map.set(dateStr, events);
    });

    return map;
  }, [weekDays, dayRecords, todos, importedEvents, isDarkMode, getWorkType]);

  const nowHour = new Date().getHours();
  const nowMinute = new Date().getMinutes();

  const clientYToMinute = useCallback((clientY: number) => {
    if (!scrollRef.current) return 0;
    const rect = scrollRef.current.getBoundingClientRect();
    const y = clientY - rect.top + scrollRef.current.scrollTop;
    const totalMin = Math.round((y / HOUR_HEIGHT) * 60);
    return Math.max(0, Math.min(24 * 60 - 15, Math.round(totalMin / 15) * 15));
  }, []);

  // Auto-scroll to current time on mount / week switch
  const weekKey = format(weekStart, 'yyyy-MM-dd');
  useLayoutEffect(() => {
    const applyScroll = () => {
      if (!scrollRef.current || !initialScrollAnchorRef.current) return;
      const targetTop = nowScrollTop(new Date(), HOUR_HEIGHT, scrollRef.current.clientHeight || 400);
      initialScrollAnchorRef.current.style.top = `${targetTop}px`;
      scrollAnchorWithinContainers(initialScrollAnchorRef.current);
    };

    const timers = [
      window.setTimeout(applyScroll, 0),
      window.setTimeout(applyScroll, 0),
      window.setTimeout(applyScroll, 60),
      window.setTimeout(applyScroll, 180),
      window.setTimeout(applyScroll, 360),
      window.setTimeout(applyScroll, 720),
    ];
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [weekKey]);

  const createDefault = useCallback((day: Date, startMin: number) => {
    if (!onAddEvent) return;
    const { startMin: s, endMin: en } = defaultSlotRange(startMin);
    onAddEvent(day, Math.floor(s / 60), s % 60, Math.floor(en / 60), en % 60);
  }, [onAddEvent]);
  const guard = useSlotCreateGuard<Date>(scrollRef, createDefault);
  const { ghost, clearGhost } = guard;

  const handleColumnPointerDown = (day: Date, e: React.PointerEvent) => {
    if (draftRange) return; // Don't start new drag while popover is open
    if (e.pointerType !== 'mouse') {
      touchPressRef.current = true;
      if (onAddEvent) guard.onPressStart(e, day, clientYToMinute(e.clientY));
      return;
    }
    touchPressRef.current = false;
    mouseOriginRef.current = { x: e.clientX, y: e.clientY, moved: false };
    if (!onAddEvent) {
      onTimeSlotClick?.(day, 9);
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const minute = clientYToMinute(e.clientY);
    setDragCreate({ day, startMin: minute, endMin: minute });
    isCreatingRef.current = true;
  };

  const confirmWeekDraft = () => {
    if (!draftRange || !onAddEvent) return;
    const title = draftTitle.trim() || (lang === 'zh' ? '新建日程' : 'New Event');
    onAddEvent(draftRange.day, Math.floor(draftRange.startMin / 60), draftRange.startMin % 60, Math.floor(draftRange.endMin / 60), draftRange.endMin % 60, title);
    setDraftRange(null);
    setDraftTitle('');
  };

  const cancelWeekDraft = () => {
    setDraftRange(null);
    setDraftTitle('');
  };

  if (agenda) {
    return (
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <WeekAgenda
          days={weekDays}
          eventsByDay={dayEventsMap}
          onDayClick={onDayClick}
          onSelect={(e, dateStr) => { setSelectedEvent(e); setSelectedEventDate(dateStr); }}
        />
        {/* Always rendered so the card plays its close animation. */}
        <EventDetailPopup
          event={selectedEvent}
          eventDate={selectedEventDate ?? undefined}
          onClose={() => { setSelectedEvent(null); setSelectedEventDate(null); }}
          onDelete={onDeleteEvent}
          onRename={onRenameEvent}
        />
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <DoodleWobbleDefs />
      {/* Time grid */}
      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto" onScroll={guard.onScroll}>
        <div
          className="relative"
          style={{ height: `${24 * HOUR_HEIGHT}px` }}
          onPointerCancel={() => {
            touchPressRef.current = false;
            guard.onPressCancel();
            isCreatingRef.current = false;
            setDragCreate(null);
          }}
          onPointerMove={(e) => {
            if (touchPressRef.current) { guard.onPressMove(e); return; }
            if (!isCreatingRef.current || !dragCreate) return;
            const o = mouseOriginRef.current;
            if (o && !o.moved) {
              if (Math.hypot(e.clientX - o.x, e.clientY - o.y) <= SLOT_MOVE_THRESHOLD_PX) return;
              o.moved = true;
            }
            const minute = clientYToMinute(e.clientY);
            setDragCreate(prev => prev ? { ...prev, endMin: minute } : prev);
          }}
          onPointerUp={() => {
            if (touchPressRef.current) {
              touchPressRef.current = false;
              guard.onPressEnd();
              return;
            }
            if (!isCreatingRef.current || !dragCreate) return;
            const startMin = Math.min(dragCreate.startMin, dragCreate.endMin);
            const endMin = Math.max(dragCreate.startMin, dragCreate.endMin);
            isCreatingRef.current = false;
            if (endMin - startMin >= 15 && onAddEvent) {
              setDraftRange({ day: dragCreate.day, startMin, endMin });
              setDraftTitle('');
              setDragCreate(null);
              setTimeout(() => draftInputRef.current?.focus(), 100);
            } else {
              onTimeSlotClick?.(dragCreate.day, Math.floor(startMin / 60));
              setDragCreate(null);
            }
          }}
        >
          <div
            ref={initialScrollAnchorRef}
            className="pointer-events-none absolute left-0 right-0 h-px opacity-0"
            style={{ top: 0 }}
            aria-hidden="true"
          />
          {HOURS.map(hour => (
            <div
              key={hour}
              className="absolute left-0 right-0 flex"
              style={{ top: `${hour * HOUR_HEIGHT}px`, height: `${HOUR_HEIGHT}px` }}
            >
              <div className="w-12 flex-shrink-0 pr-1 -mt-2 text-right">
                <span className="text-footnote tabular-nums text-muted-foreground">
                  {hour === 0 ? '' : formatClockHM(hour, 0)}
                </span>
              </div>
              <div className="flex-1 border-t border-border/20" />
            </div>
          ))}

          <div ref={daysRef} className="absolute left-12 right-0 top-0 bottom-0 flex">
            {weekDays.map(day => {
              const dateStr = format(day, 'yyyy-MM-dd');
              const events = dayEventsMap.get(dateStr) || [];
              // Narrow columns: the title wraps onto as many lines as it needs and the
              // block grows to hold them (14px over 17.5px lines), never "…".
              const positioned = fitColumns(
                events,
                assignColumns,
                (e, columnWidthPx) => {
                  const textWidthPx = columnWidthPx - 16 - (e.photos?.length && columnWidthPx >= dayWidthPx - 1 ? 22 : 0);
                  const lines = titleLineCount(e.title, textWidthPx, 14);
                  return lines <= 1 ? 0 : 10 + lines * 17.5;
                },
                dayWidthPx,
                HOUR_HEIGHT,
              );
              const dayIsToday = isToday(day);

              return (
                <div
                  key={dateStr}
                  className={cn(
                    'flex-1 relative border-l border-border/20',
                    dayIsToday && 'bg-primary/5'
                  )}
                  onPointerDown={(e) => handleColumnPointerDown(day, e)}
                >
                  {positioned.map(({ event: e, col, totalCols, heightPx }) => {
                    const topPx = (e.startHour * 60 + e.startMinute) / 60 * HOUR_HEIGHT;
                    const widthPct = 100 / totalCols;
                    const leftPct = col * widthPct;
                    // A narrow side-by-side block gives the photo's room to the title.
                    const showPhotoThumb = !!e.photos?.[0] && totalCols === 1;
                    const paint = calendarBlockPaint(e.id, e.color, isDarkMode, e.state ?? 'logged');

                    return (
                      <div
                        key={e.id}
                        data-calendar-block="true"
                        className="absolute z-10 cursor-pointer transition-all hover:brightness-[1.02]"
                        style={{
                          top: `${topPx}px`,
                          height: `${heightPx}px`,
                          left: `calc(${leftPct}% + 1px)`,
                          width: `calc(${widthPct}% - 2px)`,
                        }}
                        onPointerDown={(ev) => ev.stopPropagation()}
                        onClick={(ev) => { ev.stopPropagation(); setSelectedEvent(e); setSelectedEventDate(dateStr); }}
                      >
                        <div data-testid="calendar-block-fill" className="absolute inset-0 overflow-hidden" style={paint.style}>{paint.texture}</div>
                        {paint.outline}
                        <div className="relative z-10 flex h-full items-start gap-1 overflow-hidden px-1.5 py-1">
                          {showPhotoThumb && (
                            <StorageImage
                              src={e.photos?.[0]}
                              alt={e.title}
                              className="h-5 w-5 flex-shrink-0 rounded-md border border-background/70 object-cover shadow-sm"
                            />
                          )}
                          {/* The block is tall enough for the whole wrapped title (fitColumns): never "…" (pm audit #6). */}
                          <p
                            data-testid="week-block-title"
                            className="min-w-0 leading-tight"
                            style={{ ...paint.titleStyle, fontSize: '14px', whiteSpace: 'normal', overflowWrap: 'anywhere', overflow: 'hidden', maxHeight: wholeLinesPx(heightPx - 10, 17.5) }}
                          >
                            {e.title}
                          </p>
                        </div>
                      </div>
                    );
                  })}

                  {ghost && format(ghost.target, 'yyyy-MM-dd') === dateStr && (
                    <button
                      type="button"
                      className="absolute left-0.5 right-0.5 z-20 h-7 -translate-y-1/2 truncate rounded-full border border-dashed border-primary/50 bg-card px-1 text-caption font-medium tabular-nums text-primary shadow-sm"
                      style={{ top: `${(ghost.minute / 60) * HOUR_HEIGHT}px` }}
                      onPointerDown={(ev) => ev.stopPropagation()}
                      onClick={(ev) => { ev.stopPropagation(); createDefault(ghost.target, ghost.minute); clearGhost(); }}
                    >
                      + {format(new Date(2000, 0, 1, Math.floor(ghost.minute / 60), ghost.minute % 60), 'HH:mm')}
                    </button>
                  )}

                  {dragCreate && format(dragCreate.day, 'yyyy-MM-dd') === dateStr && (() => {
                    const startMin = Math.min(dragCreate.startMin, dragCreate.endMin);
                    const endMin = Math.max(dragCreate.startMin, dragCreate.endMin);
                    const topPx = (startMin / 60) * HOUR_HEIGHT;
                    const heightPx = Math.max(15, ((endMin - startMin) / 60) * HOUR_HEIGHT);
                    return (
                      <div
                        className="absolute left-1 right-1 bg-primary/5 border border-dashed border-primary/40 rounded-lg z-20 pointer-events-none"
                        style={{ top: `${topPx}px`, height: `${heightPx}px` }}
                      >
                        <p className="text-footnote text-primary/60 font-medium px-1 pt-0.5 truncate">
                          {lang === 'zh' ? '新建日程' : 'New event'}
                        </p>
                      </div>
                    );
                  })()}

                  {/* Draft event popover */}
                  {draftRange && format(draftRange.day, 'yyyy-MM-dd') === dateStr && (() => {
                    const topPx = (draftRange.startMin / 60) * HOUR_HEIGHT;
                    const heightPx = Math.max(15, ((draftRange.endMin - draftRange.startMin) / 60) * HOUR_HEIGHT);
                    const startTime = formatClockTime(new Date(2000, 0, 1, Math.floor(draftRange.startMin / 60), draftRange.startMin % 60));
                    const endTime = formatClockTime(new Date(2000, 0, 1, Math.floor(draftRange.endMin / 60), draftRange.endMin % 60));
                    return (
                      <>
                        <div
                          className="absolute left-0 right-0 bg-primary/15 border-l-3 border-primary rounded-md z-20 pointer-events-none"
                          style={{ top: `${topPx}px`, height: `${heightPx}px` }}
                        />
                        <div
                          className="absolute left-0 z-30 bg-card border border-border shadow-xl rounded-xl p-2.5 space-y-1.5"
                          style={{ top: `${topPx + heightPx + 4}px`, width: '200px' }}
                          onPointerDown={e => e.stopPropagation()}
                        >
                          <p className="text-footnote tabular-nums text-muted-foreground">{startTime} – {endTime}</p>
                          <input
                            ref={draftInputRef}
                            value={draftTitle}
                            onChange={e => setDraftTitle(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter' && !isImeEnter(e.nativeEvent)) confirmWeekDraft();
                              if (e.key === 'Escape') cancelWeekDraft();
                            }}
                            placeholder={lang === 'zh' ? '日程标题...' : 'Event title...'}
                            className="w-full bg-secondary/50 rounded-lg px-2 py-1.5 text-subhead focus:outline-none focus:ring-1 focus:ring-primary/30 placeholder:text-muted-foreground/50"
                            autoFocus
                          />
                          <div className="flex items-center gap-1.5 justify-end">
                            <button onClick={cancelWeekDraft} className="text-footnote px-2 py-1 rounded-md text-muted-foreground hover:bg-secondary transition-colors">
                              {lang === 'zh' ? '取消' : 'Cancel'}
                            </button>
                            <button onClick={confirmWeekDraft} className="text-footnote px-2 py-1 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 transition-colors font-medium">
                              {lang === 'zh' ? '创建' : 'Create'}
                            </button>
                          </div>
                        </div>
                      </>
                    );
                  })()}
                </div>
              );
            })}
          </div>

          {/* Now indicator */}
          {weekDays.some(d => isToday(d)) && (
            <DoodleNowLine
              className="absolute left-12 right-0 z-20"
              style={{ top: `${(nowHour * 60 + nowMinute) / 60 * HOUR_HEIGHT}px` }}
            />
          )}
        </div>
      </div>
      {/* Click outside to cancel draft */}
      {draftRange && (
        <div className="fixed inset-0 z-20" onClick={cancelWeekDraft} onPointerDown={e => e.stopPropagation()} />
      )}

      {/* Event detail popup */}
      {/* Always rendered so the card plays its close animation. */}
      <EventDetailPopup
        event={selectedEvent}
        eventDate={selectedEventDate ?? undefined}
        onClose={() => { setSelectedEvent(null); setSelectedEventDate(null); }}
        onDelete={onDeleteEvent}
        onRename={onRenameEvent}
      />
    </div>
  );
}
