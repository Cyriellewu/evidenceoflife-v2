import { scrollAnchorWithinContainers } from '@/lib/scrollAnchor';
import { nowScrollTop } from '@/components/Calendar/nowScroll';
import { DoodleNowLine, DoodleWobbleDefs } from '@/components/DoodleCircle';
import { useMemo, useEffect, useLayoutEffect, useRef, useState, useCallback } from 'react';
import { format, parseISO, isToday } from 'date-fns';
import { cn, isImeEnter } from '@/lib/utils';
import { DayRecord, Moment } from '@/types';
import { Todo } from '@/hooks/useTodos';
import { ImportedEvent } from '@/hooks/useImportedEvents';
import { useLanguage } from '@/hooks/useLanguage';
import { Image as ImageIcon } from 'lucide-react';
import { EventDetailPopup } from '@/components/Calendar/EventDetailPopup';
import { useIsDarkMode } from '@/hooks/useIsDarkMode';
import { getActivityAccentColor } from '@/lib/activityColors';
import { useWorkTypes } from '@/hooks/useWorkTypes';
import { WORK_TYPE_META } from '@/lib/workType';
import { StorageImage } from "@/components/StorageImage";
import { momentTitle } from "@/components/views/today/todayHelpers";
import { useSlotCreateGuard, defaultSlotRange } from '@/components/Calendar/useSlotCreateGuard';
import { formatClockHM, formatClockTime } from '@/lib/timeFormat';
import { mergeFocusSessionsIntoTasks, widenSlotToSessions } from '@/lib/focusSessionMerge';
import { fitColumns, visualMinutes } from '@/components/Calendar/blockFit';
import { calendarBlockPaint, type CalendarBlockState } from '@/components/Calendar/planBlockPaint';
import { titleLineCount, wholeLinesPx } from '@/lib/titleFit';

const getSubtitle = (text?: string | null): string => momentTitle(text);

const WEEKDAYS_CN = ['日', '一', '二', '三', '四', '五', '六'];
const HOURS = Array.from({ length: 24 }, (_, i) => i);
const HOUR_HEIGHT = 72; // px per hour

interface TimeEvent {
  id: string;
  title: string;
  startHour: number;
  startMinute: number;
  durationMinutes: number;
  color: string;
  type: 'moment' | 'todo' | 'imported';
  tags?: string[];
  /** Plan-timeline paint state (hatched done, grained logged, quiet future). */
  state?: CalendarBlockState;
  emoji?: string;
  photos?: string[];
  location?: string;
  description?: string;
}

