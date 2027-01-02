import { useMemo, useState, useCallback } from 'react';
import { format, subDays } from 'date-fns';
import { DayRecord } from '@/types';
import { Todo } from '@/hooks/useTodos';
import { ImportedEvent } from '@/hooks/useImportedEvents';
import { EventDetailPopup, type CalendarEvent } from '@/components/Calendar/EventDetailPopup';
import { PlanTimelineView } from '@/components/views/PlanTimelineView';
import { todoIdFromBlockId, type TimeBlock } from '@/components/views/planTimeline/planTimelinePrimitives';

interface DayViewProps {
  date: Date;
  dayRecords: Map<string, DayRecord>;
  todos: Todo[];
  importedEvents: ImportedEvent[];
  onAddEvent?: (date: Date, startHour: number, startMinute: number, endHour: number, endMinute: number, title?: string) => void;
  onDeleteEvent?: (id: string, type: 'moment' | 'todo' | 'imported') => void;
  onRenameEvent?: (id: string, type: 'moment' | 'todo' | 'imported', newTitle: string) => void;
}

/** The record a timeline block stands for, in the shape the Calendar event card reads. */
function blockToEvent(block: TimeBlock, moments: DayRecord['moments'], importedEvents: ImportedEvent[]): CalendarEvent {
  const startMin = Math.max(0, block.startMin);
  const base = {
    title: block.title,
    startHour: Math.floor(startMin / 60),
    startMinute: startMin % 60,
    durationMinutes: Math.max(0, Math.round(block.endMin - startMin)),
    emoji: block.emoji,
    photos: block.photos?.length ? block.photos : undefined,
    tags: block.tags,
  };
  if (block.source === 'imported') {
    const id = block.id.replace(/^(tail-)?imported-/, '');
    const ev = importedEvents.find(e => e.id === id);
    return { ...base, id, type: 'imported', location: ev?.location || undefined, description: ev?.description || undefined };
  }
  if (block.source === 'moment') {
    const id = block.id.replace(/^(tail-)?moment-/, '');
    const m = moments.find(x => x.id === id);
    return { ...base, id, type: 'moment', location: m?.location?.name };
  }
  return { ...base, id: todoIdFromBlockId(block.id), type: 'todo' };
}

/**
 * Calendar › Day: the same timeline as Day › Timeline (pm audit #7), in its
 * calendar mode. A tap on a block opens the Calendar event card; dragging (or,
 * on touch, press-and-hold) on empty time creates an event.
 */
export function DayView({ date, dayRecords, todos, importedEvents, onAddEvent, onDeleteEvent, onRenameEvent }: DayViewProps) {
  const dateStr = format(date, 'yyyy-MM-dd');
  const prevStr = format(subDays(date, 1), 'yyyy-MM-dd');
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);

  const moments = useMemo(() => dayRecords.get(dateStr)?.moments ?? [], [dayRecords, dateStr]);
  const prevDayMoments = useMemo(() => dayRecords.get(prevStr)?.moments ?? [], [dayRecords, prevStr]);
  const dayTodos = useMemo(() => todos.filter(t => t.date === dateStr), [todos, dateStr]);
  const prevDayTodos = useMemo(() => todos.filter(t => t.date === prevStr), [todos, prevStr]);

  const onOpenBlock = useCallback((block: TimeBlock) => {
    setSelectedEvent(blockToEvent(block, [...moments, ...prevDayMoments], importedEvents));
  }, [moments, prevDayMoments, importedEvents]);

  const onCreateRange = useCallback((startISO: string, endISO: string, title: string) => {
    if (!onAddEvent) return;
    const s = new Date(startISO);
    const e = new Date(endISO);
    // A range that ends at 24:00 is stored as 00:00 of the next day; keep it on this day.
    const endsAtMidnight = format(e, 'yyyy-MM-dd') !== dateStr;
    onAddEvent(date, s.getHours(), s.getMinutes(), endsAtMidnight ? 23 : e.getHours(), endsAtMidnight ? 59 : e.getMinutes(), title);
  }, [onAddEvent, date, dateStr]);

  const calendarMode = useMemo(
    () => ({ onOpenBlock, onCreateRange: onAddEvent ? onCreateRange : undefined }),
    [onOpenBlock, onCreateRange, onAddEvent],
  );

  return (
    <div data-testid="calendar-day-timeline" className="flex min-h-0 flex-1 flex-col">
      <PlanTimelineView
        todos={dayTodos}
        moments={moments}
        importedEvents={importedEvents}
        prevDayTodos={prevDayTodos}
        prevDayMoments={prevDayMoments}
        date={dateStr}
        calendarMode={calendarMode}
      />
      {/* Always rendered so the card plays its close animation. */}
      <EventDetailPopup
        event={selectedEvent}
        eventDate={dateStr}
        onClose={() => setSelectedEvent(null)}
        onDelete={onDeleteEvent}
        onRename={onRenameEvent}
      />
    </div>
  );
}
