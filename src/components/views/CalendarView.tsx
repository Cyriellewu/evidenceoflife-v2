import { useState, useMemo, useCallback, useEffect, useRef, type CSSProperties } from 'react';
import { useGazetteerReady } from '@/hooks/useGazetteerReady';
import { parseSubtitleDetail } from '@/components/views/today/todayHelpers';
import { keepsakePostmarkFor, placeCaptionFor } from '@/components/views/today/keepsakePostmark';
import { createPortal } from 'react-dom';
import { supabase } from '@/integrations/supabase/client';
import { useDateLocale } from '@/hooks/useDateLocale';
import { 
  format, 
  startOfMonth, 
  endOfMonth, 
  startOfWeek, 
  endOfWeek, 
  eachDayOfInterval,
  isSameMonth,
  isToday,
  addWeeks,
  addDays,
  startOfYear,
  endOfYear,
  eachMonthOfInterval,
  getYear,
  parseISO,
  isSameDay,
} from 'date-fns';
import { ChevronLeft, ChevronRight, Search, X, Upload, Trash2, MoreHorizontal } from 'lucide-react';
import { MonthDayCell } from '@/components/Calendar/MonthDayCell';
import { focusedMinutes } from '@/lib/dayTime';
import { MonthDayPage, type DayPageItem } from '@/components/Calendar/MonthDayPage';
import { DayDetailSheet } from '@/components/DayDetail/DayDetailSheet';
import { DayRecord, Moment } from '@/types';
import { Todo } from '@/hooks/useTodos';
import { cn } from '@/lib/utils';
import { useImportedEvents } from '@/hooks/useImportedEvents';
import { useAuth } from '@/hooks/useAuth';
import { anchoredToday } from '@/lib/demoAnchor';
import { ICSImportManager } from '@/components/views/ICSImportManager';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { ViewSwitcher } from '@/components/Calendar/ViewSwitcher';
import { useLanguage } from '@/hooks/useLanguage';
import { DayView } from '@/components/Calendar/DayView';
import { WeekView } from '@/components/Calendar/WeekView';
import { useIsDarkMode } from '@/hooks/useIsDarkMode';
import { getActivityAccentColor } from '@/lib/activityColors';
import { useWorkTypes } from '@/hooks/useWorkTypes';
import { WORK_TYPE_META } from '@/lib/workType';
import { useIsMobile } from '@/hooks/use-mobile';
import { momentTitle } from '@/components/views/today/todayHelpers';
import { DoodleBlob, DoodleCircle, DoodleUnderline } from '@/components/DoodleCircle';
import { EventDetailPopup, type CalendarEvent } from '@/components/Calendar/EventDetailPopup';
import { useHeaderHideOnScroll } from '@/components/Calendar/useHeaderHideOnScroll';
import { dayBlobStyle, dayCategories } from '@/components/Calendar/dayBlob';
import { autoClassifyTag } from '@/lib/autoTag';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useSwipeGesture } from '@/hooks/useSwipeGesture';
import { stepMonth, viewSlideDirection, type CalendarViewMode } from '@/lib/calendarSwipe';
import { getCalendarType } from '@/lib/calendarType';
import { dayStackPhotos, stepFocusDay } from '@/lib/calendarMonth';
import { mergeFocusSessionsIntoTasks } from '@/lib/focusSessionMerge';

type DayEventChip = DayPageItem;

interface CalendarViewProps {
  dayRecords: Map<string, DayRecord>;
  getMomentsForDate: (date: string) => Moment[];
  onAddMoment?: (data: {
    date: string;
    text?: string;
    emoji?: string;
    photos: string[];
    links?: import('@/types').MomentLinkPreview[];
    location?: { name: string; lat: number; lng: number; category: 'restaurant' | 'coffee' | 'grocery' | 'park' | 'museum' | 'other' };
  }) => void;
  onEditMoment?: (id: string, data: Partial<Moment>) => void;
  onDeleteMoment?: (id: string) => void;
  onUpdateTodo?: (id: string, updates: Partial<Todo>) => void;
  onDeleteTodo?: (id: string) => void;
  todos?: Todo[];
  onViewDues?: () => void;
  /** Open deadlines from today on, by yyyy-MM-dd (already loaded by the shell; no query here). */
  dueTitlesByDay?: Map<string, string[]>;
  initialDate?: Date;
  forcedViewMode?: ViewMode;
  onSelectDate?: (date: Date) => void;
}

/** Faint pencil rules between the week rows and day columns of the desktop month wall (decoration only). */
function MonthRules({ weeks }: { weeks: number }) {
  const line = 'pointer-events-none absolute text-foreground/10 overflow-visible';
  const jitter = ['M0 1 C14 0.2 30 1.8 50 1 S86 0.3 100 1.2', 'M0 1.2 C18 1.9 34 0.2 52 1 S84 1.7 100 0.8', 'M0 0.8 C12 1.6 32 0.3 48 1.1 S88 1.4 100 1'];
  return (
    <div data-testid="month-rules" aria-hidden className="pointer-events-none absolute inset-0 hidden lg:block">
      {Array.from({ length: weeks - 1 }, (_, i) => (
        <svg key={`h${i}`} viewBox="0 0 100 2" preserveAspectRatio="none" className={`${line} left-0 h-[3px] w-full`} style={{ top: `${((i + 1) / weeks) * 100}%` }}>
          <path d={jitter[i % 3]} fill="none" stroke="currentColor" strokeWidth={1} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
      ))}
      {Array.from({ length: 6 }, (_, i) => (
        <svg key={`v${i}`} viewBox="0 0 2 100" preserveAspectRatio="none" className={`${line} top-0 h-full w-[3px]`} style={{ left: `${((i + 1) / 7) * 100}%` }}>
          <path d={`M1 0 C${i % 2 ? 1.8 : 0.2} 30 ${i % 2 ? 0.2 : 1.8} 62 1 100`} fill="none" stroke="currentColor" strokeWidth={1} strokeLinecap="round" vectorEffect="non-scaling-stroke" opacity={0.6} />
        </svg>
      ))}
    </div>
  );
}