interface DayViewProps {
  date: Date;
  dayRecords: Map<string, DayRecord>;
  todos: Todo[];
  importedEvents: ImportedEvent[];
  onTimeSlotClick?: (date: Date, hour: number) => void;
  onAddEvent?: (date: Date, startHour: number, startMinute: number, endHour: number, endMinute: number, title?: string) => void;
  onDeleteEvent?: (id: string, type: 'moment' | 'todo' | 'imported') => void;
  onRenameEvent?: (id: string, type: 'moment' | 'todo' | 'imported', newTitle: string) => void;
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

function assignColumns(events: TimeEvent[], minutesOf: (e: TimeEvent) => number = e => visualMinutes(e.durationMinutes, HOUR_HEIGHT)) {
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


export function DayView({ date, dayRecords, todos, importedEvents, onTimeSlotClick, onAddEvent, onDeleteEvent, onRenameEvent }: DayViewProps) {
  const { lang } = useLanguage();
  const isDarkMode = useIsDarkMode();
  const { getWorkType } = useWorkTypes();
  const dateStr = format(date, 'yyyy-MM-dd');
  const scrollRef = useRef<HTMLDivElement>(null);
  const initialScrollAnchorRef = useRef<HTMLDivElement>(null);
  const [selectedEvent, setSelectedEvent] = useState<TimeEvent | null>(null);

  // Drag-to-create state
  const [dragStart, setDragStart] = useState<number | null>(null);
  const [dragEnd, setDragEnd] = useState<number | null>(null);
  const isDragging = useRef(false);

  // Draft event popover state
  const [draftRange, setDraftRange] = useState<{ startMin: number; endMin: number } | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const draftInputRef = useRef<HTMLInputElement>(null);

  const timeEvents = useMemo(() => {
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
        const mSubtitle = getSubtitle(m.text) || m.emoji || 'Moment';
        const workType = getWorkType({ entity: 'moment', id: m.id, text: mSubtitle, tags: m.tags });
        const color = getActivityAccentColor({ title: mSubtitle, tags: m.tags, isDarkMode })
          || WORK_TYPE_META[workType]?.color
          || '#D5AE4C';
        events.push({
          id: m.id, title: mSubtitle,
          startHour: display.hour, startMinute: display.minute,
          durationMinutes: display.durationMinutes,
          color,
          type: 'moment',
          state: 'logged',
          tags: m.tags,
          emoji: m.emoji,
          photos: m.photos?.length > 0 ? m.photos : undefined,
          location: m.location?.name,
        });
      });
    }

    return events;
  }, [dateStr, dayRecords, todos, importedEvents, isDarkMode, getWorkType]);

  // Width of the block lane, so a block can grow to hold its whole wrapped title.
  const lanesRef = useRef<HTMLDivElement>(null);
  const [laneWidthPx, setLaneWidthPx] = useState(0);
  useLayoutEffect(() => {
    const el = lanesRef.current;
    if (!el) return undefined;
    const measure = () => setLaneWidthPx(el.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const positioned = useMemo(() => fitColumns(
    timeEvents,
    assignColumns,
    // Title at 15px over 17.25px lines plus the block's padding (the time line
    // shows only when there is room left under it).
    (e, columnWidthPx) => {
      const textWidthPx = columnWidthPx - 22 - (e.photos?.length ? 34 : 0);
      const lines = titleLineCount(e.title, textWidthPx, 15);
      return lines <= 1 ? 0 : 10 + lines * 17.25;
    },
    laneWidthPx,
    HOUR_HEIGHT,
  ), [timeEvents, laneWidthPx]);

  const nowHour = new Date().getHours();
  const nowMinute = new Date().getMinutes();
  const showNowLine = isToday(date);

  // On open / date switch, scroll to the day's first entry (its hour label at the
  // top), not to four empty night hours (pm audit #7). An empty day opens on now
  // (today) or 08:00.
  useLayoutEffect(() => {
    const applyScroll = () => {
      if (!scrollRef.current || !initialScrollAnchorRef.current) return;
      const now = new Date();
      // On a phone the page scrolls, not this grid: its clientHeight is the whole day.
      const viewportHeight = Math.min(scrollRef.current.clientHeight || 400, window.innerHeight);

      const firstEvent = timeEvents.length > 0
        ? timeEvents.reduce((a, b) => (a.startHour * 60 + a.startMinute) < (b.startHour * 60 + b.startMinute) ? a : b)
        : null;
      let targetPx: number;
      if (firstEvent) {
        targetPx = firstEvent.startHour * HOUR_HEIGHT - 12;
      } else if (showNowLine) {
        targetPx = nowScrollTop(now, HOUR_HEIGHT, viewportHeight);
      } else {
        targetPx = 8 * HOUR_HEIGHT - 12;
      }

      initialScrollAnchorRef.current.style.top = `${Math.max(0, targetPx)}px`;
      // The page scroller has the sticky Calendar header over its top edge.
      const sticky = scrollRef.current.closest('[data-calendar-root]')?.querySelector<HTMLElement>('[data-calendar-sticky]');
      scrollAnchorWithinContainers(initialScrollAnchorRef.current, (el) => (
        el === scrollRef.current || !sticky ? 0 : Math.max(0, sticky.getBoundingClientRect().bottom - el.getBoundingClientRect().top)
      ));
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
  }, [dateStr, showNowLine, timeEvents.length]);

  // Drag-to-create handlers
  const getMinuteFromY = useCallback((clientY: number) => {
    if (!scrollRef.current) return 0;
    const rect = scrollRef.current.getBoundingClientRect();
    const scrollTop = scrollRef.current.scrollTop;
    const y = clientY - rect.top + scrollTop;
    const totalMin = Math.round(y / HOUR_HEIGHT * 60);
    return Math.max(0, Math.min(24 * 60 - 15, Math.round(totalMin / 15) * 15));
  }, []);

  // Creating an event needs a deliberate drag. A plain click used to open a
  // 30-minute draft at once, so the second click of the double-click that
  // opened this day (or any stray tap) created an event.
  const openedAtRef = useRef(Date.now());
  const dragOriginYRef = useRef<number | null>(null);
  // Touch/pen never drag-creates (a drag is a scroll): tap shows a ghost chip,
  // a second tap on it or a ~350ms long-press creates. See useSlotCreateGuard.
  const touchPressRef = useRef(false);
  const createDefault = useCallback((_t: null, startMin: number) => {
    if (!onAddEvent) return;
    const { startMin: s, endMin: en } = defaultSlotRange(startMin);
    onAddEvent(date, Math.floor(s / 60), s % 60, Math.floor(en / 60), en % 60);
  }, [date, onAddEvent]);
  const guard = useSlotCreateGuard<null>(scrollRef, createDefault);
  const { ghost, clearGhost } = guard;

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    if (draftRange) return; // Don't start new drag while popover is open
    if (Date.now() - openedAtRef.current < 400) return; // carry-over from the click that opened Day view
    if (e.pointerType !== 'mouse') {
      touchPressRef.current = true;
      if (onAddEvent) guard.onPressStart(e, null, getMinuteFromY(e.clientY));
      return;
    }
    touchPressRef.current = false;
    const min = getMinuteFromY(e.clientY);
    dragOriginYRef.current = e.clientY;
    setDragStart(min);
    setDragEnd(min);
    isDragging.current = true;
  }, [getMinuteFromY, draftRange, onAddEvent, guard]);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (touchPressRef.current) { guard.onPressMove(e); return; }
    if (!isDragging.current || dragStart === null) return;
    if (dragOriginYRef.current != null && Math.abs(e.clientY - dragOriginYRef.current) < 8) return;
    const min = getMinuteFromY(e.clientY);
    setDragEnd(min);
  }, [dragStart, getMinuteFromY, guard]);

  const handlePointerUp = useCallback(() => {
    if (touchPressRef.current) {
      touchPressRef.current = false;
      guard.onPressEnd();
      return;
    }
    if (!isDragging.current || dragStart === null || dragEnd === null) {
      isDragging.current = false;
      setDragStart(null);
      setDragEnd(null);
      return;
    }
    isDragging.current = false;
    const startMin = Math.min(dragStart, dragEnd);
    const endMin = Math.max(dragStart, dragEnd);
    if (endMin - startMin >= 15 && onAddEvent) {
      // Show draft popover instead of creating immediately
      setDraftRange({ startMin, endMin });
      setDraftTitle('');
      setTimeout(() => draftInputRef.current?.focus(), 100);
    }
    setDragStart(null);
    setDragEnd(null);
  }, [dragStart, dragEnd, onAddEvent, guard]);

  const handlePointerCancel = useCallback(() => {
    touchPressRef.current = false;
    guard.onPressCancel();
    isDragging.current = false;
    setDragStart(null);
    setDragEnd(null);
  }, [guard]);

  const confirmDraft = useCallback(() => {
    if (!draftRange || !onAddEvent) return;
    const title = draftTitle.trim() || (lang === 'zh' ? '新建日程' : 'New Event');
    onAddEvent(date, Math.floor(draftRange.startMin / 60), draftRange.startMin % 60, Math.floor(draftRange.endMin / 60), draftRange.endMin % 60, title);
    setDraftRange(null);
    setDraftTitle('');
  }, [draftRange, draftTitle, date, onAddEvent, lang]);

  const cancelDraft = useCallback(() => {
    setDraftRange(null);
    setDraftTitle('');
  }, []);

  const dragTopPx = dragStart !== null && dragEnd !== null
    ? (Math.min(dragStart, dragEnd) / 60) * HOUR_HEIGHT
    : 0;
  const dragHeightPx = dragStart !== null && dragEnd !== null
    ? (Math.abs(dragEnd - dragStart) / 60) * HOUR_HEIGHT
    : 0;

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <DoodleWobbleDefs />
      {/* Time grid */}
      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto" onScroll={guard.onScroll}>
        <div
          className="relative select-none"
          style={{ height: `${24 * HOUR_HEIGHT}px` }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
        >
          <div
            ref={initialScrollAnchorRef}
            className="pointer-events-none absolute left-0 right-0 h-px opacity-0"
            style={{ top: 0 }}
            aria-hidden="true"
          />
          {/* Hour lines */}
          {HOURS.map(hour => (
            <div
              key={hour}
              className="absolute left-0 right-0 flex"
              style={{ top: `${hour * HOUR_HEIGHT}px`, height: `${HOUR_HEIGHT}px` }}
            >
              <div className="w-14 flex-shrink-0 pr-2 -mt-2 text-right">
                <span className="text-footnote tabular-nums text-muted-foreground">
                  {hour === 0 ? '' : formatClockHM(hour, 0)}
                </span>
              </div>
              <div className="flex-1 border-t border-border/20" />
            </div>
          ))}

          {/* Event blocks */}
          <div ref={lanesRef} className="absolute left-14 right-2 top-0 bottom-0">
            {positioned.map(({ event: e, col, totalCols, heightPx }) => {
              const topPx = (e.startHour * 60 + e.startMinute) / 60 * HOUR_HEIGHT;
              const widthPct = 100 / totalCols;
              const leftPct = col * widthPct;
              const compactCard = heightPx < 48;
              // The time gets its own line only under a title that left room for it.
              const showTimeLine = !compactCard && heightPx - 10 - titleLineCount(e.title, (laneWidthPx / totalCols) - 22 - (e.photos?.length ? 34 : 0), 15) * 17.25 >= 18;
              // A narrow side-by-side block drops its inline time so the title gets the room.
              const showInlineTime = compactCard && totalCols === 1;
              // Same thumb as a Plan timeline block: 20px on a short block, 28px otherwise.
              const thumbSizePx = heightPx >= 44 ? 28 : 20;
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
                  onClick={(ev) => { ev.stopPropagation(); setSelectedEvent(e); }}
                  onPointerDown={(ev) => ev.stopPropagation()}
                >
                  <div data-testid="calendar-block-fill" className="absolute inset-0 overflow-hidden" style={paint.style}>{paint.texture}</div>
                  {paint.outline}
                  {/* The block is tall enough for its whole title (fitColumns): it wraps, never "…". */}
                  <div className="relative z-10 flex h-full items-start gap-1.5 overflow-hidden px-2 py-1">
                    {e.photos?.[0] ? (
                      <StorageImage
                        src={e.photos[0]}
                        alt=""
                        className="flex-shrink-0 rounded-md object-cover border border-background/70 shadow-sm"
                        style={{ width: thumbSizePx, height: thumbSizePx }}
                      />
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <p
                        data-testid="day-block-title"
                        className="flex min-w-0 items-baseline gap-1.5 overflow-hidden leading-[1.15]"
                        // Only whole lines: in a crowded spot the title is never cut through a line.
                        style={{ maxHeight: wholeLinesPx(heightPx - 10, compactCard ? 16.1 : 17.25) }}
                      >
                        <span
                          className="min-w-0"
                          style={{
                            ...paint.titleStyle,
                            fontSize: compactCard ? '14px' : '15px',
                            whiteSpace: 'normal',
                            overflowWrap: 'anywhere',
                          }}
                        >
                          {e.title}
                        </span>
                        {/* A short block puts its time beside the title so it is never clipped. */}
                        {showInlineTime && (
                          <span data-testid="day-block-time-inline" className={cn('flex-shrink-0', paint.metaClassName)} style={{ fontSize: '13px' }}>
                            {formatClockTime(new Date(2000, 0, 1, e.startHour, e.startMinute))}
                          </span>
                        )}
                      </p>
                      {showTimeLine && (
                        <p data-testid="day-block-time" className={paint.metaClassName} style={{ fontSize: '13px' }}>
                          {formatClockTime(new Date(2000, 0, 1, e.startHour, e.startMinute))}
                          {e.durationMinutes > 0 && ` – ${formatClockTime(new Date(2000, 0, 1, e.startHour, e.startMinute + e.durationMinutes))}`}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Ghost chip: first tap on an empty slot; tapping it creates */}
            {ghost && (
              <button
                type="button"
                className="absolute left-0 z-20 h-8 -translate-y-1/2 rounded-full border border-dashed border-primary/50 bg-card px-3 text-footnote font-medium tabular-nums text-primary shadow-sm"
                style={{ top: `${(ghost.minute / 60) * HOUR_HEIGHT}px` }}
                onPointerDown={(ev) => ev.stopPropagation()}
                onClick={(ev) => { ev.stopPropagation(); createDefault(null, ghost.minute); clearGhost(); }}
              >
                + {format(new Date(2000, 0, 1, Math.floor(ghost.minute / 60), ghost.minute % 60), 'HH:mm')}
              </button>
            )}

            {/* Drag preview */}
            {dragStart !== null && dragEnd !== null && Math.abs(dragEnd - dragStart) >= 15 && (
              <div
                className="absolute left-0 right-0 bg-primary/20 border-2 border-primary/40 border-dashed rounded-lg z-20 pointer-events-none flex items-center justify-center"
                style={{ top: `${dragTopPx}px`, height: `${Math.max(dragHeightPx, 15)}px` }}
              >
                <span className="text-xs text-primary font-medium">
                  {formatClockTime(new Date(2000, 0, 1, Math.floor(Math.min(dragStart, dragEnd) / 60), Math.min(dragStart, dragEnd) % 60))}
                  {' – '}
                  {formatClockTime(new Date(2000, 0, 1, Math.floor(Math.max(dragStart, dragEnd) / 60), Math.max(dragStart, dragEnd) % 60))}
                </span>
              </div>
            )}

            {/* Draft event popover */}
            {draftRange && (() => {
              const topPx = (draftRange.startMin / 60) * HOUR_HEIGHT;
              const heightPx = Math.max(28, ((draftRange.endMin - draftRange.startMin) / 60) * HOUR_HEIGHT);
              const startTime = formatClockTime(new Date(2000, 0, 1, Math.floor(draftRange.startMin / 60), draftRange.startMin % 60));
              const endTime = formatClockTime(new Date(2000, 0, 1, Math.floor(draftRange.endMin / 60), draftRange.endMin % 60));
              return (
                <>
                  {/* Highlight block */}
                  <div
                    className="absolute left-0 right-0 bg-primary/15 border-l-3 border-primary rounded-md z-20 pointer-events-none"
                    style={{ top: `${topPx}px`, height: `${heightPx}px` }}
                  />
                  {/* Editor popover */}
                  <div
                    className="absolute left-2 right-2 z-30 bg-card border border-border shadow-xl rounded-xl p-3 space-y-2"
                    style={{ top: `${topPx + heightPx + 4}px` }}
                    onPointerDown={e => e.stopPropagation()}
                  >
                    <p className="text-footnote tabular-nums text-muted-foreground">{startTime} – {endTime}</p>
                    <input
                      ref={draftInputRef}
                      value={draftTitle}
                      onChange={e => setDraftTitle(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' && !isImeEnter(e.nativeEvent)) confirmDraft();
                        if (e.key === 'Escape') cancelDraft();
                      }}
                      placeholder={lang === 'zh' ? '输入日程标题...' : 'Event title...'}
                      className="w-full bg-secondary/50 rounded-lg px-3 py-2 text-subhead focus:outline-none focus:ring-1 focus:ring-primary/30 placeholder:text-muted-foreground/50"
                      autoFocus
                    />
                    <div className="flex items-center gap-2 justify-end">
                      <button onClick={cancelDraft} className="text-footnote px-3 py-1.5 rounded-lg text-muted-foreground hover:bg-secondary transition-colors">
                        {lang === 'zh' ? '取消' : 'Cancel'}
                      </button>
                      <button onClick={confirmDraft} className="text-footnote px-3 py-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors font-medium">
                        {lang === 'zh' ? '创建' : 'Create'}
                      </button>
                    </div>
                  </div>
                </>
              );
            })()}
          </div>

          {/* Now indicator */}
          {showNowLine && (
            <DoodleNowLine
              className="absolute left-14 right-0 z-20"
              style={{ top: `${(nowHour * 60 + nowMinute) / (24 * 60) * 24 * HOUR_HEIGHT}px` }}
            />
          )}
        </div>
      </div>

      {/* Click outside to cancel draft */}
      {draftRange && (
        <div className="fixed inset-0 z-20" onClick={cancelDraft} onPointerDown={e => e.stopPropagation()} />
      )}

      {/* Event detail popup */}
      {selectedEvent && (
        <EventDetailPopup
          event={selectedEvent}
          eventDate={format(date, 'yyyy-MM-dd')}
          onClose={() => setSelectedEvent(null)}
          onDelete={onDeleteEvent}
          onRename={onRenameEvent}
        />
      )}
    </div>
  );
}