const weekDays = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const WEEKDAYS_CN = ['日', '一', '二', '三', '四', '五', '六'];
const MONTH_NAMES_CN = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];

type ViewMode = CalendarViewMode;

export function CalendarView({ dayRecords, getMomentsForDate, onAddMoment, onEditMoment, onDeleteMoment, onUpdateTodo, onDeleteTodo, todos = [], onViewDues, dueTitlesByDay, initialDate, forcedViewMode, onSelectDate }: CalendarViewProps) {
  const { formatDate } = useDateLocale();
  const { lang } = useLanguage();
  useGazetteerReady(); // re-render when old coordinate place names can be replaced by a town name
  const isDarkMode = useIsDarkMode();
  const isMobile = useIsMobile();
  const { getWorkType } = useWorkTypes();
  const { user, isDemo, authReady } = useAuth();
  const [currentDate, setCurrentDate] = useState(initialDate ?? new Date());
  /** `?calType=quiet|compact|classic`: how loud the Month view's type is (read once per mount). */
  const [calType] = useState(getCalendarType);
  /** Month-view focus day (Apple List): grid stays compact; agenda lists this day. */
  const [monthFocusDate, setMonthFocusDate] = useState<Date>(() => initialDate ?? new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [showDayDetail, setShowDayDetail] = useState(false);
  /** Month agenda: the one tapped item, shown as a small card. */
  const [openItem, setOpenItem] = useState<DayEventChip | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    if (forcedViewMode) return forcedViewMode;
    const saved = localStorage.getItem('calendar-default-view');
    return (saved === 'day' || saved === 'week' || saved === 'month' || saved === 'year') ? saved : 'month';
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  /** Which way the content should slide in after the last change (cleared by the next render of the same view). */
  const [slide, setSlide] = useState<'month-next' | 'month-prev' | 'month-left' | 'month-right' | 'view-next' | 'view-prev' | undefined>();
  /** Day/Week paging: which way the last swipe went and which page it landed on. */
  const [pageSlide, setPageSlide] = useState<{ key: string; dir: 'left' | 'right' } | undefined>();
  const bodyRef = useRef<HTMLDivElement>(null);
  const switcherHidden = useHeaderHideOnScroll(viewMode);
  const monthGridRef = useRef<HTMLDivElement>(null);
  const dayPageRef = useRef<HTMLElement>(null);
  const dayScrollerRef = useRef<HTMLDivElement>(null);
  /** Which way the last day step went, for the day page's page-turn. */
  const [daySlide, setDaySlide] = useState<'left' | 'right' | undefined>();
  // Phones: the month/week title goes in the top bar's empty centre (like Map).
  const [mobileNavSlot, setMobileNavSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const el = document.getElementById('mobile-nav-center');
    setMobileNavSlot(el && el.offsetParent !== null ? el : null);
  }, []);
  const [showICSManager, setShowICSManager] = useState(false);
  const [rangeTodos, setRangeTodos] = useState<Todo[]>([]);
  const { events: importedEvents, batches, loading: icsLoading, importICS, addManualEvent, updateEvent, deleteBatch, deleteSelected, searchEvents } = useImportedEvents();

  useEffect(() => {
    if (initialDate) {
      setCurrentDate(initialDate);
      setMonthFocusDate(initialDate);
    }
    if (forcedViewMode) setViewMode(forcedViewMode);
  }, [initialDate, forcedViewMode]);

  // Keep month focus inside the visible month (Apple List).
  useEffect(() => {
    if (viewMode !== 'month') return;
    if (!isSameMonth(monthFocusDate, currentDate)) {
      const today = new Date();
      setMonthFocusDate(isSameMonth(today, currentDate) ? today : startOfMonth(currentDate));
    }
  }, [viewMode, currentDate, monthFocusDate]);

  const todoRange = useMemo(() => {
    if (viewMode === 'day') {
      const day = format(currentDate, 'yyyy-MM-dd');
      return { start: day, end: day };
    }

    if (viewMode === 'week') {
      return {
        start: format(startOfWeek(currentDate), 'yyyy-MM-dd'),
        end: format(endOfWeek(currentDate), 'yyyy-MM-dd'),
      };
    }

    if (viewMode === 'month') {
      return {
        start: format(startOfWeek(startOfMonth(currentDate)), 'yyyy-MM-dd'),
        end: format(endOfWeek(endOfMonth(currentDate)), 'yyyy-MM-dd'),
      };
    }

    return {
      start: format(startOfYear(currentDate), 'yyyy-MM-dd'),
      end: format(endOfYear(currentDate), 'yyyy-MM-dd'),
    };
  }, [currentDate, viewMode]);

  useEffect(() => {
    let cancelled = false;

    const fetchRangeTodos = async () => {
      if (!authReady) return;

      if (!user || isDemo) {
        setRangeTodos(todos);
        return;
      }

      const { data, error } = await supabase
        .from('todos')
        // eslint-disable-next-line no-restricted-syntax -- prod schema lags migrations (todos/imported_events columns differ from types.ts); an explicit list would 400. See schema-drift follow-up.
        .select('*')
        .gte('date', todoRange.start)
        .lte('date', todoRange.end)
        .order('date', { ascending: true })
        .order('sort_order', { ascending: true });

      if (cancelled) return;

      if (error || !data) {
        setRangeTodos(todos);
        return;
      }

      const filtered = data.filter(t => !(t.due_date && !t.parent_due_id)) as Todo[];
      setRangeTodos(filtered);
    };

    fetchRangeTodos();
    return () => { cancelled = true; };
  }, [authReady, isDemo, user, todoRange.start, todoRange.end, todos]);

  const effectiveTodos = useMemo(() => {
    const merged = new Map<string, Todo>();
    rangeTodos.forEach(todo => merged.set(todo.id, todo));
    todos.forEach(todo => merged.set(todo.id, todo));
    return Array.from(merged.values());
  }, [rangeTodos, todos]);

  // Unified event delete handler
  const handleDeleteEvent = useCallback(async (id: string, type: 'moment' | 'todo' | 'imported') => {
    if (type === 'moment') {
      onDeleteMoment?.(id);
    } else if (type === 'todo') {
      onDeleteTodo?.(id);
    } else if (type === 'imported') {
      await deleteSelected([id]);
    }
  }, [onDeleteMoment, onDeleteTodo, deleteSelected]);

  // Unified event rename handler
  const handleRenameEvent = useCallback(async (id: string, type: 'moment' | 'todo' | 'imported', newTitle: string) => {
    if (type === 'moment') {
      onEditMoment?.(id, { text: newTitle });
    } else if (type === 'todo') {
      onUpdateTodo?.(id, { title: newTitle });
    } else if (type === 'imported') {
      await updateEvent(id, { title: newTitle });
    }
  }, [onEditMoment, onUpdateTodo, updateEvent]);

  // Month grid days
  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(currentDate));
    const end = endOfWeek(endOfMonth(currentDate));
    return eachDayOfInterval({ start, end });
  }, [currentDate]);

  // Year grid months
  const months = useMemo(() => {
    const year = getYear(currentDate);
    const start = startOfYear(new Date(year, 0, 1));
    const end = endOfYear(new Date(year, 0, 1));
    return eachMonthOfInterval({ start, end });
  }, [currentDate]);

  const recordedDates = useMemo(() => {
    const set = new Set<string>();
    dayRecords.forEach((_, dateStr) => set.add(dateStr));
    return set;
  }, [dayRecords]);

  // Per-day events for month view (chips + agenda)
  const dayEvents = useMemo(() => {
    const map = new Map<string, DayEventChip[]>();
    const timeOf = (iso?: string | null) => {
      if (!iso) return undefined;
      try { return format(parseISO(iso), 'HH:mm'); } catch { return undefined; }
    };

    // Only surface scheduled or tracked tasks on the calendar; unscheduled
    // backlog items have no time anchor and belong to the task list, not here.
    const listedTodos = effectiveTodos.filter(t =>
      !t.date.startsWith('_due_') && (t.plan_started_at || t.timer_started_at));
    // A task's logged focus sessions are folded into its row (one task, one
    // entry, with the logged time) instead of being listed again as moments.
    const sessionsByDay = new Map<string, ReturnType<typeof mergeFocusSessionsIntoTasks>>();
    dayRecords.forEach((record, dateStr) => {
      sessionsByDay.set(dateStr, mergeFocusSessionsIntoTasks(
        listedTodos.filter(t => t.date === dateStr),
        record.moments,
      ));
    });

    listedTodos.forEach((t) => {
      const existing = map.get(t.date) || [];
      const logged = sessionsByDay.get(t.date)?.byTodo.get(t.id);
      const workType = getWorkType({ entity: 'todo', id: t.id, title: t.title, tags: t.tags });
      const color = getActivityAccentColor({ title: t.title, tags: t.tags, isDarkMode })
        || WORK_TYPE_META[workType]?.color
        || 'hsl(var(--primary))';
      existing.push({
        id: t.id,
        label: t.title,
        color,
        type: 'todo',
        category: t.tags?.[0] || autoClassifyTag(t.title),
        timeLabel: timeOf(t.plan_started_at) || timeOf(t.timer_started_at),
        durationMin: logged ? Math.floor(logged.seconds / 60) || undefined : undefined,
      });
      map.set(t.date, existing);
    });

    dayRecords.forEach((record, dateStr) => {
      const existing = map.get(dateStr) || [];
      const folded = sessionsByDay.get(dateStr)?.hiddenMomentIds;
      record.moments.forEach((m) => {
        if (folded?.has(m.id)) return;
        const hasPhotos = (m.photos?.length ?? 0) > 0;
        const label = m.emoji || (m.text ? momentTitle(m.text).slice(0, 48) : '') || (hasPhotos ? (lang === 'zh' ? '照片' : 'Photo') : '');
        if (!label) return;
        const title = momentTitle(m.text) || m.emoji || '';
        const workType = getWorkType({ entity: 'moment', id: m.id, text: title, tags: m.tags });
        const color = getActivityAccentColor({ title, tags: m.tags, isDarkMode })
          || WORK_TYPE_META[workType]?.color
          || '#D5AE4C';
        const { subtitle, detail } = parseSubtitleDetail(m.text);
        existing.push({
          id: m.id,
          label: subtitle.trim() || m.emoji || label,
          detail: detail?.trim() || undefined,
          color,
          type: 'moment',
          category: m.tags?.[0] || autoClassifyTag(title),
          timeLabel: timeOf(m.timer_started_at) || timeOf(m.createdAt),
          photos: hasPhotos ? m.photos : undefined,
          emoji: m.emoji || undefined,
          durationMin: Math.floor((m.timer_seconds || 0) / 60) || undefined,
          pinned: !!m.isSpecial,
          keepsake: hasPhotos ? keepsakePostmarkFor(m, lang, formatDate) ?? undefined : undefined,
          place: hasPhotos ? placeCaptionFor(m.location, lang) : undefined,
        });
      });
      if (existing.length > 0) map.set(dateStr, existing);
    });

    importedEvents.forEach((ev) => {
      const dateStr = format(parseISO(ev.start_time), 'yyyy-MM-dd');
      const existing = map.get(dateStr) || [];
      existing.push({
        id: ev.id,
        label: ev.title,
        color: getActivityAccentColor({ title: ev.title, fallback: 'hsl(var(--accent))', isDarkMode }) || 'hsl(var(--accent))',
        type: 'imported',
        timeLabel: timeOf(ev.start_time),
      });
      map.set(dateStr, existing);
    });

    return map;
  }, [effectiveTodos, dayRecords, importedEvents, isDarkMode, getWorkType, lang, formatDate]);

  const monthFocusKey = format(monthFocusDate, 'yyyy-MM-dd');
  const monthFocusedMin = useMemo(() => {
    const key = format(monthFocusDate, 'yyyy-MM-dd');
    return focusedMinutes(effectiveTodos, dayRecords.get(key)?.moments ?? [], key);
  }, [monthFocusDate, effectiveTodos, dayRecords]);

  // Chronological, like a day: timed items by time, untimed ones last.
  const monthFocusEvents = useMemo(
    () => [...(dayEvents.get(monthFocusKey) || [])].sort((a, b) =>
      (a.timeLabel ?? '99:99').localeCompare(b.timeLabel ?? '99:99')),
    [dayEvents, monthFocusKey],
  );

  // Up to three photos per day (cover first), only for days of the shown month. These are the
  // paths already loaded with the moments (no extra query); each tile loads
  // lazily through StorageImage's signed URLs (at most three images per cell).
  const stackPhotos = useMemo(() => {
    const map = new Map<string, string[]>();
    if (viewMode !== 'month') return map;
    for (const day of days) {
      if (!isSameMonth(day, currentDate)) continue;
      const key = format(day, 'yyyy-MM-dd');
      const stack = dayStackPhotos(dayRecords.get(key)?.moments);
      if (stack.length > 0) map.set(key, stack);
    }
    return map;
  }, [viewMode, days, currentDate, dayRecords]);

  // Search — smart, multi-term, fuzzy-ish ranking across text, tags, location, type
  const searchResults = useMemo(() => {
    const raw = searchQuery.trim();
    if (!raw) return [];
    const terms = raw.toLowerCase().split(/\s+/).filter(Boolean);

    type Hit = { id: string; date: string; type: 'moment' | 'todo' | 'imported'; text: string; score: number };
    const hits: Hit[] = [];

    // Score a record against all terms; require every term to match somewhere (AND).
    const scoreOf = (haystacks: (string | undefined | null)[]): number => {
      const fields = haystacks.map(h => (h || '').toLowerCase());
      let total = 0;
      for (const term of terms) {
        let best = 0;
        for (const f of fields) {
          if (!f) continue;
          const idx = f.indexOf(term);
          if (idx === -1) continue;
          // whole-word / prefix matches rank higher than mid-string
          const wordBoundary = idx === 0 || /\s/.test(f[idx - 1]);
          const s = wordBoundary ? (idx === 0 ? 3 : 2) : 1;
          if (s > best) best = s;
        }
        if (best === 0) return -1; // this term matched nothing → reject
        total += best;
      }
      return total;
    };

    dayRecords.forEach((record, dateStr) => {
      record.moments.forEach(m => {
        const score = scoreOf([m.text, m.emoji, m.location?.name, ...(m.tags || [])]);
        if (score >= 0) hits.push({ id: m.id, date: dateStr, type: 'moment', text: momentTitle(m.text) || m.emoji || '', score });
      });
    });

    effectiveTodos.forEach(t => {
      if (t.date.startsWith('_due_')) return;
      const score = scoreOf([t.title, ...(t.tags || [])]);
      if (score >= 0) hits.push({ id: t.id, date: t.date, type: 'todo', text: t.title, score });
    });

    importedEvents.forEach(ev => {
      const score = scoreOf([ev.title, ev.description, ev.location]);
      if (score >= 0) {
        const dateStr = format(parseISO(ev.start_time), 'yyyy-MM-dd');
        hits.push({ id: ev.id, date: dateStr, type: 'imported', text: ev.title, score });
      }
    });

    // Higher score first, then most recent date.
    hits.sort((a, b) => b.score - a.score || b.date.localeCompare(a.date));
    return hits.slice(0, 30);
  }, [searchQuery, dayRecords, effectiveTodos, importedEvents]);

  // The single switch point for Day / Week / Month / Year (switcher and swipes).
  const changeViewMode = useCallback((next: ViewMode) => {
    setSlide(`view-${viewSlideDirection(viewMode, next)}`);
    setPageSlide(undefined);
    setViewMode(next);
  }, [viewMode]);

  // `up`/`down` slide vertically (month grid swipe); `sideways` slides horizontally.
  const goMonth = useCallback((dir: 'up' | 'down', sideways = false) => {
    setSlide(sideways ? (dir === 'up' ? 'month-left' : 'month-right') : (dir === 'up' ? 'month-next' : 'month-prev'));
    setCurrentDate(prev => stepMonth(prev, dir));
  }, []);
  const goYear = useCallback((step: 1 | -1) => {
    setSlide(step === 1 ? 'view-next' : 'view-prev');
    setCurrentDate(prev => new Date(getYear(prev) + step, 0, 1));
  }, []);

  // Day / Week paging: `left` = forward in time (new page enters from the right).
  const pageKey = (mode: ViewMode, d: Date) => (mode === 'week' ? `w-${format(startOfWeek(d), 'yyyy-MM-dd')}` : `d-${format(d, 'yyyy-MM-dd')}`);
  const pageTime = useCallback((dir: 'left' | 'right') => {
    const step = dir === 'left' ? 1 : -1;
    const next = viewMode === 'week' ? addWeeks(currentDate, step) : addDays(currentDate, step);
    setPageSlide({ key: pageKey(viewMode, next), dir });
    setCurrentDate(next);
  }, [viewMode, currentDate]);
  const pageSlideAttr = (mode: ViewMode) =>
    pageSlide && pageSlide.key === pageKey(mode, currentDate) ? pageSlide.dir : undefined;

  // Sideways swipe anywhere on the calendar pages through time in every view:
  // a day, a week, a month or a year (left = forward). Views change via the switcher.
  useSwipeGesture(bodyRef, {
    axis: 'x',
    follow: true,
    // The day page pages through days itself.
    ignoreSelector: '[data-day-swipe]',
    onSwipe: (dir) => {
      if (dir !== 'left' && dir !== 'right') return;
      if (viewMode === 'day' || viewMode === 'week') pageTime(dir);
      else if (viewMode === 'month') goMonth(dir === 'left' ? 'up' : 'down', true);
      else goYear(dir === 'left' ? 1 : -1);
    },
  });
  // Day page: one day back or forward; crossing a month edge moves the grid too.
  const stepDay = useCallback((delta: 1 | -1) => {
    const { date, crossesMonth } = stepFocusDay(monthFocusDate, delta);
    setDaySlide(delta === 1 ? 'left' : 'right');
    if (crossesMonth) {
      setSlide(delta === 1 ? 'month-left' : 'month-right');
      setCurrentDate(date);
    }
    setMonthFocusDate(date);
    onSelectDate?.(date);
  }, [monthFocusDate, onSelectDate]);

  // The whole day area (not just the page, which can be short) claims sideways
  // swipes, so a finger there steps the day and never reaches the month swipe.
  useSwipeGesture(dayScrollerRef, {
    axis: 'x',
    enabled: viewMode === 'month',
    onSwipe: (dir) => {
      if (dir === 'left') stepDay(1);
      else if (dir === 'right') stepDay(-1);
    },
  });

  const handleMonthKeyDown = (e: React.KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]')) return;
    e.preventDefault();
    stepDay(e.key === 'ArrowRight' ? 1 : -1);
  };

  const handleDateSelect = (date: Date) => {
    setSelectedDate(date);
    setShowDayDetail(true);
    onSelectDate?.(date);
  };

  const handleMonthSelect = (month: Date) => {
    setCurrentDate(month);
    setViewMode('month');
    onSelectDate?.(month);
  };

  const momentsForSelectedDate = selectedDate 
    ? getMomentsForDate(format(selectedDate, 'yyyy-MM-dd'))
    : [];

  const importedEventsForSelectedDate = selectedDate
    ? importedEvents.filter(e => format(parseISO(e.start_time), 'yyyy-MM-dd') === format(selectedDate, 'yyyy-MM-dd'))
    : [];

  const currentYear = getYear(currentDate);

  const dayEventCount = useMemo(() => {
    if (viewMode !== 'day') return 0;
    const dateStr = format(currentDate, 'yyyy-MM-dd');
    const todosCount = effectiveTodos.filter(t => t.date === dateStr && !t.date.startsWith('_due_')).length;
    const importedCount = importedEvents.filter(e => format(parseISO(e.start_time), 'yyyy-MM-dd') === dateStr).length;
    const record = dayRecords.get(dateStr);
    const momentsCount = record ? record.moments.length : 0;
    return todosCount + importedCount + momentsCount;
  }, [viewMode, currentDate, effectiveTodos, importedEvents, dayRecords]);

  // Navigation helpers
  const navigateBack = () => {
    if (viewMode === 'day' || viewMode === 'week') pageTime('right');
    else if (viewMode === 'month') goMonth('down');
    else setCurrentDate(new Date(currentYear - 1, 0, 1));
  };

  const navigateForward = () => {
    if (viewMode === 'day' || viewMode === 'week') pageTime('left');
    else if (viewMode === 'month') goMonth('up');
    else setCurrentDate(new Date(currentYear + 1, 0, 1));
  };

  const getHeaderTitle = () => {
    if (viewMode === 'day') return format(currentDate, 'MMMM d, yyyy');
    if (viewMode === 'week') {
      const weekStart = startOfWeek(currentDate);
      const weekEnd = endOfWeek(currentDate);
      return `${format(weekStart, 'MMM d')} – ${format(weekEnd, 'MMM d, yyyy')}`;
    }
    if (viewMode === 'month') return formatDate(currentDate, 'MMMM yyyy');
    return `${currentYear}`;
  };

  // Month in the quiet / compact look: small one-line title, no chevrons on phones
  // (swipe pages the month), no date heading over the day page.
  const monthSmall = viewMode === 'month' && calType !== 'classic';

  return (
    <div className="relative flex-1 min-h-full flex flex-col pb-0">
      {/* Phones: stick just under the top bar (safe area + 40px bar + 1px border)
          instead of sliding under its translucent backdrop, which ghosted. */}
      <div className={cn(
        'sticky top-[calc(env(safe-area-inset-top)+41px)] z-20 md:top-0',
        // Month sits on the page itself (its ambient glow), not on a flat slab; a soft blur keeps anything scrolled beneath legible.
        viewMode === 'month' ? 'bg-transparent backdrop-blur-md' : 'bg-background',
      )}>
        {/* Header: title with prev/next, the one view switcher, plus import & search.
            Phones: the switcher takes the top bar's centre (like Plan), so there is
            no second bar of controls above the calendar. */}
        {(() => {
          const titleNav = (
            <div className="flex min-w-0 items-center gap-0.5">
              {monthSmall ? (
                // Month (quiet / compact): one small line, Apple's "2026年 12月": the year
                // muted, the month in ink, same size. No `font-display`: in Chinese
                // `body.lang-zh .font-display` forces 1.5rem over any text-* size.
                <h1 className="min-w-0 truncate whitespace-nowrap py-1 text-headline leading-none">
                  {lang === 'zh' ? (
                    <><span className="font-normal text-muted-foreground">{currentYear}年</span> <span>{currentDate.getMonth() + 1}月</span></>
                  ) : (
                    <><span>{format(currentDate, 'MMMM')}</span> <span className="font-normal text-muted-foreground">{currentYear}</span></>
                  )}
                </h1>
              ) : (
              <span className="relative min-w-0 pb-1">
                <h1 className={cn(
                'min-w-0 truncate whitespace-nowrap font-display font-semibold leading-none tracking-tight',
                mobileNavSlot ? 'text-title3' : 'text-title3 lg:text-title2',
              )}>
                  {getHeaderTitle()}
                </h1>
                {viewMode === 'month' && <DoodleUnderline variant={currentDate.getMonth()} animate={false} strokeWidth={1.6} />}
              </span>
              )}
              {/* Quiet chevrons for Month/Year. Day and Week page by swiping, so on
                  phones they have none; desktop keeps them for mouse and keyboard. */}
 {viewMode !== 'day' && (<>
              <button onClick={navigateBack} aria-label="Previous" className={cn('ml-1.5 flex-shrink-0 rounded-full p-1 text-muted-foreground/70 transition-colors hover:bg-secondary hover:text-foreground', (viewMode === 'week' || monthSmall) && 'hidden md:inline-flex')}>
                <ChevronLeft size={16} />
              </button>
              <button onClick={navigateForward} aria-label="Next" className={cn('flex-shrink-0 rounded-full p-1 text-muted-foreground/70 transition-colors hover:bg-secondary hover:text-foreground', (viewMode === 'week' || monthSmall) && 'hidden md:inline-flex')}>
                <ChevronRight size={16} />
              </button>
              </>)}
            </div>
          );
          const toolButton = 'rounded-full p-2 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground';
          const tools = mobileNavSlot ? (
            // Phones: Search and Import share one overflow menu so nothing runs off the screen.
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" aria-label={lang === 'zh' ? '更多' : 'More'} className={cn(toolButton, 'flex-shrink-0')}>
                  <MoreHorizontal size={18} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[10rem]">
                <DropdownMenuItem onSelect={() => setShowSearch(true)}>
                  <Search size={15} className="mr-2" />{lang === 'zh' ? '搜索' : 'Search'}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setShowICSManager(true)}>
                  <Upload size={15} className="mr-2" />{lang === 'zh' ? '导入日历' : 'Import calendar'}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <div className="flex flex-shrink-0 items-center gap-1">
              {/* Import is occasional; it lives in the header rather than as a
                  primary-colored FAB that covered the event list. */}
              <button
                onClick={() => setShowICSManager(prev => !prev)}
                className={cn(toolButton, showICSManager && 'bg-secondary text-foreground')}
                title={lang === 'zh' ? '导入日历' : 'Import calendar'}
                aria-label={lang === 'zh' ? '导入日历' : 'Import calendar'}
              >
                <Upload size={17} />
              </button>
              <button
                onClick={() => setShowSearch(prev => !prev)}
                aria-label={lang === 'zh' ? '搜索' : 'Search'}
                className={toolButton}
              >
                <Search size={17} />
              </button>
            </div>
          );
          const switcher = (
            <ViewSwitcher viewMode={viewMode} onViewModeChange={changeViewMode} onSetDefault={(mode) => { try { localStorage.setItem('calendar-default-view', mode); } catch { /* private mode */ } }} />
          );
          if (mobileNavSlot) {
            return (
              <>
                {createPortal(
                  <div
                    data-testid="calendar-switcher-wrap"
                    data-hidden={switcherHidden ? 'true' : 'false'}
                    className={cn(
                      'transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none',
                      switcherHidden && 'pointer-events-none -translate-y-2 opacity-0',
                    )}
                  >
                    {switcher}
                  </div>,
                  mobileNavSlot,
                )}
                <div className="flex items-center justify-between gap-2 px-3 pb-1 pt-2">
                  {titleNav}
                  {tools}
                </div>
              </>
            );
          }
          return (
            <>
              {/* One row: title, view switcher, tools. Two stacked rows ate a
                  sixth of the screen before any calendar showed. */}
              <div className="flex items-center justify-between gap-3 px-4 py-1.5 lg:mx-auto lg:max-w-[1480px] lg:px-8">
                {titleNav}
                <div className="flex items-center gap-2">
                  {switcher}
                  {tools}
                </div>
              </div>
            </>
          );
        })()}

        {/* Week view day-column header — sticky so it stays visible while time grid scrolls */}
        {/* Phones write the week as an agenda (WeekAgenda), which carries its own day headings. */}
        {viewMode === 'week' && !isMobile && (() => {
          const wStart = startOfWeek(currentDate);
          const wDays = Array.from({ length: 7 }, (_, i) => addDays(wStart, i));
          return (
            <div className="flex border-b border-border/30">
              <div className="w-12 flex-shrink-0" />
              {wDays.map(day => {
                const dayIsToday = isToday(day);
                return (
                  <button
                    key={format(day, 'yyyy-MM-dd')}
                    onClick={() => { setCurrentDate(day); setViewMode('day'); }}
                    className="flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-1 transition-colors hover:bg-secondary/30 sm:flex-row sm:gap-1.5"
                  >
                    <span className="text-footnote font-medium text-muted-foreground">
                      {lang === 'zh' ? WEEKDAYS_CN[day.getDay()] : format(day, 'EEE')}
                    </span>
                    <span className="relative flex h-7 w-7 items-center justify-center rounded-full text-subhead font-semibold">
                      {format(day, 'd')}
                      {dayIsToday && <DoodleCircle variant={day.getDate()} />}
                    </span>
                  </button>
                );
              })}
            </div>
          );
        })()}

        {/* Search bar */}
        {showSearch && (
          <div className="px-4 pb-2">
            <div className="flex items-center gap-2 bg-card border border-border rounded-xl px-3 py-2">
              <Search size={14} className="text-muted-foreground flex-shrink-0" />
              <input
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder={lang === 'zh' ? '搜索瞬间和任务…' : 'Search moments & tasks...'}
                className="flex-1 bg-transparent text-subhead focus:outline-none placeholder:text-muted-foreground"
                autoFocus
              />
              <button onClick={() => { setShowSearch(false); setSearchQuery(''); }} className="text-muted-foreground hover:text-foreground">
                <X size={14} />
              </button>
            </div>
            {searchQuery.trim() && (
              <div className="mt-2 max-h-60 overflow-y-auto space-y-1">
                {searchResults.length === 0 ? (
                  <p className="text-footnote text-muted-foreground/60 text-center py-3">{lang === 'zh' ? '没有结果' : 'No results'}</p>
                ) : (
                  searchResults.map((r, i) => (
                    <div
                      key={i}
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-secondary transition-colors flex items-center gap-2 group"
                    >
                      <button
                        className="flex items-center gap-2 flex-1 min-w-0"
                        onClick={() => {
                          const d = new Date(r.date + 'T00:00:00');
                          setCurrentDate(d);
                          handleDateSelect(d);
                          setViewMode('month');
                        }}
                      >
                        <span className="text-footnote tabular-nums text-muted-foreground w-24 flex-shrink-0">{r.date}</span>
                        <span className={cn("text-footnote", r.type === 'todo' ? 'text-primary' : 'text-foreground')}>
                          {r.type === 'todo' ? '☑️' : r.type === 'imported' ? '📅' : '📝'}
                        </span>
                        <span className="text-subhead truncate">{r.text}</span>
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); handleDeleteEvent(r.id, r.type); }}
                        className="opacity-0 group-hover:opacity-100 p-1 text-muted-foreground hover:text-destructive transition-all flex-shrink-0"
                        title={lang === 'zh' ? '删除' : 'Delete'}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ICS Import Manager */}
      <Dialog open={showICSManager} onOpenChange={setShowICSManager}>
        <DialogContent className="max-w-md gap-0 rounded-2xl border-primary/30 bg-card p-4 shadow-[0_24px_60px_hsl(var(--primary)/0.22)] [&>button]:hidden">
          <ICSImportManager
            events={importedEvents}
            batches={batches}
            loading={icsLoading}
            onImport={async (file) => {
              const ok = await importICS(file);
              if (ok) setShowICSManager(false);
              return ok;
            }}
            onDeleteBatch={deleteBatch}
            onDeleteSelected={deleteSelected}
            onSearchEvents={searchEvents}
            onClose={() => setShowICSManager(false)}
            onAddManualEvent={addManualEvent}
          />
        </DialogContent>
      </Dialog>

      {/* View content. One sideways swipe handler for the whole body; the keyed
          child replays the slide-in whenever the view changes. */}
      <div ref={bodyRef} data-testid="calendar-body" className="flex min-h-0 flex-1 touch-pan-y flex-col overflow-x-clip">
      <div
        key={viewMode}
        data-cal-slide={slide?.startsWith('view') ? slide : undefined}
        className="flex min-h-0 flex-1 flex-col"
      >
      {viewMode === 'day' && (
        <div key={pageKey('day', currentDate)} data-testid="calendar-page" data-slide={pageSlideAttr('day')} className="flex min-h-0 flex-1 flex-col">
        <DayView
          date={currentDate}
          dayRecords={dayRecords}
          todos={effectiveTodos}
          importedEvents={importedEvents}
          onDeleteEvent={handleDeleteEvent}
          onRenameEvent={handleRenameEvent}
          onAddEvent={async (date, startHour, startMinute, endHour, endMinute, title) => {
            const day = format(date, 'yyyy-MM-dd');
            const startISO = new Date(`${day}T${String(startHour).padStart(2, '0')}:${String(startMinute).padStart(2, '0')}:00`).toISOString();
            const endISO = new Date(`${day}T${String(endHour).padStart(2, '0')}:${String(endMinute).padStart(2, '0')}:00`).toISOString();
            await addManualEvent({ title: title || (lang === 'zh' ? '新建日程' : 'New Event'), startISO, endISO });
          }}
        />
        </div>
      )}

      {viewMode === 'week' && (
        <div key={pageKey('week', currentDate)} data-testid="calendar-page" data-slide={pageSlideAttr('week')} className="flex min-h-0 flex-1 flex-col">
        <WeekView
          agenda={isMobile}
          currentDate={currentDate}
          dayRecords={dayRecords}
          todos={effectiveTodos}
          importedEvents={importedEvents}
          onDeleteEvent={handleDeleteEvent}
          onRenameEvent={handleRenameEvent}
          onDayClick={(day) => {
            setCurrentDate(day);
            setViewMode('day');
          }}
          onTimeSlotClick={(date) => handleDateSelect(date)}
          onAddEvent={async (date, startHour, startMinute, endHour, endMinute, title) => {
            const day = format(date, 'yyyy-MM-dd');
            const startISO = new Date(`${day}T${String(startHour).padStart(2, '0')}:${String(startMinute).padStart(2, '0')}:00`).toISOString();
            const endISO = new Date(`${day}T${String(endHour).padStart(2, '0')}:${String(endMinute).padStart(2, '0')}:00`).toISOString();
            await addManualEvent({ title: title || (lang === 'zh' ? '新建日程' : 'New Event'), startISO, endISO });
          }}
        />
        </div>
      )}

      {viewMode === 'month' && (
        // Wide screens: the wall on the left, the day page beside it, instead of
        // both stretched edge to edge on a 1900px window.
        <div
          onKeyDown={handleMonthKeyDown}
          className="flex min-h-0 flex-1 flex-col pb-[max(5.5rem,calc(4.25rem+env(safe-area-inset-bottom)),var(--timer-pill-reserve,0px))] lg:mx-auto lg:w-full lg:max-w-[1480px] lg:flex-row lg:items-stretch lg:gap-8 lg:px-8 lg:pb-6 lg:pt-2"
        >
          {/* Month wall: each day shows its photo (or a colour patch), the date on top */}
          <div ref={monthGridRef} data-testid="month-grid" className="shrink-0 touch-none px-2 sm:px-3 lg:min-w-0 lg:flex-1 lg:px-0">
            <div
              key={format(currentDate, 'yyyy-MM')}
              data-cal-slide={slide?.startsWith('month') ? slide : undefined}
            >
            <div className="grid grid-cols-7 mb-0.5">
              {(lang === 'zh' ? WEEKDAYS_CN : weekDays).map((day, i) => (
                <div
                  key={i}
                  className={cn(
                    'text-caption text-muted-foreground',
                    calType === 'classic' ? 'px-1.5 py-1.5 text-left lg:px-2' : 'py-1 text-center',
                    calType === 'quiet' && (i === 0 || i === 6) && 'text-muted-foreground/60',
                  )}
                >
                  {day}
                </div>
              ))}
            </div>

            <div
              className="relative grid grid-cols-7 lg:auto-rows-[minmax(4.5rem,calc((100dvh-9.5rem)/var(--cal-weeks)))]"
              style={{ '--cal-weeks': Math.max(1, Math.ceil(days.length / 7)) } as CSSProperties}
            >
              {calType !== 'quiet' && <MonthRules weeks={Math.max(1, Math.ceil(days.length / 7))} />}
              {days.map(day => {
                const dateStr = format(day, 'yyyy-MM-dd');
                const inMonth = isSameMonth(day, currentDate);
                const events = dayEvents.get(dateStr) || [];
                return (
                  <MonthDayCell
                    key={dateStr}
                    day={day}
                    inMonth={inMonth}
                    look={calType}
                    isToday={isToday(day)}
                    isSelected={isSameDay(day, monthFocusDate)}
                    photos={(inMonth && stackPhotos.get(dateStr)) || []}
                    count={events.length}
                    hasDue={inMonth && !!dueTitlesByDay?.has(dateStr)}
                    categories={dayCategories(events)}
                    onSelect={() => {
                      if (!inMonth) return;
                      setDaySlide(undefined);
                      setMonthFocusDate(day);
                      onSelectDate?.(day);
                    }}
                    onOpenDay={() => {
                      if (!inMonth) return;
                      setCurrentDate(day);
                      setViewMode('day');
                    }}
                  />
                );
              })}
            </div>
            </div>
          </div>

          {/* The picked day as a journal page: Recap layout, arrows and swipe step days */}
          <div ref={dayScrollerRef} data-day-swipe data-testid="month-day-scroller" className="mt-2 min-h-0 flex-1 overflow-y-auto overflow-x-clip border-t border-border/35 px-3 pt-2 lg:mt-0 lg:w-[380px] lg:flex-none lg:border-l lg:border-t-0 lg:pl-8 lg:pr-0 lg:pt-1">
            <MonthDayPage
              ref={dayPageRef}
              date={monthFocusDate}
              lang={lang}
              items={monthFocusEvents}
              focusedMin={monthFocusedMin}
              dues={dueTitlesByDay?.get(format(monthFocusDate, 'yyyy-MM-dd'))}
              slide={daySlide}
              look={calType}
              onPrev={() => stepDay(-1)}
              onNext={() => stepDay(1)}
              onOpenItem={setOpenItem}
              onAddToDay={() => handleDateSelect(monthFocusDate)}
            />
          </div>
        </div>
      )}

      {viewMode === 'year' && (
        <>
          {/* Year grid */}
          <div
            key={currentYear}
            data-cal-slide={slide?.startsWith('view') ? slide : undefined}
            className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-6 gap-y-7 px-5 overflow-y-auto flex-1 pb-24 pt-2"
          >            {months.map(month => (
              <YearMiniMonth
                key={format(month, 'yyyy-MM')}
                month={month}
                recordedDates={recordedDates}
                dayEvents={dayEvents}
                lang={lang}
                today={anchoredToday(isDemo)}
                onMonthClick={() => handleMonthSelect(month)}
                onDayClick={(day) => {
                  setCurrentDate(day);
                  setViewMode('day');
                }}
              />
            ))}
          </div>
        </>
      )}

      </div>
      </div>

      {openItem && (() => {
        const [h, m] = (openItem.timeLabel ?? '00:00').split(':').map(Number);
        const ev: CalendarEvent = {
          id: openItem.id,
          title: openItem.label,
          startHour: h || 0,
          startMinute: m || 0,
          durationMinutes: 0,
          type: openItem.type,
          photos: openItem.photos,
          description: openItem.detail,
        };
        return (
          <EventDetailPopup
            event={ev}
            eventDate={format(monthFocusDate, 'yyyy-MM-dd')}
            onClose={() => setOpenItem(null)}
            onDelete={handleDeleteEvent}
            onRename={handleRenameEvent}
          />
        );
      })()}

      <DayDetailSheet
        open={showDayDetail}
        onOpenChange={setShowDayDetail}
        date={selectedDate}
        moments={momentsForSelectedDate}
        importedEvents={importedEventsForSelectedDate}
        onAddMoment={onAddMoment}
      />

    </div>
  );
}

// Year mini month
interface YearMiniMonthProps {
  month: Date;
  recordedDates: Set<string>;
  dayEvents: Map<string, DayEventChip[]>;
  lang: string;
  /** Which day counts as today (the public demo is pinned to its data day). */
  today: Date;
  onMonthClick: () => void;
  onDayClick: (date: Date) => void;
}

function YearMiniMonth({ month, recordedDates, dayEvents, lang, today, onMonthClick, onDayClick }: YearMiniMonthProps) {
  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(month));
    const end = endOfWeek(endOfMonth(month));
    return eachDayOfInterval({ start, end });
  }, [month]);

  const isCurrentMonthCard = isSameMonth(month, today);

  return (
    <div className="flex flex-col">
      <button
        onClick={onMonthClick}
        className={cn(
          'self-start text-subhead font-semibold tracking-tight mb-2 transition-colors hover:opacity-60',
          isCurrentMonthCard ? 'text-primary' : 'text-foreground',
        )}
      >
        <span className="relative inline-block pb-1">
          {format(month, 'MMMM')}
          <DoodleUnderline variant={month.getMonth()} animate={false} strokeWidth={1.6} />
        </span>
      </button>

      <div className="grid grid-cols-7 mb-1">
        {(lang === 'zh' ? WEEKDAYS_CN : ['S','M','T','W','T','F','S']).map((day, i) => (
          <div key={`${day}-${i}`} className="text-center text-caption2 font-medium text-muted-foreground/40">
            {day}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-y-1">
        {days.map((day, i) => {
          const isCurrentMonth = isSameMonth(day, month);
          const dateStr = format(day, 'yyyy-MM-dd');
          const dayEventItems = dayEvents.get(dateStr) || [];
          const hasEvents = dayEventItems.length > 0;
          const blob = dayBlobStyle(dayEventItems);
          const isTodayDate = isSameDay(day, today);

          return (
            <button
              key={i}
              onClick={() => isCurrentMonth && onDayClick(day)}
              disabled={!isCurrentMonth}
              className={cn(
                'relative h-5 flex items-center justify-center text-caption2 transition-colors',
                !isCurrentMonth && 'opacity-0 pointer-events-none',
                isCurrentMonth && !hasEvents && day.getDay() === 0 && 'text-destructive/70',
                isCurrentMonth && !hasEvents && 'text-foreground/80',
                isCurrentMonth && hasEvents && !isTodayDate && 'font-semibold text-foreground',
              )}
            >
              <span className={cn(
                'relative flex h-[18px] w-[18px] items-center justify-center',
                isTodayDate && 'font-semibold text-foreground',
              )}>
                {hasEvents && isCurrentMonth && (
                  <DoodleBlob variant={day.getDate()} level={blob.level} color={blob.color} />
                )}
                <span className="relative">{format(day, 'd')}</span>
                {isTodayDate && <DoodleCircle variant={day.getDate()} strokeWidth={1.6} />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
