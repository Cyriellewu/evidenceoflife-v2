import React, { useState, useMemo, useRef, useCallback, useEffect, useLayoutEffect } from 'react';
import { DoodleEmoji } from '@/components/DoodleEmoji';
import { parseISO, format, isToday as isTodayFn } from 'date-fns';
import { Clock, Check, X, Plus, CalendarDays, Trash2, ArrowLeft, Timer, RotateCcw, Lock } from 'lucide-react';
import { DoodleClock, DoodleNote } from '@/components/DoodleIcons';
import { DETAIL_SEPARATOR, joinTitleNote, uniquePhotoList } from '@/components/views/today/todayHelpers';
import { createPortal } from 'react-dom';
import { cn, isEnterSubmit, isImeEnter } from '@/lib/utils';
import { Todo } from '@/hooks/useTodos';
import { Moment } from '@/types';
import { toast } from 'sonner';
import { ImportedEvent } from '@/hooks/useImportedEvents';
import { useLanguage } from '@/hooks/useLanguage';
import { useWorkTypes } from '@/hooks/useWorkTypes';
import { WORK_TYPE_META } from '@/lib/workType';
import { type Suggestion, type UnfitTask, type ScheduleLane, type DurationHistoryRow } from '@/lib/autoSchedule';
import { useSchedulingHistory } from '@/hooks/useSchedulingHistory';
import { getActivityAccentColor } from '@/lib/activityColors';
import { isElapsedSlot } from '@/lib/elapsedSlot';
import {
  PLAN_TIMELINE_AXIS_START_HOUR as WAKE_HOUR,
  PLAN_TIMELINE_BEDTIME_HOUR as BEDTIME_HOUR,
  PLAN_TIMELINE_BEDTIME_MINUTE as BEDTIME_MINUTE,
  PLAN_TIMELINE_AXIS_START_MIN as WAKE_TOTAL_MIN,
  PLAN_TIMELINE_END_TOTAL_MIN as END_TOTAL_MIN,
  PLAN_TIMELINE_END_HOUR_CONTINUOUS as END_HOUR_CONTINUOUS,
  PLAN_TIMELINE_WAKE_TOTAL_MIN as DAY_WAKE_MIN,
  PLAN_TIMELINE_BED_TOTAL_MIN as DAY_BED_MIN,
} from '@/lib/planTimelineDayBounds';
import {
  DEFAULT_PLAN_TIMELINE_RHYTHM_PRESET_ID,
  getPlanTimelineRhythmPreset,
  presetToNowMarkers,
} from '@/lib/planTimelineRhythmPresets';
import {
  HOUR_HEIGHT,
  NOW_VIEWPORT_ANCHOR,
  PX_PER_MIN,
  DRAG_SNAP_MIN,
  MIN_BLOCK_MIN,
  REST_COLOR,
  SHOW_FREE_TIME_LABELS,
  TIME_RAIL_WIDTH_PX,
  PHONE_TIME_RAIL_WIDTH_PX,
  TIMELINE_CANVAS_LIGHT,
  BLOCK_CORNER_PX,
  ULTRA_SHORT_OUTER_PX,
  DRAG_UNSCHEDULE_MARGIN_PX,
  MAX_TIMELINE_TITLE_FONT_PX,
  MAX_VISIBLE_COLS,
  formatGapMinutesLabel,
  TimelineIntervalPill,
  TimelineGapLabel,
  TimelineTodayRemainingPill,
  TimelineMarginRule,
  TimelineSpineBranch,
  TimelineHourLine,
  TimelineHalfHourLine,
  TimelineSketchVLine,
  TimelineNowLine,
  SPINE_X_PX,
  hourLabel,
  fmtTime,
  localMinuteToISOString,
  snapMinute,
  getSmartDuration,
  getTagColor,
  softenTagForTimeline,
  deepenWarmTimelineColor,
  adjustTagForDarkMode,
  timelineFillGradient,
  timelineBlockShell,
  getTagIcon,
  assignColumns,
  slotKey,
  slotToMin,
  todoIdFromBlockId,
  isBlockTimerActive,
  type TimeBlock,
  type SlotKey,
} from './planTimeline/planTimelinePrimitives';
import { fitTitlesInColumns, titleLineCount, wholeLinesPx } from '@/lib/titleFit';
import { buildPlanBlocks } from './planTimeline/buildPlanBlocks';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { PhotoLightbox } from '@/components/PhotoLightbox';
import { buildPlaceOptions } from '@/components/PlaceChipPicker';
import { EntryEditor, type EntryEditorValues } from '@/components/views/today/EntryEditor';
import { momentEditValues, momentTimeUpdate } from '@/components/views/today/momentEdit';
import { buildTodoEditPatch, todoEditSpan } from '@/components/views/today/todoEdit';
import { StorageImage } from "@/components/StorageImage";
import { SparkleBurst, type CssVarStyle } from './planTimeline/planTimelineSparkle';
import {
  computeAxisStartMin,
  computeResumePointerBlockIds,
  computeSessionContinuationMap,
  computeSessionGapRanges,
  computeSuggestions,
  parseHHMM,
  planElapsedFraction,
} from './planTimeline/planTimelineLayout';
import { getTimelineTheme } from './planTimeline/planTimelineTheme';
import { LONG_PRESS_MS, LONG_PRESS_SLOP_PX, CLEAR_ACTUAL_TIME, BLOCK_OUTLINE_WIDTH, BLOCK_OUTLINE_ALPHA_DARK, BLOCK_OUTLINE_ALPHA_LIGHT, LOGGED_GRAIN_ALPHA_DARK, LOGGED_GRAIN_ALPHA_LIGHT } from './planTimeline/planTimelineConstants';
import { SketchOutline, sketchRadiusCss } from '@/components/doodles/SketchOutline';
import { DoodleBlockOutline, DoodleCrayonOverlay, DoodleHatchOverlay, DoodleTick, DoodleWobbleDefs } from '@/components/DoodleCircle';
import { useIsMobile } from '@/hooks/use-mobile';
import { DoodleNowPointer } from '@/components/doodles';
import { DoodleBar } from '@/components/DoodleProgress';

interface PlanTimelineViewProps {
  todos: Todo[];
  moments: Moment[];
  importedEvents?: ImportedEvent[];
  /** Previous day's todos — used only to render early-morning tails of sessions
   *  that crossed midnight. Read-only. */
  prevDayTodos?: Todo[];
  /** Previous day's moments — same purpose as prevDayTodos. */
  prevDayMoments?: Moment[];
  date?: string; // yyyy-MM-dd, used to determine if viewing today or a past/future day
  /** Calendar › Day renders this same timeline (pm audit #7). Set, it only shows
   *  the day and creates events: no Rest, no auto-plan, no timer, no block drag
   *  or edit. A tap on a block goes to `onOpenBlock` (the Calendar event card);
   *  the free-range card commits through `onCreateRange`. */
  calendarMode?: {
    onOpenBlock: (block: TimeBlock) => void;
    onCreateRange?: (startISO: string, endISO: string, title: string) => void;
  };
  /** Required on Plan; Calendar mode writes nothing to todos. */
  onUpdateTodo?: (id: string, updates: Partial<Todo>) => void;
  onAddTodo?: (
    title: string,
    timeSegment: string,
    options?: {
      plan_started_at?: string | null;
      plan_ended_at?: string | null;
      timer_started_at?: string | null;
      timer_ended_at?: string | null;
      timer_seconds?: number;
      is_completed?: boolean;
      progress?: number;
    },
  ) => Promise<unknown>;
  onDropTodo?: (todoId: string, startMin: number) => void;
  onUnscheduleTodo?: (id: string) => void;
  onDeleteTodo?: (id: string) => void;
  onRenameTodo?: (id: string, title: string) => void;
  onStartTimer?: (todoId: string) => void;
  /** Edit a moment row (focus-session or standalone) shown on the timeline. */
  onUpdateMoment?: (id: string, updates: Partial<Moment>) => void;
  /** Remove a moment row shown on the timeline. */
  onDeleteMoment?: (id: string) => void;
  /** Write a move/resize/rename of an editable Google Calendar block straight to Google. */
  onUpdateGoogleEvent?: (eventId: string, patch: { title?: string; start?: string; end?: string }) => Promise<boolean>;
  /** Delete an editable Google Calendar block from Google (the caller confirms first). */
  onDeleteGoogleEvent?: (eventId: string) => Promise<boolean>;
  activeTimerIds?: Set<string>;
  getTimerElapsed?: (todoId: string) => number;
  /** Epoch ms of a running timer's last moment of work: when its current pause
   *  began, or now. A paused live block stops growing there. Omitted = now. */
  getTimerWorkEndMs?: (todoId: string) => number;
  /** Fired when the user STARTS a rest break from the timeline's Rest toggle.
   *  The Plan view uses it to pause every running task timer at once, so a rest
   *  window stops all live clocks together. */
  onRestStart?: () => void;
  /** Fired when the user STOPS the rest break. Symmetric to onRestStart — the
   *  Plan view resumes every timer the rest paused so the clocks pick back up. */
  onRestEnd?: () => void;
  /** Plan page rhythm picker — shifts “now” marker + stays in sync with Execution chart */
  rhythmPresetId?: string;
}

type TodoWithPlanMeta = Todo & { parent_due_id?: string | null; habit_category?: string | null };

/** The timeline scrolls inside the page; its top and bottom edges fade into the paper instead of cutting off hard. */
const TL_EDGE_FADE = {
  WebkitMaskImage: 'linear-gradient(to bottom, transparent 0, #000 14px, #000 calc(100% - 32px), transparent 100%)',
  maskImage: 'linear-gradient(to bottom, transparent 0, #000 14px, #000 calc(100% - 32px), transparent 100%)',
} as const;

const NOOP = () => {};
const NOOP_ASYNC = async () => undefined;

export function PlanTimelineView({ todos, moments, importedEvents, prevDayTodos, prevDayMoments, date, calendarMode, onUpdateTodo = NOOP, onAddTodo = NOOP_ASYNC, onDropTodo, onUnscheduleTodo, onDeleteTodo, onRenameTodo, onStartTimer, onUpdateMoment, onDeleteMoment, onUpdateGoogleEvent, onDeleteGoogleEvent, activeTimerIds, getTimerElapsed, getTimerWorkEndMs, onRestStart, onRestEnd, rhythmPresetId }: PlanTimelineViewProps) {
  const { t, lang } = useLanguage();
  const { getWorkType } = useWorkTypes();
  // Phone: a narrower hour rail and tighter short blocks so titles get the width.
  const isPhone = useIsMobile();
  const railWidthPx = isPhone ? PHONE_TIME_RAIL_WIDTH_PX : TIME_RAIL_WIDTH_PX;
  const tOr = useCallback((key: string, fallback: string) => {
    const translated = t(key);
    return !translated || translated === key ? fallback : translated;
  }, [t]);
  // The timeline always shows plan and actual together. The Plan / Doing
  // toggle is gone; what those modes were for is reachable from Both:
  //   move back to list → the ← button (clears the plan, keeps actual time)
  //   clear actual time  → the ↺ button (keeps the plan)
  //   log actual time    → "Log actual" on a past planned block not started
  // Kept as a widened constant so the shared Both branches stay as they were.
  const displayMode = 'both' as 'plan' | 'actual' | 'both';
  // Auto-plan preview: ghosted placements the user can accept / adjust / dismiss.
  // `null` = not previewing. laneOverrides lets the user flip a task focus↔background.
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null);
  const [unfitTasks, setUnfitTasks] = useState<UnfitTask[]>([]);
  // Phone: the proposal list starts as a one-line summary so ghost blocks stay visible.
  const [autoPanelOpen, setAutoPanelOpen] = useState(() => {
    try { return window.matchMedia('(min-width: 768px)').matches; } catch { return true; }
  });
  // md+: the proposals list lives in the Plan left column (#auto-plan-slot) so it never
  // covers the timeline; hosts without that slot fall back to a floating panel.
  const [wide, setWide] = useState(() => {
    try { return window.matchMedia('(min-width: 768px)').matches; } catch { return true; }
  });
  useEffect(() => {
    let mq: MediaQueryList;
    try { mq = window.matchMedia('(min-width: 768px)'); } catch { return undefined; }
    const on = () => setWide(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  const [autoSlot, setAutoSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setAutoSlot(wide && suggestions ? document.getElementById('auto-plan-slot') : null);
  }, [wide, suggestions]);
  const autoInSlot = wide && !!autoSlot;
  const [laneOverrides, setLaneOverrides] = useState<Record<string, ScheduleLane>>({});
  // Learned habit history (Phase 2): real durations + preferred time-of-day per
  // work type. Degrades to empty (rule-based) when signed out / no history.
  const schedulingHistory = useSchedulingHistory(!calendarMode);
  // Determine if we're viewing today or a different date.
  // Use a stable day key so memo deps don't see a brand-new Date object each render.
  const viewingDateKey = date || format(new Date(), 'yyyy-MM-dd');
  const viewingDate = useMemo(() => new Date(`${viewingDateKey}T00:00:00`), [viewingDateKey]);
  const isViewingToday = isTodayFn(viewingDate);

  // Track dark mode so we can adapt the (light-mode-tuned) hex tag colors to
  // sit harmoniously on a dark canvas. Watches BOTH the manual `.dark` class
  // toggle and the system color-scheme preference.
  const [isDarkMode, setIsDarkMode] = useState(() => {
    if (typeof document === 'undefined') return false;
    if (document.documentElement.classList.contains('dark')) return true;
    if (document.documentElement.classList.contains('light')) return false;
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const recompute = () => {
      const cl = document.documentElement.classList;
      setIsDarkMode(cl.contains('dark') || (!cl.contains('light') && mq.matches));
    };
    recompute();
    mq.addEventListener('change', recompute);
    const observer = new MutationObserver(recompute);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => {
      mq.removeEventListener('change', recompute);
      observer.disconnect();
    };
  }, []);

  const rhythmNowMarkers = useMemo(() => {
    const preset = getPlanTimelineRhythmPreset(rhythmPresetId ?? DEFAULT_PLAN_TIMELINE_RHYTHM_PRESET_ID);
    return presetToNowMarkers(preset, isDarkMode);
  }, [rhythmPresetId, isDarkMode]);

  // Use the same accent source as task rows + focus timer. Keep the raw hue here;
  // the block shell already mixes it into the timeline surface.
  const getThemedTagColor = useCallback(
    (tags?: string[], title?: string) => {
      return getActivityAccentColor({ title, tags, isDarkMode });
    },
    [isDarkMode]
  );

  const theme = useMemo(() => getTimelineTheme(isDarkMode), [isDarkMode]);
  const {
    timelineCanvasBg,
    timelineHourLineColor,
    timelineHalfHourLineColor,
    timelineRailLabelColor,
    timelinePastTint,
    ghostFocusBg,
    ghostFocusEdge,
    ghostBgBg,
    ghostBgEdge,
    suggestionToolbarBg,
    suggestionToolbarBorder,
    suggestionToolbarLabelBg,
    suggestionToolbarLabelFg,
    suggestionToolbarActionBg,
    suggestionToolbarActionBorder,
  } = theme;
  
  const [dragging, setDragging] = useState<{ id: string; target: 'plan' | 'actual' | 'moment' | 'gcal'; edge: 'move' | 'top' | 'bottom'; startY: number; startMin: number; origStart: number; origEnd: number } | null>(null);
  const [confirmDeleteGcal, setConfirmDeleteGcal] = useState<TimeBlock | null>(null);
  const [dragPreview, setDragPreview] = useState<{ startMin: number; endMin: number } | null>(null);
  const [dragOutside, setDragOutside] = useState(false);
  const [slotAddTitle, setSlotAddTitle] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const slotInputRef = useRef<HTMLInputElement>(null);
  const justDraggedRef = useRef(false);
  // For past/future days, treat the entire day as "past" (nowMin = end of day)
  const [nowMin, setNowMin] = useState(() => {
    if (!isViewingToday) return END_TOTAL_MIN;
    const n = new Date();
    return n.getHours() * 60 + n.getMinutes();
  });
  const [nowSec, setNowSec] = useState(() => new Date().getSeconds());
  const nowPreciseMin = isViewingToday ? nowMin + nowSec / 60 : nowMin;
  const nowTimeLabel = fmtTime(nowMin);

  const [selectedSlots, setSelectedSlots] = useState<Set<SlotKey>>(new Set());
  const [customRange, setCustomRange] = useState<{ startMin: number; endMin: number } | null>(null);
  const [startInput, setStartInput] = useState('');
  const [endInput, setEndInput] = useState('');
  const [slotDragging, setSlotDragging] = useState(false);
  const [slotDragMode, setSlotDragMode] = useState<'select' | 'deselect'>('select');
  const [edgeDragging, setEdgeDragging] = useState<'top' | 'bottom' | null>(null);
  const edgeDragStartY = useRef(0);
  const edgeDragOrigRange = useRef<{ startMin: number; endMin: number } | null>(null);
  const [rangeDragging, setRangeDragging] = useState<{ anchorMin: number } | null>(null);
  const [dropIndicatorMin, setDropIndicatorMin] = useState<number | null>(null);
  const [dragTaskTitle, setDragTaskTitle] = useState<string | null>(null);
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [freshDropId, setFreshDropId] = useState<string | null>(null);
  const freshDropTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [editingBlockTitle, setEditingBlockTitle] = useState('');
  const [editingTimeBlockId, setEditingTimeBlockId] = useState<string | null>(null);
  const [editingTimeStart, setEditingTimeStart] = useState('');
  const [editingTimeEnd, setEditingTimeEnd] = useState('');
  const [editingActualBlockId, setEditingActualBlockId] = useState<string | null>(null);
  const [editingActualStart, setEditingActualStart] = useState('');
  const [editingActualEnd, setEditingActualEnd] = useState('');
  const [selectedResumeBlockId, setSelectedResumeBlockId] = useState<string | null>(null);
  // Tapping anywhere outside a block drops the selection so only one toolbar is ever open.
  useEffect(() => {
    if (!selectedResumeBlockId) return;
    const onDown = (e: PointerEvent) => {
      if (!(e.target as HTMLElement | null)?.closest?.('[data-plan-block="true"]')) setSelectedResumeBlockId(null);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [selectedResumeBlockId]);
  const [photoLightbox, setPhotoLightbox] = useState<{ photos: string[]; index: number } | null>(null);
  // Tapping a task or moment block opens the one shared editor (the same one
  // as the Recap): title, note, time, category, tags, delete.
  const [editorBlockId, setEditorBlockId] = useState<string | null>(null);
  const restKey = `eol_rest_${date || format(new Date(), 'yyyy-MM-dd')}`;
  const [restStartMin, setRestStartMinState] = useState<number | null>(() => {
    try { const v = localStorage.getItem(`${restKey}_start`); return v !== null ? parseInt(v, 10) : null; } catch { return null; }
  });
  const [restBlocks, setRestBlocksState] = useState<{ id: string; startMin: number; endMin: number }[]>(() => {
    try {
      const v = localStorage.getItem(`${restKey}_blocks`);
      const parsed: { id: string; startMin: number; endMin: number }[] = v ? JSON.parse(v) : [];
      // Discard any auto-close blocks left by a previous buggy version
      return parsed.filter(b => !b.id.startsWith('rest-auto-'));
    } catch { return []; }
  });
  const setRestStartMin = useCallback((val: number | null) => {
    setRestStartMinState(val);
    try {
      if (val !== null) {
        localStorage.setItem(`${restKey}_start`, String(val));
      } else {
        localStorage.removeItem(`${restKey}_start`);
      }
    } catch {
      // Ignore storage write failures (private mode / quota).
    }
  }, [restKey]);
  const setRestBlocks = useCallback((updater: (prev: { id: string; startMin: number; endMin: number }[]) => { id: string; startMin: number; endMin: number }[]) => {
    setRestBlocksState(prev => {
      const next = updater(prev);
      try {
        localStorage.setItem(`${restKey}_blocks`, JSON.stringify(next));
      } catch {
        // Ignore storage write failures (private mode / quota).
      }
      return next;
    });
  }, [restKey]);
  // Track previous key to detect date navigation; skip on initial mount to avoid overwriting live state
  const prevRestKeyRef = useRef(restKey);
  const initialScrollDateKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (prevRestKeyRef.current === restKey) return;
    prevRestKeyRef.current = restKey;
    try {
      const v = localStorage.getItem(`${restKey}_start`);
      setRestStartMinState(v !== null ? parseInt(v, 10) : null);
    } catch { setRestStartMinState(null); }
    try {
      const v = localStorage.getItem(`${restKey}_blocks`);
      const parsed: { id: string; startMin: number; endMin: number }[] = v ? JSON.parse(v) : [];
      setRestBlocksState(parsed.filter(b => !b.id.startsWith('rest-auto-')));
    } catch { setRestBlocksState([]); }
  }, [restKey]);

  useEffect(() => {
    if (!isViewingToday) {
      setNowMin(END_TOTAL_MIN);
      return;
    }
    const timer = setInterval(() => {
      const n = new Date();
      setNowMin(n.getHours() * 60 + n.getMinutes());
      setNowSec(n.getSeconds());
    }, 1000);
    return () => clearInterval(timer);
  }, [isViewingToday]);

  const planBlocks = useMemo<TimeBlock[]>(
    () => buildPlanBlocks(
      todos, importedEvents, moments, activeTimerIds, getTimerElapsed,
      (prevDayTodos?.length || prevDayMoments?.length)
        ? { todos: prevDayTodos ?? [], moments: prevDayMoments ?? [] }
        : undefined,
      format(viewingDate, 'yyyy-MM-dd'),
    ),
    [todos, importedEvents, moments, activeTimerIds, getTimerElapsed, prevDayTodos, prevDayMoments, viewingDate],
  );

  // Places the user has logged moments at, for the editor's place picker (no new queries).
  const placeOptions = useMemo(() => buildPlaceOptions(undefined, moments), [moments]);
  const editorBlock = useMemo(
    () => (editorBlockId ? planBlocks.find(b => b.id === editorBlockId && (b.source === 'moment' || b.source === 'todo')) ?? null : null),
    [editorBlockId, planBlocks],
  );

  /** Extend the visible axis upward ONLY when a live-running timer that
   *  started yesterday has crossed into today — that block is the only thing
   *  that fills the pre-midnight hours continuously into now. Completed
   *  cross-midnight sessions clamp their tail to 00:00 (see makeTail) and
   *  don't earn extra axis; otherwise 23:xx would show as an empty band above
   *  the tail. `startMin < 0` is the load-bearing signal — a live tail is the
   *  only thing makeTail produces with a negative startMin. */
  const AXIS_LEAD_MIN = 180;
  const axisStartMin = useMemo(
    () => computeAxisStartMin(planBlocks, WAKE_TOTAL_MIN, AXIS_LEAD_MIN),
    [planBlocks],
  );

  // A live (actively-timing) block visually extends down to the "now" line,
  // even though its recorded actual end is only a minute or two in. Column
  // assignment must reserve that on-screen span, otherwise a running task and a
  // later block that visually overlap get placed in the SAME column and stack on
  // top of each other. We extend active blocks' effective end to now purely for
  // the overlap/column computation (rendering still uses the live values).
  // A paused timer's live end is the moment the pause began, on the same axis
  // as "now" (so a pause that began before midnight still lines up).
  const liveEndMinFor = useCallback((todoId: string) => {
    if (!getTimerWorkEndMs) return nowPreciseMin;
    const behindMs = Math.max(0, Date.now() - getTimerWorkEndMs(todoId));
    return nowPreciseMin - behindMs / 60000;
  }, [getTimerWorkEndMs, nowPreciseMin]);

  const blocksForColumns = useMemo(() => {
    if (!activeTimerIds || activeTimerIds.size === 0) return planBlocks;
    return planBlocks.map(b => {
      if (!activeTimerIds.has(b.id)) return b;
      const liveEnd = Math.round(liveEndMinFor(b.id));
      const extendedEnd = Math.max(b.endMin, liveEnd);
      const extendedActualEnd = b.actualEndMin != null ? Math.max(b.actualEndMin, liveEnd) : b.actualEndMin;
      if (extendedEnd === b.endMin && extendedActualEnd === b.actualEndMin) return b;
      return { ...b, endMin: extendedEnd, actualEndMin: extendedActualEnd };
    });
  }, [planBlocks, activeTimerIds, liveEndMinFor]);

  // No truncated titles (pm audit #6): a block too short for its wrapped title
  // grows to hold it, Apple-Calendar style, without ever covering the next block
  // (see fitTitlesInColumns). Without a measured width (first paint, tests) the
  // blocks keep their time-based height.
  const [timelineAreaWidthPx, setTimelineAreaWidthPx] = useState(0);
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;
    const measure = () => setTimelineAreaWidthPx(el.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { positioned, titleFitPx } = useMemo(() => {
    const lanesPx = timelineAreaWidthPx - railWidthPx;
    // Title at 15px over 19px lines, plus the block's padding, icon and photo.
    const needPx = (b: TimeBlock, visibleCols: number) => {
      if (lanesPx <= 0) return 0;
      const laneWidthPx = lanesPx / visibleCols - (visibleCols > 1 ? 6 : 0);
      const iconPx = b.emoji || getTagIcon(b.tags, b.title) ? 22 : 0;
      if (b.source === 'todo') {
        const lines = titleLineCount(b.title?.trim() || 'Untitled', laneWidthPx - 28 - iconPx, 15);
        return lines <= 1 ? 0 : 12 + lines * 19;
      }
      // Calendar events and moments: the photo and icon sit inline, the title flows under them.
      // A tight phone lane gives the photo's room to the title.
      const photoPx = b.photos?.length && !(isPhone && laneWidthPx < 170) ? 26 : 0;
      const lines = titleLineCount(b.title?.trim() || 'Untitled', laneWidthPx - 24, 15, iconPx + photoPx);
      return lines <= 1 ? 0 : 12 + lines * 19;
    };
    const { placed, grownPx } = fitTitlesInColumns(
      grown => assignColumns(blocksForColumns, b => grown(b.id) / PX_PER_MIN),
      p => ({
        id: p.block.id,
        col: p.col,
        cols: p.visibleCols,
        topPx: (Math.min(p.block.startMin, p.block.planStartMin ?? Infinity, p.block.actualStartMin ?? Infinity)) * PX_PER_MIN,
        needPx: needPx(p.block, p.visibleCols),
      }),
    );
    return { positioned: placed, titleFitPx: grownPx };
  }, [blocksForColumns, timelineAreaWidthPx, railWidthPx, isPhone]);

  const blockTitleById = useMemo(() => {
    const map = new Map<string, string>();
    planBlocks.forEach(b => map.set(b.id, b.title));
    return map;
  }, [planBlocks]);

  const sortedPlanBlocks = useMemo(
    () => [...planBlocks].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin),
    [planBlocks],
  );

  // For each resumable todo (partial progress saved), point at the next timeline
  // block the user should continue from: earliest unfinished todo block that
  // still covers "now" or starts in the future. Falls back to the latest past
  // unfinished block when nothing ahead remains.
  const resumePointerBlockIds = useMemo(
    () => computeResumePointerBlockIds(sortedPlanBlocks, todos, nowMin),
    [sortedPlanBlocks, todos, nowMin],
  );

  const lastScheduledEndMin = sortedPlanBlocks.length > 0
    ? sortedPlanBlocks[sortedPlanBlocks.length - 1].endMin
    : null;

  // Tasks sitting in the list with no time yet — candidates for auto-planning.
  // Excludes completed, already-scheduled (plan or running timer), step children
  // and habit rows.
  const unscheduledTodos = useMemo(
    () =>
      todos.filter(
        t => {
          const todoMeta = t as TodoWithPlanMeta;
          return (
            !todoMeta.is_completed &&
            !todoMeta.plan_started_at &&
            !todoMeta.timer_started_at &&
            !todoMeta.parent_due_id &&
            !todoMeta.habit_category
          );
        },
      ),
    [todos],
  );

  const buildSuggestions = useCallback(
    (overrides: Record<string, ScheduleLane>) =>
      computeSuggestions({
        sortedPlanBlocks,
        unscheduledTodos,
        overrides,
        dayStartMin: DAY_WAKE_MIN,
        dayEndMin: DAY_BED_MIN,
        isViewingToday,
        nowMin,
        schedulingHistory,
        today: viewingDateKey,
        lang,
      }),
    [sortedPlanBlocks, unscheduledTodos, isViewingToday, nowMin, schedulingHistory, viewingDateKey, lang],
  );

  const handleAutoPlan = useCallback(() => {
    if (suggestions) {
      setSuggestions(null);
      setLaneOverrides({});
      return;
    }
    const r = buildSuggestions({});
    setSuggestions(r.suggestions);
    setUnfitTasks(r.unfit);
  }, [suggestions, buildSuggestions]);

  const dismissSuggestions = useCallback(() => {
    setSuggestions(null);
    setLaneOverrides({});
  }, []);

  const removeSuggestion = useCallback((todoId: string) => {
    setSuggestions(prev => {
      const next = prev ? prev.filter(x => x.todoId !== todoId) : prev;
      return next && next.length ? next : null;
    });
    setLaneOverrides(prev => {
      if (!(todoId in prev)) return prev;
      const { [todoId]: _removed, ...rest } = prev;
      return rest;
    });
  }, []);

  const acceptSuggestion = useCallback(
    (s: Suggestion) => {
      const d = date || new Date().toISOString().slice(0, 10);
      onUpdateTodo(s.todoId, {
        plan_started_at: localMinuteToISOString(d, s.startMin),
        plan_ended_at: localMinuteToISOString(d, s.endMin),
      });
      removeSuggestion(s.todoId);
    },
    [date, onUpdateTodo, removeSuggestion],
  );

  const acceptAllSuggestions = useCallback(() => {
    if (!suggestions) return;
    const d = date || new Date().toISOString().slice(0, 10);
    suggestions.forEach(s =>
      onUpdateTodo(s.todoId, {
        plan_started_at: localMinuteToISOString(d, s.startMin),
        plan_ended_at: localMinuteToISOString(d, s.endMin),
      }),
    );
    setSuggestions(null);
    setLaneOverrides({});
  }, [suggestions, date, onUpdateTodo]);

  const toggleSuggestionLane = useCallback(
    (todoId: string) => {
      const currentLane =
        laneOverrides[todoId] ??
        suggestions?.find(s => s.todoId === todoId)?.lane ??
        'focus';
      const nextOverrides: Record<string, ScheduleLane> = {
        ...laneOverrides,
        [todoId]: currentLane === 'focus' ? 'background' : 'focus',
      };
      setLaneOverrides(nextOverrides);
      const r = buildSuggestions(nextOverrides);
      setSuggestions(r.suggestions);
      setUnfitTasks(r.unfit);
    },
    [laneOverrides, suggestions, buildSuggestions],
  );

  const hours: number[] = [];
  // Extend axis to 04:00 next day (continuous hour 28) for night-owls.
  // Also extend UPWARD when a prev-day session crossed midnight (axisStartMin < 0).
  const firstHour = Math.floor(axisStartMin / 60);
  for (let h = firstHour; h <= END_HOUR_CONTINUOUS; h++) hours.push(h);

  const minToY = useCallback((minute: number) => {
    const m = Math.max(axisStartMin, Math.min(minute, END_TOTAL_MIN));
    return (m - axisStartMin) * PX_PER_MIN;
  }, [axisStartMin]);

  const yToMin = useCallback((y: number) => {
    return Math.round(axisStartMin + y / PX_PER_MIN);
  }, [axisStartMin]);

  const totalHeight = minToY(END_TOTAL_MIN);

  // Calendar › Day opens on the day's first entry, its hour label at the top
  // (pm audit #7), not on now or on empty night hours.
  const calendarFirstEntryMin = calendarMode && planBlocks.length > 0
    ? Math.min(...planBlocks.map(b => b.startMin))
    : null;
  const calendarScrollKeyRef = useRef<string | null>(null);
  // Calendar › Day: the timeline fills the window below its own top edge instead
  // of Plan's fixed cap, so a phone shows no blank band under it.
  const [calendarMaxHeightPx, setCalendarMaxHeightPx] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!calendarMode) return undefined;
    const measure = () => {
      const el = containerRef.current;
      if (!el) return;
      setCalendarMaxHeightPx(Math.max(360, Math.round(window.innerHeight - el.getBoundingClientRect().top - 8)));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [calendarMode]);
  useEffect(() => {
    if (!calendarMode) return undefined;
    const key = `${viewingDateKey}:${calendarFirstEntryMin ?? 'empty'}`;
    if (calendarScrollKeyRef.current === key) return undefined;
    calendarScrollKeyRef.current = key;
    let attempts = 0;
    let raf = 0;
    const applyScroll = () => {
      const el = containerRef.current;
      if (!el) return;
      const viewportHeight = el.clientHeight || 0;
      if (viewportHeight === 0 && attempts < 8) {
        attempts += 1;
        raf = requestAnimationFrame(applyScroll);
        return;
      }
      const target = calendarFirstEntryMin != null
        ? minToY(Math.floor(calendarFirstEntryMin / 60) * 60) - 12
        : isViewingToday
          ? minToY(nowMin) - viewportHeight * NOW_VIEWPORT_ANCHOR
          : minToY(8 * 60) - 12;
      el.scrollTop = Math.max(0, target);
    };
    raf = requestAnimationFrame(applyScroll);
    return () => cancelAnimationFrame(raf);
    // nowMin is read once, on open; it must not pull the day back every minute.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calendarMode, viewingDateKey, calendarFirstEntryMin, minToY, isViewingToday]);

  useEffect(() => {
    if (!containerRef.current) return;
    if (calendarMode) return;
    if (isViewingToday && initialScrollDateKeyRef.current === viewingDateKey) return;
    if (isViewingToday) initialScrollDateKeyRef.current = viewingDateKey;
    // The container's clientHeight is 0 on the first synchronous tick after
    // mount (layout not settled). Reading nowTop/viewport in that state made
    // the scroll target collapse to nowTop-0 → the whole rail scrolled past
    // the viewport, leaving the user staring at empty morning hours. Retry
    // via rAF until we get a real height (bounded so we can't loop forever).
    let attempts = 0;
    let raf = 0;
    const applyScroll = () => {
      const el = containerRef.current;
      if (!el) return;
      const viewportHeight = el.clientHeight || 0;
      if (viewportHeight === 0 && attempts < 8) {
        attempts += 1;
        raf = requestAnimationFrame(applyScroll);
        return;
      }
      if (isViewingToday) {
        const nowTop = minToY(nowMin);
        const scrollTarget = Math.max(0, nowTop - viewportHeight * NOW_VIEWPORT_ANCHOR);
        el.scrollTop = scrollTarget;
      } else {
        // For past/future days, scroll to 6 AM
        const sixAmTop = minToY(6 * 60);
        el.scrollTop = Math.max(0, sixAmTop);
      }
    };
    raf = requestAnimationFrame(applyScroll);
    return () => cancelAnimationFrame(raf);
  }, [isViewingToday, minToY, nowMin, viewingDateKey, calendarMode]);

  const sessionContinuationMap = useMemo(
    () => computeSessionContinuationMap(positioned, minToY, todos),
    [positioned, minToY, todos],
  );

  /** Free-time gap pills must not stack on same-session continuation chrome
   *  ("1h 1m" + "1h 1m · gap ↓" on the same stretch). */
  const sessionGapRanges = useMemo(
    () => computeSessionGapRanges(sessionContinuationMap),
    [sessionContinuationMap],
  );

  const remainingTimeStr = useMemo(() => {
    const bedMin = BEDTIME_HOUR * 60 + BEDTIME_MINUTE;
    const diff = Math.max(0, bedMin - nowMin);
    return formatGapMinutesLabel(diff);
  }, [nowMin]);

  const allSlots = useMemo(() => {
    const slots: { key: SlotKey; h: number; half: 0 | 30; startMin: number; endMin: number }[] = [];
    const startH = Math.floor(axisStartMin / 60);
    for (let h = startH; h <= END_HOUR_CONTINUOUS; h++) {
      slots.push({ key: slotKey(h, 0), h, half: 0, startMin: h * 60, endMin: h * 60 + 30 });
      if (h < END_HOUR_CONTINUOUS) {
        slots.push({ key: slotKey(h, 30), h, half: 30, startMin: h * 60 + 30, endMin: h * 60 + 60 });
      }
    }
    return slots;
  }, [axisStartMin]);

  const slotRange = useMemo(() => {
    if (selectedSlots.size === 0) return null;
    const sorted = [...selectedSlots].map(k => slotToMin(k)).sort((a, b) => a.start - b.start);
    return { startMin: sorted[0].start, endMin: sorted[sorted.length - 1].end };
  }, [selectedSlots]);

  const selectedRange = customRange ?? slotRange;
  const selectedRangeStartMin = selectedRange?.startMin ?? null;
  const selectedRangeEndMin = selectedRange?.endMin ?? null;
  const hasSelectedRange = selectedRange !== null;

  useEffect(() => {
    if (selectedRangeStartMin == null || selectedRangeEndMin == null) {
      setStartInput('');
      setEndInput('');
      return;
    }
    setStartInput(fmtTime(selectedRangeStartMin));
    setEndInput(fmtTime(selectedRangeEndMin));
  }, [selectedRangeStartMin, selectedRangeEndMin]);

  // Auto-focus the creation card input when selection range appears
  // and dismiss on any click outside the creation card
  useEffect(() => {
    if (hasSelectedRange) {
      requestAnimationFrame(() => slotInputRef.current?.focus());
      const handler = (e: MouseEvent) => {
        const target = e.target as HTMLElement;
        if (target.closest('[data-creation-card="true"]') || target.closest('[data-range-handle="true"]')) return;
        setSlotAddTitle('');
        setSelectedSlots(new Set());
        setCustomRange(null);
      };
      // Use setTimeout to avoid immediately dismissing from the same click
      const timer = setTimeout(() => document.addEventListener('mousedown', handler), 0);
      return () => { clearTimeout(timer); document.removeEventListener('mousedown', handler); };
    }
  }, [hasSelectedRange]);

  const clampSelectionRange = useCallback((start: number, end: number) => {
    const safeStart = Math.max(WAKE_TOTAL_MIN, Math.min(start, END_TOTAL_MIN - 10));
    const safeEnd = Math.max(safeStart + 10, Math.min(end, END_TOTAL_MIN));
    return { startMin: safeStart, endMin: safeEnd };
  }, []);

  const clientYToMin = useCallback((clientY: number) => {
    if (!containerRef.current) return nowMin;
    const rect = containerRef.current.getBoundingClientRect();
    const yInScrollable = clientY - rect.top + containerRef.current.scrollTop;
    return yToMin(yInScrollable);
  }, [nowMin, yToMin]);

  const getBlockEditTarget = useCallback((block: TimeBlock, mode: 'plan' | 'actual' | 'both', isTimerActive: boolean) => {
    if (block.source !== 'todo') return null;
    const hasPlan = block.planStartMin != null;
    // An actual span folded in from logged focus sessions isn't the task's own
    // timer: dragging it would write a second span next to those sessions.
    const hasActual = !!block.hasActual && !block.actualFromSessions;

    if (mode === 'plan') return hasPlan ? 'plan' : null;
    if (mode === 'actual') return hasActual && !isTimerActive ? 'actual' : null;
    // In Both mode, mixed plan+actual blocks should still be editable.
    // Default to editing the actual span because it represents what happened.
    if (hasPlan && hasActual) return !isTimerActive ? 'actual' : null;
    if (hasPlan) return 'plan';
    if (hasActual && !isTimerActive) return 'actual';
    return null;
  }, []);

  // Moment blocks carry their real row id behind a `moment-` prefix on the
  // timeline. Strip it so moment edit/delete hooks receive the DB id.
  const parseMomentBlockId = useCallback((blockId: string) =>
    blockId.startsWith('moment-') ? blockId.slice('moment-'.length) : null, []);

  // Touch: a block only starts moving after a press-and-hold, so a plain swipe
  // over a block still scrolls the day (the canvas is touch-action: pan-y). Without
  // this the browser claimed the gesture and cancelled the pointer after a few px,
  // so blocks could not be dragged on a phone.
  const blockHoldRef = useRef<(() => void) | null>(null);
  const cancelBlockHold = useCallback(() => {
    blockHoldRef.current?.();
    blockHoldRef.current = null;
  }, []);
  useEffect(() => cancelBlockHold, [cancelBlockHold]);

  const handleBlockPointerDown = useCallback((e: React.PointerEvent, block: TimeBlock, edge: 'move' | 'top' | 'bottom') => {
    // Touch + mouse both go through Pointer Events. Mouse-only handlers never
    // received move/up on iOS, so drag-to-reschedule / insert looked broken.
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Calendar › Day shows the day; blocks don't move there.
    if (calendarMode) return;
    // Title tap opens rename — don't steal it as a block move.
    if ((e.target as HTMLElement).closest('[data-block-title="true"]')) return;
    // Hover action buttons (timer, rename, …) must get their click; capturing the
    // pointer here retargeted it to the block, so "start timer" sometimes did nothing.
    if ((e.target as HTMLElement).closest('[data-block-action="true"]')) return;
    // Only Google blocks that are safe to PATCH (gcalEventId) can be dragged.
    if (block.source === 'imported' && !(block.gcalEventId && onUpdateGoogleEvent)) return;

    let target: 'plan' | 'actual' | 'moment' | 'gcal';
    let origStart: number;
    let origEnd: number;
    if (block.source === 'imported') {
      target = 'gcal';
      origStart = block.startMin;
      origEnd = block.endMin;
    } else if (block.source === 'moment') {
      // Moment blocks have a single (actual) span — drag/resize edits that span.
      if (!onUpdateMoment) return;
      target = 'moment';
      origStart = block.startMin;
      origEnd = block.endMin;
    } else {
      const isTimerActive = isBlockTimerActive(block.id, activeTimerIds);
      const editTarget = getBlockEditTarget(block, displayMode, isTimerActive);
      if (!editTarget) return;
      target = editTarget;
      origStart = target === 'actual'
        ? (block.actualStartMin ?? block.startMin)
        : (block.planStartMin ?? block.startMin);
      origEnd = target === 'actual'
        ? (block.actualEndMin ?? block.endMin)
        : (block.planEndMin ?? block.endMin);
    }

    const begin = (clientY: number) => {
      const startMin = clientYToMin(clientY);
      setDragging({ id: block.id, target, edge, startY: clientY, startMin, origStart, origEnd });
      setDragPreview({ startMin: origStart, endMin: origEnd });
    };

    if (e.pointerType !== 'mouse' && edge === 'move') {
      cancelBlockHold();
      const startX = e.clientX;
      const startY = e.clientY;
      const pointerId = e.pointerId;
      const el = e.currentTarget as HTMLElement;
      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > LONG_PRESS_SLOP_PX) cancelBlockHold();
      };
      const onEnd = (ev: PointerEvent) => { if (ev.pointerId === pointerId) cancelBlockHold(); };
      const cleanup = () => {
        window.clearTimeout(timer);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onEnd);
        window.removeEventListener('pointercancel', onEnd);
      };
      const timer = window.setTimeout(() => {
        cleanup();
        blockHoldRef.current = null;
        try { navigator.vibrate?.(10); } catch { /* unsupported */ }
        try { el.setPointerCapture(pointerId); } catch { /* older WebKit or pointer already gone */ }
        begin(startY);
      }, LONG_PRESS_MS);
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onEnd);
      window.addEventListener('pointercancel', onEnd);
      blockHoldRef.current = cleanup;
      return;
    }

    e.preventDefault();
    e.stopPropagation();
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* older WebKit */ }
    begin(e.clientY);
  }, [activeTimerIds, cancelBlockHold, clientYToMin, displayMode, getBlockEditTarget, onUpdateMoment, onUpdateGoogleEvent, calendarMode]);

  const isOutsideTimeline = useCallback((clientX: number, clientY: number) => {
    if (!containerRef.current) return false;
    const rect = containerRef.current.getBoundingClientRect();
    return (
      clientX < rect.left - DRAG_UNSCHEDULE_MARGIN_PX ||
      clientX > rect.right + DRAG_UNSCHEDULE_MARGIN_PX ||
      clientY < rect.top - DRAG_UNSCHEDULE_MARGIN_PX ||
      clientY > rect.bottom + DRAG_UNSCHEDULE_MARGIN_PX
    );
  }, []);

  const updateDragPreview = useCallback((clientX: number, clientY: number) => {
    if (rangeDragging) {
      const currentMin = snapMinute(clientYToMin(clientY));
      const start = Math.min(rangeDragging.anchorMin, currentMin);
      const end = Math.max(rangeDragging.anchorMin, currentMin);
      setCustomRange(clampSelectionRange(start, end));
      return;
    }

    if (!dragging) return;

    // Dragging a whole block out of the timeline means "put it back in the list".
    if (dragging.edge === 'move') {
      const isOutside = isOutsideTimeline(clientX, clientY);
      setDragOutside(isOutside);
      if (isOutside) return; // Don't update preview position when outside
    }

    const currentMin = snapMinute(clientYToMin(clientY));

    let newStart = dragging.origStart;
    let newEnd = dragging.origEnd;

    if (dragging.edge === 'move') {
      const delta = currentMin - dragging.startMin;
      newStart = Math.max(WAKE_TOTAL_MIN, dragging.origStart + delta);
      newEnd = newStart + (dragging.origEnd - dragging.origStart);
      if (newEnd > END_TOTAL_MIN) {
        newEnd = END_TOTAL_MIN;
        newStart = newEnd - (dragging.origEnd - dragging.origStart);
      }
    } else if (dragging.edge === 'top') {
      const deltaMin = (clientY - dragging.startY) / PX_PER_MIN;
      newStart = Math.max(WAKE_TOTAL_MIN, Math.min(snapMinute(dragging.origStart + deltaMin), dragging.origEnd - MIN_BLOCK_MIN));
    } else {
      const deltaMin = (clientY - dragging.startY) / PX_PER_MIN;
      newEnd = Math.max(dragging.origStart + MIN_BLOCK_MIN, Math.min(snapMinute(dragging.origEnd + deltaMin), END_TOTAL_MIN));
    }

    setDragPreview({
      startMin: snapMinute(newStart),
      endMin: snapMinute(newEnd),
    });
  }, [dragging, rangeDragging, clientYToMin, clampSelectionRange, isOutsideTimeline]);

  const handlePointerMove = useCallback((e: React.PointerEvent | PointerEvent) => {
    updateDragPreview(e.clientX, e.clientY);
  }, [updateDragPreview]);

  const handlePointerUp = useCallback((clientX?: number, clientY?: number) => {
    if (rangeDragging) setRangeDragging(null);

    const releasedOutside = dragging && dragPreview
      ? (dragging.edge === 'move' && clientX != null && clientY != null ? isOutsideTimeline(clientX, clientY) : dragOutside)
      : false;
    // A press that never moved the block is a tap, not a drop: write nothing and
    // let the click open the block's editor (a click used to re-save the same
    // span, which logged a past plan as done or stretched a point moment).
    const moved = !!dragging && !!dragPreview
      && (dragPreview.startMin !== dragging.origStart || dragPreview.endMin !== dragging.origEnd);
    if (dragging && dragPreview && (moved || releasedOutside)) {
      justDraggedRef.current = true;
      setTimeout(() => { justDraggedRef.current = false; }, 0);

      // If dragged outside the timeline, act on the block being dragged.
      // In Both mode this can still be a plan frame, so don't key this off the visible tab.
      if (releasedOutside) {
        if (dragging.target === 'gcal') {
          // Dropping a Google event outside the timeline does nothing (no unschedule).
        } else if (dragging.target === 'plan' && onUnscheduleTodo) {
          // Plan frame: move task back to the list.
          onUnscheduleTodo(dragging.id);
        } else if (dragging.target === 'actual') {
          // Actual frame: clear actual time, keep plan.
          onUpdateTodo(dragging.id, CLEAR_ACTUAL_TIME);
        }
      } else {
        const targetDay = date || format(new Date(), 'yyyy-MM-dd');
        const startISO = localMinuteToISOString(targetDay, dragPreview.startMin);
        const endISO = localMinuteToISOString(targetDay, dragPreview.endMin);
        const diffSec = Math.max(0, (dragPreview.endMin - dragPreview.startMin) * 60);

        if (dragging.target === 'gcal') {
          const gcalId = planBlocks.find(b => b.id === dragging.id)?.gcalEventId;
          const moved = dragPreview.startMin !== dragging.origStart || dragPreview.endMin !== dragging.origEnd;
          if (gcalId && moved) void onUpdateGoogleEvent?.(gcalId, { start: startISO, end: endISO });
        } else if (dragging.target === 'moment') {
          const momentId = parseMomentBlockId(dragging.id);
          if (momentId) {
            onUpdateMoment?.(momentId, {
              timer_started_at: startISO,
              timer_ended_at: endISO,
              timer_seconds: diffSec,
            } as Partial<Moment>);
          }
        } else if (dragging.target === 'plan') {
          const todayKey = format(new Date(), 'yyyy-MM-dd');
          const elapsed = isElapsedSlot({
            viewingDate: targetDay,
            today: todayKey,
            boundaryMin: dragPreview.endMin,
            nowMin,
          });
          const isActive = isBlockTimerActive(dragging.id, activeTimerIds);
          if (elapsed && !isActive) {
            onUpdateTodo(dragging.id, {
              timer_started_at: startISO,
              timer_ended_at: endISO,
              timer_seconds: diffSec,
              is_completed: true,
              progress: 100,
              plan_started_at: null,
              plan_ended_at: null,
            });
          } else {
            onUpdateTodo(dragging.id, {
              plan_started_at: startISO,
              plan_ended_at: endISO,
            });
          }
        } else if (dragging.target === 'actual') {
          // 实际模式下视为补记 actual，顺便标记为完成（出现删除线）
          // 但如果当前正在计时，就不要强行写死结束时间
          const isActive = isBlockTimerActive(dragging.id, activeTimerIds);
          if (!isActive) {
            onUpdateTodo(dragging.id, {
              timer_started_at: startISO,
              timer_ended_at: endISO,
              timer_seconds: diffSec,
              is_completed: true,
            });
          }
        }
      }
    }
    setDragging(null);
    setDragPreview(null);
    setDragOutside(false);
  }, [dragging, dragPreview, dragOutside, onUpdateTodo, onUnscheduleTodo, rangeDragging, activeTimerIds, date, isOutsideTimeline, onUpdateMoment, onUpdateGoogleEvent, planBlocks, parseMomentBlockId, nowMin]);

  const applyManualRange = useCallback(() => {
    if (!selectedRange) return;
    const parsedStart = parseHHMM(startInput);
    const parsedEnd = parseHHMM(endInput);
    if (parsedStart == null || parsedEnd == null) return;
    const clampedStart = Math.max(WAKE_TOTAL_MIN, Math.min(parsedStart, END_TOTAL_MIN - 10));
    const clampedEnd = Math.max(clampedStart + 10, Math.min(parsedEnd, END_TOTAL_MIN));
    setCustomRange({ startMin: clampedStart, endMin: clampedEnd });
    const nextSlots = new Set<SlotKey>();
    allSlots.forEach(slot => {
      const overlaps = slot.startMin < clampedEnd && slot.endMin > clampedStart;
      if (overlaps) nextSlots.add(slot.key);
    });
    setSelectedSlots(nextSlots);
  }, [selectedRange, startInput, endInput, allSlots]);

  /** Commit the free-range creation card (Enter / ✓). IME-safe via isEnterSubmit. */
  const confirmSlotCreate = useCallback(() => {
    if (!selectedRange) return false;
    const title = slotAddTitle.trim();
    if (!title) return false;
    const range = selectedRange;
    const targetDay = date || format(new Date(), 'yyyy-MM-dd');
    const startISO = localMinuteToISOString(targetDay, range.startMin);
    const endISO = localMinuteToISOString(targetDay, range.endMin);
    const diffSec = Math.max(0, (range.endMin - range.startMin) * 60);
    const isPastRange = isElapsedSlot({
      viewingDate: targetDay,
      today: format(new Date(), 'yyyy-MM-dd'),
      boundaryMin: range.endMin,
      nowMin,
    });
    setSlotAddTitle('');
    setSelectedSlots(new Set());
    setCustomRange(null);
    if (calendarMode) {
      calendarMode.onCreateRange?.(startISO, endISO, title);
      return true;
    }
    void (async () => {
      if (isPastRange) {
        await onAddTodo(title, 'anytime', {
          timer_started_at: startISO,
          timer_ended_at: endISO,
          timer_seconds: diffSec,
          is_completed: true,
          progress: 100,
        });
      } else {
        await onAddTodo(title, 'anytime', {
          plan_started_at: startISO,
          plan_ended_at: endISO,
        });
      }
    })();
    return true;
  }, [selectedRange, slotAddTitle, date, nowMin, onAddTodo, calendarMode]);

  const handleSaveBlockTime = useCallback((blockId: string) => {
    const parsedStart = parseHHMM(editingTimeStart);
    const parsedEnd = parseHHMM(editingTimeEnd);
    if (parsedStart == null || parsedEnd == null || parsedEnd <= parsedStart) {
      setEditingTimeBlockId(null);
      return;
    }
    const d = date || new Date().toISOString().slice(0, 10);
    const startISO = localMinuteToISOString(d, parsedStart);
    const endISO = localMinuteToISOString(d, parsedEnd);
    const momentId = parseMomentBlockId(blockId);
    if (momentId) {
      // Moments only have an actual span — write it to the timer fields.
      onUpdateMoment?.(momentId, {
        timer_started_at: startISO,
        timer_ended_at: endISO,
        timer_seconds: Math.max(0, (parsedEnd - parsedStart) * 60),
      } as Partial<Moment>);
      setEditingTimeBlockId(null);
      return;
    }
    // A completed block's visible extent is its ACTUAL (timer) span, not the
    // plan. If we only rewrote the plan here, a runaway/over-long actual would
    // keep the block tall no matter what the user typed. So for a completed todo
    // that has a real timer span, rewrite the timer fields too — collapsing the
    // block to exactly the range the user entered.
    const todo = todos.find(t => t.id === blockId);
    const patch: Partial<Todo> = { plan_started_at: startISO, plan_ended_at: endISO };
    if (todo?.is_completed && todo.timer_started_at) {
      patch.timer_started_at = startISO;
      patch.timer_ended_at = endISO;
      patch.timer_seconds = Math.max(0, (parsedEnd - parsedStart) * 60);
    }
    onUpdateTodo(blockId, patch);
    setEditingTimeBlockId(null);
  }, [editingTimeStart, editingTimeEnd, date, onUpdateTodo, onUpdateMoment, parseMomentBlockId, todos]);

  const handleRestToggle = useCallback(() => {
    if (restStartMin !== null) {
      const endMin = Math.max(restStartMin + 5, nowMin);
      setRestBlocks(prev => [...prev, { id: `rest-${Date.now()}`, startMin: restStartMin, endMin }]);
      setRestStartMin(null);
      // Ending the rest break resumes every timer the break paused.
      onRestEnd?.();
    } else {
      setRestStartMin(nowMin);
      // Starting a rest break pauses every running task timer at once — the rest
      // window IS the pause. Owned by PlanView (it holds the pause state).
      onRestStart?.();
    }
  }, [restStartMin, nowMin, onRestStart, onRestEnd, setRestBlocks, setRestStartMin]);

  const handleSaveActualTime = useCallback((blockId: string) => {
    const parsedStart = parseHHMM(editingActualStart);
    const parsedEnd = parseHHMM(editingActualEnd);
    if (parsedStart == null || parsedEnd == null || parsedEnd <= parsedStart) {
      setEditingActualBlockId(null);
      return;
    }
    const d = date || new Date().toISOString().slice(0, 10);
    const startISO = localMinuteToISOString(d, parsedStart);
    const endISO = localMinuteToISOString(d, parsedEnd);
    const diffSec = Math.max(0, (parsedEnd - parsedStart) * 60);
    // 在 Actual 模式下手动录入只补记实际时间；完成状态由 list 手动决定。
    onUpdateTodo(blockId, { timer_started_at: startISO, timer_ended_at: endISO, timer_seconds: diffSec });
    setEditingActualBlockId(null);
  }, [editingActualStart, editingActualEnd, date, onUpdateTodo]);

  const handleEdgeDragStart = useCallback((edge: 'top' | 'bottom', e: React.PointerEvent) => {
    if (!selectedRange) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* older WebKit */ }
    setEdgeDragging(edge);
    edgeDragStartY.current = e.clientY;
    edgeDragOrigRange.current = { ...selectedRange };
  }, [selectedRange]);

  const handleEdgeDragMove = useCallback((e: PointerEvent) => {
    if (!edgeDragging || !edgeDragOrigRange.current || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const yInScrollable = e.clientY - rect.top + containerRef.current.scrollTop;
    const currentMin = yToMin(yInScrollable);
    const base = edgeDragOrigRange.current;
    let newStartMin = base.startMin;
    let newEndMin = base.endMin;
    if (edgeDragging === 'top') {
      newStartMin = Math.max(WAKE_TOTAL_MIN, Math.min(snapMinute(currentMin), base.endMin - MIN_BLOCK_MIN));
    } else {
      newEndMin = Math.min(END_TOTAL_MIN, Math.max(snapMinute(currentMin), base.startMin + MIN_BLOCK_MIN));
    }
    setCustomRange({ startMin: newStartMin, endMin: newEndMin });
    const nextSlots = new Set<SlotKey>();
    allSlots.forEach(slot => {
      const overlaps = slot.startMin < newEndMin && slot.endMin > newStartMin;
      if (overlaps) nextSlots.add(slot.key);
    });
    setSelectedSlots(nextSlots);
  }, [edgeDragging, allSlots, yToMin]);

  const handleEdgeDragEnd = useCallback(() => {
    setEdgeDragging(null);
    edgeDragOrigRange.current = null;
  }, []);

  useEffect(() => {
    if (!edgeDragging) return;
    window.addEventListener('pointermove', handleEdgeDragMove);
    window.addEventListener('pointerup', handleEdgeDragEnd);
    window.addEventListener('pointercancel', handleEdgeDragEnd);
    return () => {
      window.removeEventListener('pointermove', handleEdgeDragMove);
      window.removeEventListener('pointerup', handleEdgeDragEnd);
      window.removeEventListener('pointercancel', handleEdgeDragEnd);
    };
  }, [edgeDragging, handleEdgeDragMove, handleEdgeDragEnd]);

  useEffect(() => {
    const handleDragStart = (event: Event) => {
      const customEvent = event as CustomEvent<{ title?: string; taskId?: string }>;
      setDragTaskTitle(customEvent.detail?.title || null);
      if (customEvent.detail?.taskId) setDragTaskId(customEvent.detail.taskId);
    };
    const handleDragEnd = () => {
      setDragTaskTitle(null);
      setDropIndicatorMin(null);
    };
    window.addEventListener('plan-task-drag-start', handleDragStart as EventListener);
    window.addEventListener('plan-task-drag-end', handleDragEnd);
    return () => {
      window.removeEventListener('plan-task-drag-start', handleDragStart as EventListener);
      window.removeEventListener('plan-task-drag-end', handleDragEnd);
    };
  }, []);

  // Auto-stop rest when a timer starts
  useEffect(() => {
    const handler = () => {
      try {
        const stored = localStorage.getItem(`${restKey}_start`);
        if (stored === null) return;
        const startMin = parseInt(stored, 10);
        if (isNaN(startMin)) return;
        const now = new Date();
        const endMin = Math.max(startMin + 1, now.getHours() * 60 + now.getMinutes());
        setRestBlocks(prev => [...prev, { id: `rest-${Date.now()}`, startMin, endMin }]);
        setRestStartMin(null);
      } catch {
        // Ignore malformed/stale localStorage data.
      }
    };
    window.addEventListener('eol-timer-started', handler);
    return () => window.removeEventListener('eol-timer-started', handler);
  }, [restKey, setRestBlocks, setRestStartMin]);

  // Global pointer listeners for block dragging (so drag-to-unschedule works outside timeline)
  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: PointerEvent) => updateDragPreview(e.clientX, e.clientY);
    const onUp = (e: PointerEvent) => handlePointerUp(e.clientX, e.clientY);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [dragging, handlePointerUp, updateDragPreview]);

  // Touch long-press bookkeeping for starting a range selection.
  const longPressRef = useRef<(() => void) | null>(null);
  const cancelLongPress = useCallback(() => {
    longPressRef.current?.();
    longPressRef.current = null;
  }, []);
  useEffect(() => cancelLongPress, [cancelLongPress]);

  const startRangeSelection = useCallback((clientY: number) => {
    const anchor = clientYToMin(clientY);
    setSelectedSlots(new Set());
    setCustomRange(clampSelectionRange(anchor, anchor + 15));
    setRangeDragging({ anchorMin: anchor });
  }, [clientYToMin, clampSelectionRange]);

  // Once a touch selection has started, stop the page from scrolling under
  // the finger (touch-action is pan-y on the canvas so plain swipes scroll).
  useEffect(() => {
    if (!rangeDragging) return;
    const block = (e: TouchEvent) => { if (e.cancelable) e.preventDefault(); };
    window.addEventListener('touchmove', block, { passive: false });
    return () => window.removeEventListener('touchmove', block);
  }, [rangeDragging]);

  // Same for a block being dragged or resized: once it is held, the finger moves
  // the block, not the page.
  useEffect(() => {
    if (!dragging) return;
    const block = (e: TouchEvent) => { if (e.cancelable) e.preventDefault(); };
    window.addEventListener('touchmove', block, { passive: false });
    return () => window.removeEventListener('touchmove', block);
  }, [dragging]);

  // While creating a free-range selection on the canvas, keep tracking even if the
  // finger leaves the column (common on iPhone).
  useEffect(() => {
    if (!rangeDragging) return;
    const onMove = (e: PointerEvent) => {
      e.preventDefault();
      updateDragPreview(e.clientX, e.clientY);
    };
    const onUp = (e: PointerEvent) => handlePointerUp(e.clientX, e.clientY);
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [rangeDragging, handlePointerUp, updateDragPreview]);

  useEffect(() => {
    return () => {
      if (freshDropTimerRef.current) clearTimeout(freshDropTimerRef.current);
    };
  }, []);

  // Handle external drag & drop from the task list
  const handleTimelineDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    const min = clientYToMin(e.clientY);
    const snapped = snapMinute(min);
    // Only update state when the snapped minute actually changes.
    // dragOver fires ~60Hz; mouse moving 1px within the same 15-min slot
    // should not trigger a full PlanTimelineView re-render.
    setDropIndicatorMin(prev => (prev === snapped ? prev : snapped));
    // dataTransfer.getData often returns "" during dragover in Chromium
    // (security restriction — real data only exposed on drop). Skip if empty
    // to avoid clobbering the id captured via the 'plan-task-drag-start' event.
    const todoId = e.dataTransfer.getData('text/plain');
    if (todoId) setDragTaskId(prev => (prev === todoId ? prev : todoId));
  }, [clientYToMin]);

  const handleTimelineDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    // Chromium sometimes yields "" from getData on drop; fall back to the id
    // captured on drag-start via the plan-task-drag-start event.
    const todoId = e.dataTransfer.getData('text/plain') || dragTaskId;
    if (todoId) {
      const todo = todos.find(t => t.id === todoId);
      const duration = getSmartDuration(todo?.title || '', todo?.tags);
      const min = clientYToMin(e.clientY);
      const snapped = snapMinute(min);
      const clamped = Math.max(WAKE_TOTAL_MIN, Math.min(snapped, END_TOTAL_MIN - duration));
      // For elapsed slots (or Actual mode), log actual time and mark done —
      // dropping onto the past is "I already did this", matching the green
      // ✓ / done preview.
      const todayKey = format(new Date(), 'yyyy-MM-dd');
      const targetDay = date || todayKey;
      const elapsed = isElapsedSlot({
        viewingDate: targetDay,
        today: todayKey,
        boundaryMin: clamped,
        nowMin,
        strict: true,
      });
      const logActualTime = displayMode === 'actual' || elapsed;
      if (logActualTime) {
        const startISO = localMinuteToISOString(targetDay, clamped);
        const endISO = localMinuteToISOString(targetDay, clamped + duration);
        onUpdateTodo(todoId, {
          timer_started_at: startISO,
          timer_ended_at: endISO,
          timer_seconds: duration * 60,
          ...(elapsed ? {
            is_completed: true,
            progress: 100,
            plan_started_at: null,
            plan_ended_at: null,
          } : {}),
        });
      } else {
        onDropTodo?.(todoId, clamped);
      }
      setFreshDropId(todoId);
      if (freshDropTimerRef.current) clearTimeout(freshDropTimerRef.current);
      freshDropTimerRef.current = setTimeout(() => setFreshDropId(null), 840);
    }
    setDropIndicatorMin(null);
    setDragTaskId(null);
  }, [clientYToMin, date, displayMode, dragTaskId, nowMin, onDropTodo, onUpdateTodo, todos]);

  const handleTimelineDragLeave = useCallback((e: React.DragEvent) => {
    // Only clear if leaving the container entirely
    const relatedTarget = e.relatedTarget as HTMLElement | null;
    if (!relatedTarget || !e.currentTarget.contains(relatedTarget)) {
      setDropIndicatorMin(null);
      setDragTaskId(null);
    }
  }, []);

  const handleTimelineWheel = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
    if (calendarMode || !isViewingToday || e.deltaY >= 0 || !containerRef.current) return;

    const container = containerRef.current;
    const viewportHeight = container.clientHeight || 0;
    const nowAnchorScroll = Math.max(0, minToY(nowMin) - viewportHeight * NOW_VIEWPORT_ANCHOR);
    const resistanceBand = 180;
    const resistanceStart = nowAnchorScroll + resistanceBand;

    // Only add resistance when scrolling upward into / across the "now" area.
    if (container.scrollTop > resistanceStart) return;

    e.preventDefault();

    const distanceIntoBand = Math.max(0, resistanceStart - container.scrollTop);
    const t = Math.min(1, distanceIntoBand / resistanceBand);
    const resistance = container.scrollTop <= nowAnchorScroll
      ? 0.24
      : 0.7 - 0.38 * t;

    container.scrollTop += e.deltaY * resistance;
  }, [calendarMode, isViewingToday, minToY, nowMin]);

  // Rename either a todo block or a moment block, routing to the right hook.
  const renameBlock = useCallback((block: TimeBlock, title: string) => {
    const trimmed = title.trim();
    if (!trimmed || trimmed === block.title) return;
    if (block.gcalEventId) {
      void onUpdateGoogleEvent?.(block.gcalEventId, { title: trimmed });
      return;
    }
    const momentId = parseMomentBlockId(block.id);
    if (momentId) {
      // Keep the moment's note: the block title is only the part before it.
      const text = block.note?.trim() ? `${trimmed}${DETAIL_SEPARATOR}${block.note.trim()}` : trimmed;
      onUpdateMoment?.(momentId, { text } as Partial<Moment>);
      return;
    }
    onRenameTodo?.(block.id, trimmed);
  }, [onRenameTodo, onUpdateMoment, onUpdateGoogleEvent, parseMomentBlockId]);

  const displayBlockTitle = useCallback((title: string) => {
    const trimmed = title?.trim();
    if (trimmed) return trimmed;
    return lang === 'zh' ? '未命名' : 'Untitled';
  }, [lang]);

  const renderBlock = (block: TimeBlock, col: number, totalCols: number, visibleCols: number, hiddenSiblingIds: string[], tailRowIndex: number) => {
    const isDraggingThis = dragging?.id === block.id;
    const isImported = block.source === 'imported';
    const isMoment = block.source === 'moment';
    const isTodo = block.source === 'todo';
    // Tail blocks are the post-midnight portion of a previous-day session and
    // carry a synthesized id `tail-<parentId>`. For active-timer / live-badge /
    // parent-todo lookups we resolve back to the original parent id so a timer
    // that started yesterday and is still running lights up on today's tail
    // block too (not just yesterday's head).
    const parentTimerId = todoIdFromBlockId(block.id);
    const isTimerActive = isTodo && activeTimerIds?.has(parentTimerId);
    const blockTodoForTimer = isTodo ? todos.find(td => td.id === parentTimerId) : undefined;
    const showResumeTimerTitle = Boolean(
      blockTodoForTimer &&
      !block.isCompleted &&
      !isTimerActive &&
      (blockTodoForTimer.timer_seconds || 0) > 0 &&
      blockTodoForTimer.timer_ended_at &&
      !blockTodoForTimer.timer_started_at &&
      (blockTodoForTimer.progress ?? 0) > 0 &&
      (blockTodoForTimer.progress ?? 0) < 100
    );
    const canResumeFromHistory = Boolean(
      onStartTimer &&
      blockTodoForTimer &&
      !block.isCompleted &&
      !isTimerActive &&
      (blockTodoForTimer.timer_seconds || 0) > 0 &&
      blockTodoForTimer.timer_ended_at &&
      !blockTodoForTimer.timer_started_at
    );
    const isResumeBlockSelected = selectedResumeBlockId === block.id;
    const showResumePointer = resumePointerBlockIds.has(block.id);
    // Calendar › Day: no resume pointer or progress bar (a Plan control).
    const blockProgressPct = calendarMode ? null :
      blockTodoForTimer &&
      !blockTodoForTimer.is_completed &&
      (blockTodoForTimer.progress ?? 0) > 0 &&
      (blockTodoForTimer.progress ?? 0) < 100
        ? blockTodoForTimer.progress
        : block.progress != null && block.progress > 0 && block.progress < 100
          ? block.progress
          : null;
    const keepActionsVisible = isResumeBlockSelected || !!isTimerActive;
    const editTarget = getBlockEditTarget(block, displayMode, !!isTimerActive);
    const isEditable = !calendarMode && !block.readOnly && (isImported
      ? !!(block.gcalEventId && onUpdateGoogleEvent)
      : isMoment ? !!onUpdateMoment : !!editTarget);
    const isEditingThis = editingBlockId === block.id;

    // Same task across focus-session moments + todo/live strips must share one
    // accent. Moment tags start with `focus-session`, which hashed to a random
    // green while the live todo used work-type purple — look up the parent.
    const sessionParentId = (() => {
      if (isTodo) return parentTimerId;
      const key = block.tags?.find(t => t.startsWith('todo-session:'));
      return key ? key.slice('todo-session:'.length) : null;
    })();
    const sessionParent = sessionParentId
      ? todos.find(td => td.id === sessionParentId) ?? (prevDayTodos || []).find(td => td.id === sessionParentId)
      : undefined;
    const colorTitle = sessionParent?.title || block.title;
    const colorTags = (sessionParent?.tags?.length
      ? sessionParent.tags
      : block.tags?.filter(t => t !== 'focus-session' && !t.startsWith('todo-session:') && t !== 'step-session')
    ) || undefined;
    const tagIcon = getTagIcon(colorTags, colorTitle);
    const workType = isImported
      ? null
      : getWorkType({
          entity: 'todo',
          id: sessionParentId || block.id,
          title: colorTitle,
          tags: colorTags,
        });
    const tagColor = getThemedTagColor(colorTags, colorTitle);
    const workTypeColor = workType ? WORK_TYPE_META[workType]?.color : undefined;
    const accentPaint = tagColor || workTypeColor || (isImported ? '#8B91A8' : 'hsl(var(--primary))');
    const blockColor = accentPaint;
    /** Solid paint for fills — grid lines stay under blocks */
    const canvasBg = timelineCanvasBg;
    /** Dark: cooler elevated graphite base; warm card tokens made orange tasks turn muddy. */
    const blockFillBase = isDarkMode ? 'hsl(240 5% 15%)' : canvasBg;
    const fillGradVariant = isDarkMode ? ('darkTint' as const) : ('default' as const);
    /** Light mode: smaller radius and no left stripe (a 3px bar bent round a 10px
     *  corner read as a crescent). Dark keeps its own hard-won treatment. */
    const blockRadius = isDarkMode ? BLOCK_CORNER_PX : 6;
    /** Each block has its own slightly irregular corners (stable per id): the fill uses these so it matches the pencilled outline. */
    const cornerCss = sketchRadiusCss(block.id, blockRadius);
    const topCornerCss = `${cornerCss.split(' ').slice(0, 2).join(' ')} 0 0`;
    const shellFor = (intensity: 'plan' | 'actual' | 'active' | 'done' | 'ghost') =>
      timelineBlockShell(isDarkMode, blockFillBase, accentPaint, intensity);
    const colorWithAlpha = (alpha: number) => {
      if (/^#[0-9A-Fa-f]{6}$/.test(accentPaint)) return `${accentPaint}${Math.round(alpha * 255).toString(16).padStart(2, '0')}`;
      const cssVar = isImported ? '--accent' : '--primary';
      return `hsl(var(${cssVar}) / ${alpha})`;
    };
    const activeColorWithAlpha = (alpha: number) => colorWithAlpha(alpha);
    /** Surface is near-neutral graphite in dark, so the left bar carries the
     * colour identity — keep it bright rather than dimming it. */
    const edgeAlpha = (a: number) => (isDarkMode ? Math.min(1, a * 1.15) : a * 1.08);
    const tintedCard = (strength: number) =>
      /^#[0-9A-Fa-f]{6}$/.test(accentPaint)
        ? `color-mix(in srgb, ${blockFillBase} ${100 - Math.round(strength * 100)}%, ${accentPaint} ${Math.round(strength * 100)}%)`
        : blockFillBase;
    const tintedBorder = (strength: number) =>
      /^#[0-9A-Fa-f]{6}$/.test(accentPaint)
        ? `color-mix(in srgb, hsl(var(--border)) ${100 - Math.round(strength * 100)}%, ${accentPaint} ${Math.round(strength * 100)}%)`
        : `hsl(var(${isImported ? '--accent' : '--primary'}) / 0.35)`;
    const tintedText = (strength: number) =>
      /^#[0-9A-Fa-f]{6}$/.test(accentPaint)
        ? `color-mix(in srgb, hsl(var(--foreground)) ${100 - Math.round(strength * 100)}%, ${accentPaint} ${Math.round(strength * 100)}%)`
        : 'hsl(var(--foreground))';

    // Side-by-side columns for overlapping blocks, capped at MAX_VISIBLE_COLS.
    // Extras (col >= MAX_VISIBLE_COLS) stack behind col N-1 with a small offset
    // so the user sees "there's more underneath"; interaction is via the +N badge.
    const isOverflowCol = col >= MAX_VISIBLE_COLS;
    const visibleCol = Math.min(col, visibleCols - 1);
    const overflowDepth = isOverflowCol ? col - (MAX_VISIBLE_COLS - 1) : 0;
    const widthPct = 100 / visibleCols;
    const leftPct = visibleCol * widthPct;
    const gap = visibleCols > 1 ? 6 : 0;
    const timelineWidthPx = containerRef.current?.clientWidth ?? 0;
    const blockWidthPx = timelineWidthPx > 0 ? (timelineWidthPx * widthPct) / 100 - gap : 0;
    const hasHiddenSiblings = hiddenSiblingIds.length > 0;
    const hiddenBadgeBg = isDarkMode ? 'hsl(210 15% 88%)' : 'hsl(220 15% 25%)';
    const hiddenBadgeFg = isDarkMode ? 'hsl(220 20% 12%)' : 'hsl(0 0% 100%)';
    const hiddenBadgeTitle = hasHiddenSiblings
      ? (lang === 'zh' ? '同段还有：' : 'Also overlapping: ') +
        hiddenSiblingIds
          .map(id => blockTitleById.get(id) || id)
          .join(' / ')
      : undefined;
    const sessionContinuation = sessionContinuationMap.get(block.id);
    const continuationLabel = sessionContinuation
      ? `${formatGapMinutesLabel(sessionContinuation.gapMin)} · ${lang === 'zh' ? '间隔' : 'gap'} ↓`
      : '';

    // Plan/Actual logic for todo blocks
    const hasPlan = isTodo && block.planStartMin != null;
    const hasActual = isTodo && block.hasActual;
    const isPlanOnly = hasPlan && !hasActual;
    // Calendar › Day shows what happened, not planned vs actual (owner: no "should
    // have"): a logged task draws only its actual span, with no plan frame or delta chip.
    const blockMode: typeof displayMode = calendarMode && hasActual ? 'actual' : displayMode;

    // Live activity must always be visible: a task you're recording right now
    // shouldn't vanish from the timeline just because you're in Plan view.
    if (isTodo && blockMode === 'plan' && !hasPlan && !isTimerActive) {
      return null;
    }

    // For plan-only (no actual started), use plan range for the block
    const planStart = isDraggingThis && dragging?.target === 'plan' && dragPreview
      ? dragPreview.startMin
      : (block.planStartMin ?? block.startMin);
    const planEnd = isDraggingThis && dragging?.target === 'plan' && dragPreview
      ? dragPreview.endMin
      : (block.planEndMin ?? block.endMin);
    const actualStart = isDraggingThis && dragging?.target === 'actual' && dragPreview
      ? dragPreview.startMin
      : (block.actualStartMin ?? block.startMin);
    // While a timer is running the activity is happening *right now*, so the live
    // actual block should always reach the "now" line — never leave a gap below it.
    // We extend to whichever is later: the accumulated focused minutes, or the
    // current wall-clock moment (when viewing today). A paused timer stops at
    // the moment the pause began and grows again after Resume.
    const liveActualEnd = isTimerActive
      ? Math.max(
          actualStart + (getTimerElapsed ? Math.max(1, Math.ceil(getTimerElapsed(parentTimerId) / 60)) : 1),
          isViewingToday ? liveEndMinFor(parentTimerId) : 0,
        )
      : null;
    const baseActualEnd = isDraggingThis && dragging?.target === 'actual' && dragPreview
      ? dragPreview.endMin
      : (block.actualEndMin ?? block.endMin);
    const actualEnd = Math.max(baseActualEnd, liveActualEnd ?? 0);
    const overlapStart = Math.max(planStart, actualStart);
    const overlapEnd = Math.min(planEnd, actualEnd);
    const overlapLen = Math.max(0, overlapEnd - overlapStart);
    const actualLen = Math.max(1, actualEnd - actualStart);
    const overlapRatio = overlapLen / actualLen;

    // When plan and actual are nearly identical, we still keep the planned frame visible
    // so "Both" mode remains structurally consistent. Only the extra planned label/connector
    // logic should quiet down in that case.
    const planActualIdentical = hasPlan && hasActual
      && Math.abs((block.planStartMin ?? 0) - (block.actualStartMin ?? 0)) <= 2
      && Math.abs((block.planEndMin ?? 0) - actualEnd) <= 2;
    const showBothMiniState = blockMode === 'both' && hasPlan && hasActual && !planActualIdentical && overlapRatio < 0.72;

    // How far the actual START drifted from the planned start (minutes).
    // Positive = started later than planned, negative = earlier. This is the
    // single most legible "did I follow my plan?" signal, so we surface it as a
    // small labeled chip on the actual block in Both mode.
    const startDeltaMin = hasPlan && hasActual
      ? Math.round((block.actualStartMin ?? 0) - (block.planStartMin ?? 0))
      : 0;
    const fmtDelta = (mins: number) => {
      const a = Math.abs(mins);
      const h = Math.floor(a / 60);
      const m = a % 60;
      return h > 0 ? (m > 0 ? `${h}h${m}m` : `${h}h`) : `${m}m`;
    };
    const showDeviationChip = blockMode === 'both' && hasPlan && hasActual
      && !planActualIdentical && Math.abs(startDeltaMin) >= 5;

    // Determine what to render based on display mode
    const showPlan = hasPlan && (blockMode === 'plan' || blockMode === 'both');
    // A plan-less task that's actively timing still shows its live actual block,
    // even in Plan view — otherwise "what I'm doing now" disappears.
    const showActual = hasActual && (blockMode === 'actual' || blockMode === 'both' || (isTimerActive && !hasPlan));

    // The outer container uses the widest range visible
    let visibleStart = block.startMin;
    let visibleEnd = block.endMin;
    if (blockMode === 'plan' && hasPlan) { visibleStart = planStart; visibleEnd = planEnd; }
    else if (blockMode === 'actual' && hasActual) { visibleStart = actualStart; visibleEnd = actualEnd; }
    else if (blockMode === 'both' && editTarget === 'plan' && !hasActual) { visibleStart = planStart; visibleEnd = planEnd; }
    else if (blockMode === 'both' && editTarget === 'actual' && !hasPlan) { visibleStart = actualStart; visibleEnd = actualEnd; }

    if (isDraggingThis && dragging?.target === 'gcal' && dragPreview) {
      visibleStart = dragPreview.startMin;
      visibleEnd = dragPreview.endMin;
    }

    const clampedStart = Math.max(visibleStart, axisStartMin);
    const clampedEnd = Math.min(visibleEnd, END_TOTAL_MIN);
    const rawTop = minToY(clampedStart);
    const rawHeight = Math.max(minToY(clampedEnd) - rawTop, 1);
    /** Height the wrapped title needs (0 = one line fits); the block grows to it, never "…". */
    const fitPx = titleFitPx.get(block.id) ?? 0;
    /** Keep plan/actual strip heights close to timeline scale (~20m ≈ px) instead of forcing 20px+ */
    const MIN_PLAN_ACT_BOX_PX = Math.max(12, fitPx);
    const planSegH = Math.max(
      minToY(Math.min(planEnd, END_TOTAL_MIN)) - minToY(Math.max(planStart, axisStartMin)),
      MIN_PLAN_ACT_BOX_PX,
    );
    const actSegH = Math.max(
      minToY(Math.min(actualEnd, END_TOTAL_MIN)) - minToY(Math.max(actualStart, axisStartMin)),
      MIN_PLAN_ACT_BOX_PX,
    );
    /** Todo outer shell was min 40px + thick handles; keep short tasks closer to true timeline height */
    const outerMinH = isTodo ? (isEditable ? 23 : 22) : 28;
    // A grown todo must still contain its grown plan / actual boxes.
    const fitBottomPx = fitPx > 0 && isTodo
      ? Math.max(
          showPlan ? minToY(Math.max(planStart, axisStartMin)) - rawTop + planSegH : 0,
          showActual ? minToY(Math.max(actualStart, axisStartMin)) - rawTop + actSegH : 0,
        )
      : fitPx;
    const height = Math.max(rawHeight, outerMinH, fitBottomPx);
    const shouldAnchorCompletedActualToEnd =
      fitPx === 0 &&
      block.isCompleted &&
      hasActual &&
      !isTimerActive &&
      actualEnd <= nowPreciseMin + 0.75 &&
      (blockMode === 'actual' || (blockMode === 'both' && (!hasPlan || visibleEnd <= actualEnd + 0.75)));
    const rawFinalTop = shouldAnchorCompletedActualToEnd && height > rawHeight
      ? Math.max(0, rawTop - (height - rawHeight))
      : rawTop;
    // Prev-day tails now flow through the same column packer as everything else
    // (see assignColumns), so tailRowIndex is 0 and this offset is inert — kept
    // only so a future per-row tail treatment has a single place to hook in.
    const TAIL_ROW_PX = 30;
    const tailStackOffset = block.continuedFromPrevDay ? tailRowIndex * TAIL_ROW_PX : 0;
    const top = rawFinalTop + tailStackOffset;
    const tallNarrowLayout = blockWidthPx > 0 && blockWidthPx < 145 && height > 120;
    const compactLayout = height < 64 || (blockWidthPx > 0 && blockWidthPx < 170);
    const veryCompactLayout = height < 42 || (blockWidthPx > 0 && blockWidthPx < 120);
    const ultraShortOuter = height <= ULTRA_SHORT_OUTER_PX;
    const narrowLayout = blockWidthPx > 0 && blockWidthPx < 150;
    const ultraNarrowLayout = blockWidthPx > 0 && blockWidthPx < 105;
    const largeBlockLayout = !compactLayout && blockWidthPx >= 185 && height >= 110;
    const extraLargeBlockLayout = !compactLayout && blockWidthPx >= 215 && height >= 150;
    const suppressLeadingMeta = narrowLayout || ultraNarrowLayout || blockWidthPx < 175;
    const microLayout = height < 34 || blockWidthPx < 95;
    const slimBarLayout = height < 38 && blockWidthPx >= 120;
    /** Too narrow for any readable title (would render as "U…"); show only color bar + emoji + duration, title on hover */
    const hideTitleTooNarrow = blockWidthPx > 0 && blockWidthPx < 64;
    // Two-step type scale: one title size for every block (the old
    // 11/13/15/16/17/18 ladder made neighbouring blocks look mismatched).
    const titleFontSizePx = microLayout ? 14 : 15;
    const titleFontSize = `${Math.min(titleFontSizePx, MAX_TIMELINE_TITLE_FONT_PX)}px`;
    const timeFontSize = microLayout ? '13px' : '13px';
    const pillFontSize = '13px';
    /** When plan dashed sits on actual fill, keep interior transparent */
    const planOpaqueBackdrop =
      !(blockMode === 'both' && showPlan && showActual && hasPlan && hasActual);
    const liveGlow = isTimerActive
      ? `0 0 0 1px ${colorWithAlpha(0.16)}, 0 0 0 3px ${colorWithAlpha(0.06)}`
      : undefined;
    const editingGlow = isEditingThis
      ? `0 0 0 1px ${colorWithAlpha(0.22)}, 0 0 0 3px ${colorWithAlpha(0.1)}`
      : undefined;

    // Calculate actual fill percentage (only when timer is active)
    let actualFillPct = 0;
    if (block.isCompleted) {
      actualFillPct = 100;
    } else if (isTimerActive && hasActual) {
      // Use the pause-aware elapsed seconds from PlanView (getCurrentSessionElapsed),
      // not wall-clock minutes, so the fill freezes during rest and resumes after.
      // Falls back to wall-clock if no getTimerElapsed was supplied (shouldn't happen for active timers).
      const elapsedSec = getTimerElapsed ? getTimerElapsed(parentTimerId) : Math.max(0, ((nowMin + nowSec / 60) - actualStart) * 60);
      const elapsedInBlock = Math.max(0, elapsedSec / 60);
      const blockDuration = actualEnd - actualStart;
      actualFillPct = blockDuration > 0 ? Math.min(100, (elapsedInBlock / blockDuration) * 100) : 0;
    }

    // For non-todo blocks, keep original behavior
    if (!isTodo) {
      // Editable Google Calendar block: drag/resize/rename/delete write to Google.
      const isGcalEditable = isImported && isEditable;
      // A Recap moment drags and resizes like a task (saved through onUpdateMoment).
      const isMomentEditable = isMoment && isEditable;
      const canDrag = isGcalEditable || isMomentEditable;
      // Calendar events that can't be changed here say so (Google invites, recurring
      // or all-day events, and imported .ics files).
      const isReadOnlyImport = isImported && !isGcalEditable;
      const gcalEditing = isGcalEditable && editingBlockId === block.id;
      const commitGcalTitle = () => {
        if (editingBlockTitle.trim() && editingBlockTitle.trim() !== block.title) renameBlock(block, editingBlockTitle);
        setEditingBlockId(null);
      };
      const renderTitle = (fontSize: string, fallback: React.ReactNode) => {
        if (gcalEditing) {
          return (
            <input
              autoFocus
              data-block-title="true"
              value={editingBlockTitle}
              onChange={e => setEditingBlockTitle(e.target.value)}
              onPointerDown={e => e.stopPropagation()}
              onClick={e => e.stopPropagation()}
              onBlur={commitGcalTitle}
              onKeyDown={e => {
                if (isEnterSubmit(e)) { e.preventDefault(); commitGcalTitle(); }
                if (e.key === 'Escape') setEditingBlockId(null);
              }}
              className="min-w-0 flex-1 bg-transparent font-medium focus:outline-none"
              style={{ fontSize }}
            />
          );
        }
        if (isReadOnlyImport) {
          return (
            <>
              <Lock
                size={11}
                data-testid="readonly-event-mark"
                aria-label={lang === 'zh' ? '只读' : 'Read-only'}
                className="flex-shrink-0 opacity-70"
              />
              {fallback}
            </>
          );
        }
        if (!isGcalEditable) return fallback;
        return (
          <span
            role="button"
            tabIndex={0}
            data-block-title="true"
            className="min-w-0 flex-1 leading-tight cursor-text"
            style={{ fontSize, fontWeight: 500, overflowWrap: 'anywhere', color: isDarkMode ? 'hsl(0 0% 100% / 0.95)' : 'hsl(var(--foreground))' }}
            onPointerDown={e => e.stopPropagation()}
            onClick={e => { e.stopPropagation(); setEditingBlockId(block.id); setEditingBlockTitle(block.title || ''); }}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); setEditingBlockId(block.id); setEditingBlockTitle(block.title || ''); } }}
          >
            {block.title}
          </span>
        );
      };
      const isFocusSession = !!block.tags?.includes('focus-session');
      const parentStillOpen = !!sessionParent && !sessionParent.is_completed;
      // A stopped session of a task that is still open ("Finish" → Save without
      // "Task is done") is logged work, not a finished task: no done hatching,
      // or the timeline says "done" while the task list still shows it open.
      const showsDone = !!block.isCompleted && !(isFocusSession && parentStillOpen);
      const effectiveStart = block.startMin;
      const effectiveEnd = block.endMin;
      const fillPct = showsDone ? 100 : (nowMin > effectiveStart ? Math.min(100, ((Math.min(nowMin, effectiveEnd) - effectiveStart) / (effectiveEnd - effectiveStart)) * 100) : 0);
      const isInProgress = !showsDone && fillPct > 0 && fillPct < 100;
      const isFuture = !showsDone && fillPct === 0;
      const compactSessionLayout = isFocusSession || height <= 44;
      // Phone: taller logged blocks wrap their title over as many lines as the height
      // allows (owner dislikes "考完probably 人生中最后…" on a 3-hour block).
      const EVENT_TITLE_LINE_PX = 19;
      // Phone, side-by-side short pill: the title gets the room. The "5m" goes
      // (the block opens on tap) and, when very narrow, the photo thumb too.
      // (blockWidthPx counts the hour rail in its column share; take it out here.)
      const laneWidthPx = timelineWidthPx > 0 ? ((timelineWidthPx - railWidthPx) * widthPct) / 100 - gap : 0;
      const tightPill = isPhone && laneWidthPx > 0 && laneWidthPx < 170;
      // A moment is a point in time shown as a 5-minute pill: its "5m" is noise on a phone.
      const showPillDuration = !tightPill && !(isPhone && block.source === 'moment');
      const eventTitleLines = isPhone ? Math.max(1, Math.floor((height - 12 - (height > 34 ? 20 : 0)) / EVENT_TITLE_LINE_PX)) : 1;
      // Linked focus sessions for an open task use the same "actual" chrome as
      // the live strip — `done` washed them green/gray and broke same-task color.
      const eventShell = shellFor(
        isFocusSession && parentStillOpen
          ? 'actual'
          : (showsDone || isFocusSession)
            ? 'done'
            : isFuture
              ? 'ghost'
              : 'actual',
      );
      return (
        <div
          key={block.id}
          data-plan-block="true"
          title={hideTitleTooNarrow ? block.title : undefined}
          className={cn(
            // overflow-visible so same-task continuation arrows below the block
            // aren't clipped (todo blocks already use overflow-visible).
            "absolute overflow-visible transition-shadow group/block",
            canDrag ? "cursor-grab" : block.photos?.length ? "cursor-pointer" : "cursor-default",
            block.continuedFromPrevDay && "opacity-80",
            isDraggingThis && "shadow-lg ring-2 ring-primary/40 z-30 opacity-60",
          )}
          onPointerDown={canDrag && !gcalEditing ? (e) => handleBlockPointerDown(e, block, 'move') : undefined}
          onClick={(e) => {
            if (justDraggedRef.current) return;
            if ((e.target as HTMLElement).closest('[data-block-action="true"]')) return;
            if (calendarMode) {
              e.stopPropagation();
              calendarMode.onOpenBlock(block);
              return;
            }
            if (isMomentEditable) {
              e.stopPropagation();
              setEditorBlockId(block.id);
              return;
            }
            if (isReadOnlyImport) {
              e.stopPropagation();
              toast(lang === 'zh' ? '只读：请在原日历里修改' : 'Read-only here: edit it in its own calendar');
              if (!block.photos?.length) return;
            }
            if (!block.photos?.length) return;
            e.stopPropagation();
            setPhotoLightbox({ photos: block.photos, index: 0 });
          }}
          style={{
            top, height,
            left: `calc(${leftPct}% + ${gap / 2}px)`,
            width: `calc(${widthPct}% - ${gap}px)`,
            zIndex: isDraggingThis ? 30 : isOverflowCol ? 5 : 20 + visibleCol,
            transform: overflowDepth > 0 ? `translateX(${overflowDepth * 4}px)` : undefined,
            opacity: isOverflowCol ? 0.28 : undefined,
            pointerEvents: isOverflowCol ? 'none' : undefined,
          }}
        >
          {sessionContinuation && (
            <div
              className="absolute left-1/2 top-full z-[40] -translate-x-1/2 pointer-events-none flex flex-col items-center"
              style={{ height: sessionContinuation.downHeight, width: 48 }}
              title={continuationLabel}
            >
              <TimelineSketchVLine seed={`${block.id}:down`} color={colorWithAlpha(0.45)} />
              <span
                aria-hidden
                className="absolute left-1/2 top-1/2 z-[1] -translate-x-1/2 -translate-y-1/2 h-0 w-0 border-x-[5px] border-x-transparent border-t-[7px]"
                style={{ borderTopColor: colorWithAlpha(0.75) }}
              />
              {sessionContinuation.downHeight >= 28 && (
                <div className="absolute left-1/2 top-[62%] z-[1] -translate-x-1/2">
                  <TimelineIntervalPill isDarkMode={isDarkMode}>
                    {continuationLabel}
                  </TimelineIntervalPill>
                </div>
              )}
            </div>
          )}
          <div
            className="relative h-full overflow-hidden pointer-events-auto"
            style={{
              borderRadius: cornerCss,
              background: eventShell.background,
              borderLeft: isDarkMode ? `2px solid ${(showsDone || (isFocusSession && !parentStillOpen)) ? colorWithAlpha(edgeAlpha(0.34)) : isFuture ? colorWithAlpha(edgeAlpha(0.18)) : colorWithAlpha(edgeAlpha(0.38))}` : 'none',
              boxShadow: eventShell.shadow,
            }}
          >
          {showsDone && <DoodleHatchOverlay color={colorWithAlpha(isDarkMode ? edgeAlpha(0.4) : 0.3)} radius={cornerCss} />}
          {!showsDone && !isFuture && <DoodleCrayonOverlay color={colorWithAlpha(isDarkMode ? LOGGED_GRAIN_ALPHA_DARK : LOGGED_GRAIN_ALPHA_LIGHT)} radius={cornerCss} />}
          {isInProgress && <div className="absolute top-0 left-0 right-0 pointer-events-none transition-all duration-1000" style={{ height: `${fillPct}%`, backgroundColor: tintedCard(isDarkMode ? 0.1 : 0.075), borderRadius: topCornerCss }} />}
          {compactSessionLayout ? (
            // `safe center`: a title taller than the pill starts at the top, never cut above it.
            <div className={cn("absolute inset-0 z-10 flex", tightPill ? "px-2" : "px-3")} style={{ alignItems: 'safe center' }}>
              <div className={cn("flex min-w-0 w-full items-center", tightPill ? "gap-1.5" : "gap-2")}>
                {/* Photo, icon and title flow as one line of text, so a wrapped
                    title uses the full width under them (never "…", pm audit #6). */}
                <div className="min-w-0 flex-1 overflow-hidden" style={{ fontSize: '14px', lineHeight: '18px', maxHeight: wholeLinesPx(height - 4, 18) }}>
                  {block.photos?.[0] && !tightPill && (
                    <StorageImage
                      src={block.photos[0]}
                      alt=""
                      className="-my-px mr-2 inline-block h-5 w-5 rounded-md border border-background/70 object-cover align-middle shadow-sm"
                    />
                  )}
                  {(block.emoji || tagIcon) && (
                    <span className={cn("inline-block h-[18px] overflow-visible align-top leading-[18px]", tightPill ? "mr-1.5" : "mr-2")} style={{ fontSize: '14px' }}>
                      <DoodleEmoji emoji={(block.emoji || tagIcon)!} />
                    </span>
                  )}
                  {!hideTitleTooNarrow && renderTitle('14px', (
                    <span
                      className="min-w-0"
                      style={{ fontSize: '14px', fontWeight: 500, overflowWrap: 'anywhere', color: isDarkMode ? 'hsl(0 0% 100% / 0.95)' : 'hsl(var(--foreground))' }}
                    >
                      {block.title}
                    </span>
                  ))}
                </div>
                {showPillDuration && (
                  <span
                    className="flex-shrink-0 tabular-nums leading-none text-muted-foreground/70"
                    style={{ fontSize: '13px' }}
                  >
                    {Math.max(1, effectiveEnd - effectiveStart)}m
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="px-2.5 py-1.5 relative z-10">
              {/* Photo, icon and title flow as one line of text, so a wrapped
                  title uses the full width under them (never "…", pm audit #6). */}
              <div className="min-w-0 overflow-hidden" style={{ fontSize: '15px', lineHeight: `${EVENT_TITLE_LINE_PX}px`, maxHeight: wholeLinesPx(height - 8, EVENT_TITLE_LINE_PX) }}>
                {block.photos?.[0] && !tightPill && (
                  <StorageImage
                    src={block.photos[0]}
                    alt=""
                    className="-my-px mr-1.5 inline-block h-5 w-5 rounded-md border border-background/70 object-cover align-middle shadow-sm"
                  />
                )}
                {(block.emoji || tagIcon) && <span className="mr-1.5 inline-block h-[19px] overflow-visible align-top leading-[19px]" style={{ fontSize: '15px' }}><DoodleEmoji emoji={(block.emoji || tagIcon)!} /></span>}
                {!hideTitleTooNarrow && renderTitle('15px', <span data-title-lines={eventTitleLines} className="min-w-0" style={{ fontSize: '15px', fontWeight: 500, lineHeight: `${EVENT_TITLE_LINE_PX}px`, overflowWrap: 'anywhere', color: isDarkMode ? 'hsl(0 0% 100% / 0.95)' : 'hsl(var(--foreground))', textShadow: isDarkMode ? '0 1px 1.5px rgba(0,0,0,0.30)' : undefined }}>{block.title}</span>)}
              </div>
              {/* A block grown to fit its title has no room promised for the duration. */}
              {height > 34 && fitPx === 0 && (
                <div className="flex items-center gap-1 mt-0.5">
                  <span className="tabular-nums text-muted-foreground/70" style={{ fontSize: '13px' }}>{Math.max(1, effectiveEnd - effectiveStart)}m</span>
                </div>
              )}
            </div>
          )}
          {hasHiddenSiblings && (
            <div
              className="absolute top-1 right-1 z-30 flex items-center justify-center rounded-full leading-none font-medium tabular-nums select-none pointer-events-auto"
              style={{
                minWidth: 20,
                padding: '2px 6px',
                fontSize: 13,
                background: hiddenBadgeBg,
                color: hiddenBadgeFg,
              }}
              title={hiddenBadgeTitle}
            >
              +{hiddenSiblingIds.length}
            </div>
          )}
          </div>
          <SketchOutline seed={block.id} color={colorWithAlpha(edgeAlpha(isDarkMode ? BLOCK_OUTLINE_ALPHA_DARK : BLOCK_OUTLINE_ALPHA_LIGHT))} radius={blockRadius} width={BLOCK_OUTLINE_WIDTH} />
          {canDrag && !gcalEditing && (
            <>
              {(['top', 'bottom'] as const).map(edge => (
                <div
                  key={edge}
                  className={cn(
                    'pointer-events-none absolute left-0 right-0 z-[15] h-3',
                    edge === 'top' ? 'top-0 cursor-n-resize' : 'bottom-0 cursor-s-resize',
                  )}
                >
                  <div
                    className="pointer-events-auto h-full w-full touch-none"
                    onPointerDown={(e) => { e.stopPropagation(); handleBlockPointerDown(e, block, edge); }}
                  />
                </div>
              ))}
              {isGcalEditable && (
              <div
                className="absolute top-1 right-1 z-30 flex items-center gap-1 rounded-md px-1 py-0.5 bg-card/90 shadow-sm ring-1 ring-border/50 backdrop-blur-sm opacity-0 group-hover/block:opacity-100 focus-within:opacity-100"
                data-block-action="true"
                onMouseDown={e => e.stopPropagation()}
                onClick={e => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => { setEditingBlockId(block.id); setEditingBlockTitle(block.title || ''); }}
                  className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground"
                  title={lang === 'zh' ? '重命名' : 'Rename'}
                  aria-label={lang === 'zh' ? '重命名' : 'Rename'}
                >
                  <DoodleNote size={14} />
                </button>
                {onDeleteGoogleEvent && (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteGcal(block)}
                    className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive"
                    title={lang === 'zh' ? '从 Google 日历删除' : 'Delete from Google Calendar'}
                    aria-label={lang === 'zh' ? '从 Google 日历删除' : 'Delete from Google Calendar'}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
              )}
            </>
          )}
        </div>
      );
    }

    // ── Todo block: Plan (dashed) + Actual (solid fill) ──
    return (
      <div
        key={block.id}
        data-plan-block="true"
        title={hideTitleTooNarrow ? block.title : undefined}
        className={cn(
          "absolute overflow-visible transition-shadow group/block",
          isEditable ? "cursor-grab" : "cursor-default",
          block.continuedFromPrevDay && "opacity-80",
          isDraggingThis && !dragOutside && "shadow-lg ring-2 ring-primary/40 z-30 opacity-60",
          isDraggingThis && dragOutside && "shadow-lg ring-2 ring-destructive/40 z-30 opacity-30 scale-95 transition-transform",
          isEditingThis && "z-30",
          freshDropId === block.id && "plan-block-fresh-drop",
        )}
        style={{
          top, height,
          left: `calc(${leftPct}% + ${gap / 2}px)`,
          width: `calc(${widthPct}% - ${gap}px)`,
          zIndex: isDraggingThis ? 30 : isEditingThis ? 35 : isOverflowCol ? 5 : ((isPlanOnly ? 10 : 20) + visibleCol),
          transform: overflowDepth > 0 && !isDraggingThis && !isEditingThis ? `translateX(${overflowDepth * 4}px)` : undefined,
          opacity: isOverflowCol && !isDraggingThis ? 0.28 : undefined,
          pointerEvents: isOverflowCol ? 'none' : undefined,
        }}
        onPointerDown={isEditable && !isEditingThis ? (e) => handleBlockPointerDown(e, block, 'move') : undefined}
        onClick={(e) => {
          if (justDraggedRef.current || isEditingThis) return;
          const target = e.target as HTMLElement;
          if (target.closest('[data-block-action="true"]')) return;
          if (calendarMode) {
            calendarMode.onOpenBlock(block);
            return;
          }
          // A tap opens the shared editor (title, note, time, category, tags,
          // delete) and selects the block, so its action bar (timer, back to
          // list, clear actual) stays reachable on touch once the editor closes.
          setSelectedResumeBlockId(block.id);
          if (!block.readOnly) setEditorBlockId(block.id);
        }}
      >
        {freshDropId === block.id && (
          <SparkleBurst
            seed={`drop-${block.id}`}
            count={18}
            color={colorWithAlpha(0.95)}
            oneShot
          />
        )}
        {showResumePointer && blockProgressPct != null && (
          <div
            className="absolute left-1/2 z-[40] -translate-x-1/2 pointer-events-none flex flex-col items-center"
            style={{ top: -18 }}
            title={t('plan.resumeHere')}
          >
            <span
              className="rounded-full px-1.5 py-[2px] tabular-nums text-caption2 font-semibold leading-none shadow-sm"
              style={{
                background: colorWithAlpha(isDarkMode ? 0.92 : 0.88),
                color: isDarkMode ? 'hsl(0 0% 8%)' : 'hsl(0 0% 100%)',
              }}
            >
              {blockProgressPct}%
            </span>
            <span
              aria-hidden
              className="mt-[1px] h-0 w-0 border-x-[5px] border-x-transparent border-t-[6px]"
              style={{ borderTopColor: colorWithAlpha(isDarkMode ? 0.92 : 0.88) }}
            />
          </div>
        )}
        {sessionContinuation && (
          <div
            className="absolute left-1/2 top-full z-[40] -translate-x-1/2 pointer-events-none flex flex-col items-center"
            style={{ height: sessionContinuation.downHeight, width: 48 }}
            title={continuationLabel}
          >
            <TimelineSketchVLine seed={`${block.id}:up`} color={colorWithAlpha(0.45)} />
            <span
              aria-hidden
              className="absolute left-1/2 top-1/2 z-[1] -translate-x-1/2 -translate-y-1/2 h-0 w-0 border-x-[5px] border-x-transparent border-t-[7px]"
              style={{ borderTopColor: colorWithAlpha(0.75) }}
            />
            {sessionContinuation.downHeight >= 28 && (
              <div className="absolute left-1/2 top-[62%] z-[1] -translate-x-1/2">
                <TimelineIntervalPill isDarkMode={isDarkMode}>
                  {continuationLabel}
                </TimelineIntervalPill>
              </div>
            )}
          </div>
        )}
        <div
          className="relative h-full overflow-hidden pointer-events-auto"
          style={{
            borderRadius: cornerCss,
            backgroundColor: 'transparent',
            boxShadow: 'none',
          }}
        >
          {/* Step work-sessions as sub-segments inside the parent block. Each
              session sits at its real wall-clock position; simultaneous sessions
              share the block width side-by-side (col / totalCols). They carry the
              parent's colour so the block reads as one task detailed into its
              real work moments. Sits above the fill, below the title/labels.
              A finished timer session is drawn exactly like any other finished
              block: the solid `done` fill, pencil hatching, the wobbly outline
              and the category doodle (never a flat translucent rectangle). */}
          {block.stepSegments && block.stepSegments.length > 0 && (
            <div className="absolute inset-0 z-[2] pointer-events-none">
              {block.stepSegments.map(seg => {
                const segTop = minToY(Math.max(seg.startMin, axisStartMin)) - top;
                const segH = Math.max(minToY(Math.min(seg.endMin, END_TOTAL_MIN)) - minToY(Math.max(seg.startMin, axisStartMin)), 9);
                const segGap = seg.totalCols > 1 ? 4 : 0;
                const segWidthPct = 100 / seg.totalCols;
                const segLeftPct = seg.col * segWidthPct;
                const durMin = seg.endMin - seg.startMin;
                const segShell = shellFor('done');
                const segIcon = seg.emoji || block.emoji || tagIcon;
                // Icon rides the right edge so it never sits under the parent's title.
                const showSegIcon = !!segIcon && segH >= 22 && (blockWidthPx === 0 || (blockWidthPx * segWidthPct) / 100 >= 72);
                return (
                  <div
                    key={seg.id}
                    data-testid="step-segment"
                    className="absolute overflow-hidden"
                    style={{
                      top: segTop,
                      height: segH,
                      left: `calc(${segLeftPct}% + ${segGap / 2}px)`,
                      width: `calc(${segWidthPct}% - ${segGap}px)`,
                      borderRadius: sketchRadiusCss(`${block.id}:${seg.id}`, Math.min(blockRadius, 6)),
                      background: segShell.background,
                    }}
                    title={`${seg.title} · ${fmtDelta(durMin)}`}
                  >
                    <DoodleHatchOverlay color={colorWithAlpha(isDarkMode ? edgeAlpha(0.4) : 0.3)} radius={sketchRadiusCss(`${block.id}:${seg.id}`, Math.min(blockRadius, 6))} />
                    {showSegIcon && (
                      <span className="absolute right-1.5 top-1/2 z-[1] -translate-y-1/2 leading-none" style={{ fontSize: '13px', opacity: 0.7 }}>
                        <DoodleEmoji emoji={segIcon!} />
                      </span>
                    )}
                    <SketchOutline seed={`${block.id}:${seg.id}`} color={colorWithAlpha(edgeAlpha(isDarkMode ? BLOCK_OUTLINE_ALPHA_DARK : BLOCK_OUTLINE_ALPHA_LIGHT))} radius={Math.min(blockRadius, 6)} width={BLOCK_OUTLINE_WIDTH} />
                  </div>
                );
              })}
            </div>
          )}
          {blockMode === 'both' && showPlan && showActual && (() => {
          const overlapMinutes = Math.max(0, Math.min(planEnd, actualEnd) - Math.max(planStart, actualStart));
          if (overlapMinutes > 0) return null;

          const planTop = minToY(Math.max(planStart, axisStartMin)) - top;
          const planHeight = planSegH;
          const actTop = minToY(Math.max(actualStart, axisStartMin)) - top;
          const actHeight = actSegH;
          const planBottom = planTop + planHeight;
          const actBottom = actTop + actHeight;
          const directionDown = actTop >= planBottom;
          const lineStartY = directionDown ? planBottom : actBottom;
          const lineEndY = directionDown ? actTop : planTop;
          const gapBetween = Math.abs(lineEndY - lineStartY);

          if (gapBetween < 18) return null;

          const lineTop = Math.min(lineStartY, lineEndY);
          const lineHeight = gapBetween;
          const arrowY = directionDown ? lineHeight - 1 : 1;
          const arrowRotation = directionDown ? 180 : 0;

          return (
            <div
              className="absolute left-1/2 -translate-x-1/2 pointer-events-none z-[1]"
              style={{ top: lineTop, height: lineHeight, width: 18 }}
            >
              <svg width="18" height={lineHeight} viewBox={`0 0 18 ${lineHeight}`} className="overflow-visible">
                <line
                  x1="9"
                  y1="3"
                  x2="9"
                  y2={Math.max(3, lineHeight - 3)}
                  stroke={colorWithAlpha(0.42)}
                  strokeWidth="1.5"
                  strokeDasharray="2 3"
                  strokeLinecap="round"
                />
                <path
                  d="M9 0 L13 6 L5 6 Z"
                  fill={colorWithAlpha(0.55)}
                  transform={`translate(0 ${arrowY - 6}) rotate(${arrowRotation} 9 3)`}
                />
              </svg>
            </div>
          );
        })()}

        {/* Plan box (dashed) — empty until the task has actual timer evidence. */}
        {showPlan && (() => {
          const planTop = minToY(Math.max(planStart, axisStartMin)) - top;
          const planHeight = planSegH;
          const showPlanMiniLabel = false;
          // Stronger dash on "both" (so the planned boundary reads through the
          // solid actual fill) and on plan-only (so an empty outline doesn't
          // disappear against the canvas).
          const hollowPlanFrame = !showActual;
          // Plan outline uses the task's own colour with a thin, fine dash so
          // it reads as "planned" without a heavy blue frame fighting the fill.
          const plannedStrokeColor = colorWithAlpha(isDarkMode ? 0.62 : 0.55);
          // Plan-only completion (marked done via checkbox, no timer ran): render
          // with a subtle tinted fill + solid clean border instead of the hesitant
          // dashed hollow. This differentiates "done" from "still planned" without
          // adding chrome. Only applies when there's no actual segment to speak
          // for the block already.
          const isCompletedPlanOnly = hollowPlanFrame && !!block.isCompleted && !hasActual;
          const planDashColor = hollowPlanFrame
            ? plannedStrokeColor
            : colorWithAlpha(isDarkMode ? 0.5 : edgeAlpha(0.34));
          const planDashWidth = hollowPlanFrame ? 1.75 : 1.5;
          // A not-yet-logged plan whose time has come fills up to the now line
          // with the block's own planned fill (solid in dark, pastel in light),
          // like a Recap moment does; once its slot has passed it reads as a
          // filled block. The dashed frame stays, so it still says "not logged".
          const planElapsedPct = hollowPlanFrame && !isCompletedPlanOnly
            ? Math.round(planElapsedFraction({
                viewingDate: viewingDateKey,
                today: format(new Date(), 'yyyy-MM-dd'),
                planStartMin: planStart,
                planEndMin: planEnd,
                nowMin: nowPreciseMin,
              }) * 1000) / 10
            : 0;
          const planBackdrop = isCompletedPlanOnly
            ? (isDarkMode
                ? `linear-gradient(180deg, ${colorWithAlpha(0.24)} 0%, ${colorWithAlpha(0.18)} 100%)`
                : `linear-gradient(180deg, ${colorWithAlpha(0.16)} 0%, ${colorWithAlpha(0.10)} 100%)`)
            : hollowPlanFrame
              // Calendar: a planned entry is a quiet filled block, not a dashed ghost.
              ? (calendarMode ? shellFor('ghost').background : colorWithAlpha(isDarkMode ? 0.07 : 0.05))
              : planOpaqueBackdrop
                ? shellFor('plan').background
                : 'transparent';
          return (
            <div
              className="absolute left-0 right-0 pointer-events-none"
              style={{
                top: planTop,
                height: planHeight,
                borderRadius: cornerCss,
                background: planBackdrop,
                boxShadow: 'none',
                // Plan dashed frame must render ABOVE the actual solid fill.
                // In dark mode `actual` shell is a fully opaque solid color; when
                // actual fully overlaps plan (e.g. actualStart == planStart and
                // actualEnd extends past planEnd) the dashed plan boundary would
                // otherwise be painted over and invisible.
                zIndex: 2,
              }}
            >
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  borderRadius: cornerCss,
                }}
              >
                {planElapsedPct > 0 && (
                  <div
                    data-testid="plan-elapsed-fill"
                    className="absolute top-0 left-0 right-0 pointer-events-none transition-all duration-1000"
                    style={{
                      height: `${planElapsedPct}%`,
                      background: shellFor('plan').background,
                      borderRadius: planElapsedPct >= 100 ? cornerCss : topCornerCss,
                    }}
                  />
                )}
                {isCompletedPlanOnly && (
                  <>
                    <DoodleHatchOverlay color={colorWithAlpha(isDarkMode ? edgeAlpha(0.4) : 0.3)} radius={cornerCss} />
                    <SketchOutline seed={`${block.id}:plan`} color={colorWithAlpha(isDarkMode ? BLOCK_OUTLINE_ALPHA_DARK : BLOCK_OUTLINE_ALPHA_LIGHT)} radius={blockRadius} width={BLOCK_OUTLINE_WIDTH} />
                  </>
                )}
                {!isCompletedPlanOnly && (
                  // Hand-drawn dashed frame: long dash, open gaps (a 1px CSS dash read
                  // as a dense dotted line), wobbled by the shared filter.
                  <SketchOutline seed={`${block.id}:plan`} color={planDashColor} radius={blockRadius} width={planDashWidth} dash={calendarMode ? undefined : '7 5'} />
                )}
              </div>
              {showPlanMiniLabel && (
                <div
                  className="absolute left-3 top-3 rounded-full bg-background/90 px-2 py-[2px] font-semibold shadow-sm"
                  style={{ fontSize: pillFontSize, color: colorWithAlpha(0.7) }}
                >
                  {t('plan.block.plan')}
                </div>
              )}
            </div>
          );
        })()}

        {/* Actual box (solid fill) — only when pomodoro has been started */}
        {showActual && (() => {
          const actTop = minToY(Math.max(actualStart, axisStartMin)) - top;
          const actHeight = actSegH;
          const showTitleInActual = false;
          // Suppress mini labels when plan/done bars will render in content (avoids double "done" overlap)
          const willShowPlanActualBars = blockMode === 'both' && hasPlan && hasActual && block.isCompleted && height > 80 && blockWidthPx >= 160;
          const showActualMiniLabel = false;
          const showCompactActualMiniLabel = false;
          const actualShell = shellFor(block.isCompleted ? 'done' : isTimerActive ? 'active' : 'actual');
          const actualBorderColor = isTimerActive
            ? activeColorWithAlpha(0.72)
            : block.isCompleted
              ? colorWithAlpha(edgeAlpha(0.24))
              : colorWithAlpha(edgeAlpha(0.28));
          const actualBorderWidth = isTimerActive ? 4 : isDarkMode ? 2 : 3;
          return (
            <div
              className="absolute left-0 right-0"
              style={{
                top: actTop,
                height: actHeight,
                borderRadius: cornerCss,
                background: actualShell.background,
                // Light: only a running timer keeps its stripe (it marks "live").
                borderLeft: !isDarkMode && !isTimerActive ? 'none' : `${actualBorderWidth}px solid ${actualBorderColor}`,
                boxShadow: block.isCompleted
                  ? actualShell.shadow
                  : editingGlow || liveGlow || actualShell.shadow,
              }}
            >
              <SketchOutline seed={block.id} color={colorWithAlpha(edgeAlpha(isDarkMode ? BLOCK_OUTLINE_ALPHA_DARK : BLOCK_OUTLINE_ALPHA_LIGHT))} radius={blockRadius} width={BLOCK_OUTLINE_WIDTH} />
              {block.isCompleted && <DoodleHatchOverlay color={colorWithAlpha(isDarkMode ? edgeAlpha(0.4) : 0.3)} radius={cornerCss} />}
              {!block.isCompleted && <DoodleCrayonOverlay color={colorWithAlpha(isDarkMode ? LOGGED_GRAIN_ALPHA_DARK : LOGGED_GRAIN_ALPHA_LIGHT)} radius={cornerCss} />}
              {/* Actual fill overlay */}
              {actualFillPct > 0 && !block.isCompleted && (
                <div
                  className="absolute top-0 left-0 right-0 pointer-events-none transition-all duration-1000"
                  style={{
                    height: `${actualFillPct}%`,
                    background: timelineFillGradient(isDarkMode, blockFillBase, accentPaint, 0.11, 0.07, 0.045, fillGradVariant),
                    borderRadius: topCornerCss,
                  }}
                />
              )}
              {/* Plan-deviation chip — how far the actual start drifted from plan.
                  The clearest "did I stick to my plan?" signal in Both mode. */}
              {/* Only beside a title it leaves whole: the chip never sits on the name. */}
              {showDeviationChip && actHeight >= 18 && blockWidthPx >= 170
                && titleLineCount(block.title || '', blockWidthPx - 28 - 22 - 110, 15) === 1 && (
                <div
                  data-testid="timeline-delta-chip"
                  className="absolute right-1 top-1 z-20 flex items-center gap-1 px-1.5 py-[1px] font-medium leading-none pointer-events-none whitespace-nowrap"
                  style={{
                    fontSize: extraLargeBlockLayout ? '13px' : '13px',
                    // Muted on purpose: drift is information, not a warning.
                    color: 'hsl(var(--muted-foreground))',
                    background: isDarkMode ? 'hsl(240 6% 9% / 0.72)' : 'hsl(0 0% 100% / 0.86)',
                    // Hand-cut corners + pencilled outline instead of a CSS ring.
                    borderRadius: sketchRadiusCss(`${block.id}:delta`, 9),
                    backdropFilter: 'blur(2px)',
                  }}
                  title={lang === 'zh'
                    ? `实际比计划${startDeltaMin > 0 ? '晚' : '早'}开始 ${fmtDelta(startDeltaMin)}`
                    : `Started ${fmtDelta(startDeltaMin)} ${startDeltaMin > 0 ? 'later' : 'earlier'} than planned`}
                >
                  <SketchOutline seed={`${block.id}:delta`} color="hsl(var(--border) / 0.85)" radius={9} width={1} />
                  {/* A hand-inked tick: arrow right = started later, left = earlier. */}
                  <svg data-testid="timeline-delta-tick" aria-hidden viewBox="0 0 10 8" fill="none" className="relative h-2 w-2.5 flex-shrink-0">
                    <path d={startDeltaMin > 0 ? 'M0.8 4.2 C3 3.6 5.5 4.3 8.6 4 M6 1.2 C7 2.2 8 3.2 8.8 4 C7.9 4.8 7 5.9 6.1 6.9' : 'M9.2 4.2 C7 3.6 4.5 4.3 1.4 4 M4 1.2 C3 2.2 2 3.2 1.2 4 C2.1 4.8 3 5.9 3.9 6.9'} stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span className="relative">{lang === 'zh'
                    ? `${startDeltaMin > 0 ? '晚了' : '早了'} ${fmtDelta(startDeltaMin)}`
                    : `${fmtDelta(startDeltaMin)} ${startDeltaMin > 0 ? 'later' : 'earlier'}`}</span>
                </div>
              )}
              {isTimerActive && (
                <>
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      borderRadius: cornerCss,
                    }}
                  />
                </>
              )}
              {/* Show title inside actual block when it's far from plan */}
              {showTitleInActual && actHeight > 20 && (
                <div className="px-2 py-1 relative z-10">
                  <div className="flex items-center gap-1 min-w-0">
                    {(block.emoji || tagIcon) && <span className="flex-shrink-0" style={{ fontSize: '14px' }}><DoodleEmoji emoji={(block.emoji || tagIcon)!} /></span>}
                    <span className="min-w-0 leading-tight" style={{ fontSize: '14px', fontWeight: 600, overflowWrap: 'anywhere', color: 'hsl(var(--foreground))' }}>
                      {block.title}
                    </span>
                  </div>
                </div>
              )}
              {showActualMiniLabel && (
                <div
                  className="absolute left-2 bottom-2 rounded-full bg-background/88 px-1.5 py-[1px] font-medium shadow-sm"
                  style={{ fontSize: pillFontSize }}
                >
                  {t(isTimerActive ? 'plan.block.doing' : block.isCompleted ? 'plan.block.done' : 'plan.block.actual')}
                </div>
              )}
              {showCompactActualMiniLabel && (
                <div
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-caption font-medium leading-none"
                  style={{ color: blockColor, fontSize: microLayout ? '13px' : slimBarLayout ? '13px' : '13px' }}
                >
                  {t('plan.block.done')}
                </div>
              )}
            </div>
          );
        })()}


        {/* Resize handles — thin edge strips only so title taps still rename on short pills */}
        {isEditable && !isEditingThis && (() => {
          const ultraSlimHandles = ultraShortOuter || veryCompactLayout;
          const slimResize = !ultraSlimHandles && height <= 38;
          const midResize = !slimResize && !ultraSlimHandles && height <= 50;
          return (
          <>
            <div
              className={cn(
                'pointer-events-none absolute top-0 left-0 right-0 z-[15] flex cursor-n-resize items-start justify-center',
                ultraSlimHandles ? '-top-1 h-2.5' : slimResize ? '-top-1 h-3' : midResize ? 'h-3.5' : 'h-5',
              )}
            >
              <div
                className={cn(
                  'pointer-events-auto flex w-full touch-none items-start justify-center',
                  ultraSlimHandles ? 'h-2.5 pt-0.5' : slimResize ? 'h-3 pt-0.5' : midResize ? 'h-3.5 pt-1' : 'h-5 pt-1.5',
                )}
                onPointerDown={(e) => { e.stopPropagation(); handleBlockPointerDown(e, block, 'top'); }}
              >
                <div
                  className={cn(
                    'rounded-full opacity-0 transition-opacity group-hover/block:opacity-70',
                    ultraSlimHandles ? 'h-[2px] w-7' : slimResize ? 'h-[2px] w-6' : 'h-[3px] w-8',
                  )}
                  style={{ backgroundColor: colorWithAlpha(edgeAlpha(isPlanOnly ? 0.34 : 0.28)) }}
                />
              </div>
            </div>
            <div
              className={cn(
                'pointer-events-none absolute bottom-0 left-0 right-0 z-[15] flex cursor-s-resize items-end justify-center',
                ultraSlimHandles ? '-bottom-1 h-2.5' : slimResize ? '-bottom-1 h-3' : midResize ? 'h-3.5' : 'h-5',
              )}
            >
              <div
                className={cn(
                  'pointer-events-auto flex w-full touch-none items-end justify-center',
                  ultraSlimHandles ? 'h-2.5 pb-0.5' : slimResize ? 'h-3 pb-0.5' : midResize ? 'h-3.5 pb-1' : 'h-5 pb-1.5',
                )}
                onPointerDown={(e) => { e.stopPropagation(); handleBlockPointerDown(e, block, 'bottom'); }}
              >
                <div
                  className={cn(
                    'rounded-full opacity-0 transition-opacity group-hover/block:opacity-70',
                    ultraSlimHandles ? 'h-[2px] w-7' : slimResize ? 'h-[2px] w-6' : 'h-[3px] w-8',
                  )}
                  style={{ backgroundColor: colorWithAlpha(edgeAlpha(isPlanOnly ? 0.34 : 0.28)) }}
                />
              </div>
            </div>
          </>
          );
        })()}

        {/* Tall-block bottom anchor — mirrors a calendar event: the start time
            reads at the top, the end time + duration read at the bottom edge, so
            a multi-hour block stops looking like an empty void. pointer-events-none
            keeps the resize handle beneath it fully usable. Skipped for Both-mode
            plan+actual blocks (ambiguous which "end" to show) and for short/narrow
            blocks (no void to fill). */}
        {!isEditingThis && height >= 150 && !compactLayout && !microLayout && !hideTitleTooNarrow
          && (blockWidthPx === 0 || blockWidthPx >= 130)
          && !(blockMode === 'both' && hasPlan && hasActual) && (
          <div
            className="absolute left-3 bottom-2 z-[6] flex items-center gap-1.5 pointer-events-none tabular-nums leading-none"
            style={{ fontSize: '13px', color: isDarkMode ? 'hsl(0 0% 100% / 0.5)' : 'hsl(var(--muted-foreground) / 0.72)' }}
          >
            <span aria-hidden style={{ opacity: 0.65 }}>↳</span>
            <span>{fmtTime(visibleEnd)}</span>
            <span style={{ opacity: 0.5 }}>·</span>
            <span style={{ opacity: 0.82 }}>
              {(() => {
                const d = Math.max(1, Math.round(visibleEnd - visibleStart));
                const h = Math.floor(d / 60);
                const m = d % 60;
                return h > 0 ? `${h}h${m > 0 ? ` ${m}m` : ''}` : `${m}m`;
              })()}
            </span>
          </div>
        )}

        {/* Action buttons on hover */}
        {!isEditingThis && !block.readOnly && !calendarMode && (
          <div
            className={cn(
              "absolute flex items-center gap-1 z-30 rounded-md px-1 py-0.5 bg-card/90 shadow-sm ring-1 ring-border/50 backdrop-blur-sm",
              keepActionsVisible
                ? "opacity-100"
                // opacity-[0], not opacity-0: index.css force-reveals every group-hover + opacity-0 control on touch.
                : "pointer-events-none opacity-[0] focus-within:pointer-events-auto focus-within:opacity-100 [@media(hover:hover)]:group-hover/block:pointer-events-auto [@media(hover:hover)]:group-hover/block:opacity-100",
              // A live block sits on the now line, whose time label is pinned top-right:
              // drop the bar below the block there so the two never overlap.
              veryCompactLayout ? (isTimerActive ? "top-full mt-1 right-0" : "-top-8 right-0") : "top-1 right-1"
            )}
            data-block-action="true"
            data-block-toolbar={keepActionsVisible ? 'open' : 'closed'}
            onMouseDown={e => e.stopPropagation()}
            onClick={e => e.stopPropagation()}
          >
            {!block.isCompleted && onStartTimer && (
              <button
                onClick={() => onStartTimer(parentTimerId)}
                className={cn(
                  "p-1.5 rounded-lg transition-colors inline-flex items-center gap-1",
                  isTimerActive ? "text-primary bg-primary/20" : "hover:bg-primary/20 text-muted-foreground hover:text-primary",
                  isResumeBlockSelected && canResumeFromHistory && "px-2"
                )}
                title={
                  isTimerActive
                    ? (lang === 'zh' ? '计时进行中' : 'Timer running')
                    : showResumeTimerTitle
                      ? t('plan.resumeTimer')
                      : t('plan.startFocusTimer')
                }
                aria-label={
                  isTimerActive
                    ? (lang === 'zh' ? '计时进行中' : 'Timer running')
                    : showResumeTimerTitle
                      ? t('plan.resumeTimer')
                      : t('plan.startFocusTimer')
                }
              >
                <DoodleClock size={14} />
                {isResumeBlockSelected && canResumeFromHistory && (
                  <span className="text-caption font-medium leading-none">
                    {lang === 'zh' ? '继续' : 'Resume'}
                  </span>
                )}
              </button>
            )}
            {isTodo && hasPlan && onUnscheduleTodo && (
              <button
                onClick={() => onUnscheduleTodo(block.id)}
                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground transition-colors"
                title={lang === 'zh' ? '移回列表' : 'Move back to list'}
                aria-label={lang === 'zh' ? '移回列表' : 'Move back to list'}
              >
                <ArrowLeft size={14} />
              </button>
            )}
            {isTodo && hasActual && !isTimerActive && !block.actualFromSessions && (
              <button
                onClick={() => onUpdateTodo(block.id, CLEAR_ACTUAL_TIME)}
                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground transition-colors"
                title={lang === 'zh' ? '清除实际时间（保留计划）' : 'Clear actual time (keep plan)'}
                aria-label={lang === 'zh' ? '清除实际时间' : 'Clear actual time'}
              >
                <RotateCcw size={14} />
              </button>
            )}
          </div>
        )}

        {editingTimeBlockId === block.id && veryCompactLayout && (
          <div
            className="absolute right-0 top-full z-40 mt-1 flex items-center gap-1 rounded-xl border border-border/60 bg-card/95 px-2 py-1.5 shadow-lg backdrop-blur-sm"
            onMouseDown={e => e.stopPropagation()}
            onClick={e => e.stopPropagation()}
          >
            <input
              autoFocus
              value={editingTimeStart}
              onChange={e => setEditingTimeStart(e.target.value)}
              className="w-[54px] rounded-md bg-secondary/80 px-1 py-0.5 text-center tabular-nums text-caption focus:outline-none focus:ring-1 focus:ring-primary/40"
              placeholder="HH:MM"
              onKeyDown={e => {
                if ((e.key === 'Enter' && !isImeEnter(e.nativeEvent))) handleSaveBlockTime(block.id);
                if (e.key === 'Escape') setEditingTimeBlockId(null);
              }}
            />
            <span className="text-caption2 text-muted-foreground/55">→</span>
            <input
              value={editingTimeEnd}
              onChange={e => setEditingTimeEnd(e.target.value)}
              className="w-[54px] rounded-md bg-secondary/80 px-1 py-0.5 text-center tabular-nums text-caption focus:outline-none focus:ring-1 focus:ring-primary/40"
              placeholder="HH:MM"
              onKeyDown={e => {
                if ((e.key === 'Enter' && !isImeEnter(e.nativeEvent))) handleSaveBlockTime(block.id);
                if (e.key === 'Escape') setEditingTimeBlockId(null);
              }}
              onBlur={() => handleSaveBlockTime(block.id)}
            />
          </div>
        )}

        {editingActualBlockId === block.id && veryCompactLayout && (
          <div
            className="absolute right-0 top-full z-40 mt-1 flex items-center gap-1 rounded-xl border border-border/60 bg-card/95 px-2 py-1.5 shadow-lg backdrop-blur-sm"
            onMouseDown={e => e.stopPropagation()}
            onClick={e => e.stopPropagation()}
          >
            <input
              autoFocus
              value={editingActualStart}
              onChange={e => setEditingActualStart(e.target.value)}
              className="w-[54px] rounded-md bg-secondary/80 px-1 py-0.5 text-center tabular-nums text-caption focus:outline-none focus:ring-1 focus:ring-primary/40"
              placeholder="HH:MM"
              onKeyDown={e => {
                if ((e.key === 'Enter' && !isImeEnter(e.nativeEvent))) handleSaveActualTime(block.id);
                if (e.key === 'Escape') setEditingActualBlockId(null);
              }}
            />
            <span className="text-caption2 text-muted-foreground/55">→</span>
            <input
              value={editingActualEnd}
              onChange={e => setEditingActualEnd(e.target.value)}
              className="w-[54px] rounded-md bg-secondary/80 px-1 py-0.5 text-center tabular-nums text-caption focus:outline-none focus:ring-1 focus:ring-primary/40"
              placeholder="HH:MM"
              onKeyDown={e => {
                if ((e.key === 'Enter' && !isImeEnter(e.nativeEvent))) handleSaveActualTime(block.id);
                if (e.key === 'Escape') setEditingActualBlockId(null);
              }}
              onBlur={() => handleSaveActualTime(block.id)}
            />
          </div>
        )}

        {/* Content area — anchored to the primary (actual or plan) block, not always y=0 */}
        {(() => {
          const planTopOffset = showPlan ? Math.max(0, minToY(Math.max(planStart, axisStartMin)) - top) : 0;
          const actTopOffset = showActual ? Math.max(0, minToY(Math.max(actualStart, axisStartMin)) - top) : 0;
          const planBoxH = showPlan ? planSegH : 0;
          const actBoxH = showActual ? actSegH : 0;
          // In Both mode with both plan and actual, anchor content to whichever
          // box is taller so the title has room to render. Otherwise a just-started
          // timer (actual ~12px) would squash the title into an invisible strip
          // while the 60-min plan frame sits empty next to it.
          // Only fall back to the plan frame while the actual bar is too thin to
          // hold a title; otherwise the solid block that really happened owns it
          // (moving it into the plan frame left the actual block blank).
          const bothPresent = showPlan && showActual;
          const useTallestFrame = bothPresent && actBoxH < 24 && planBoxH > actBoxH;
          const contentTopOffset = useTallestFrame
            ? planTopOffset
            : (showActual ? actTopOffset : planTopOffset);
          const contentHeight = useTallestFrame
            ? planBoxH
            : (showActual ? actBoxH : showPlan ? planBoxH : height);
          /** Outer shell is inflated (outerMinH) but title sat in thin act Seg band — vertically center across full pill */
          const compactContentFullShell = veryCompactLayout && contentHeight > 0 && contentHeight <= height - 4;
          // Short frames: top-align with slim padding so overflow clips the
          // meta row, never the title (centered content was cut at both edges).
          // A block grown to fit its wrapped title also top-aligns, so the title is never cut at the top.
          const shortContentFrame = !compactContentFullShell && (contentHeight < 56 || fitPx > 0);
          return (
        <div
          className={cn(
            "absolute left-0 right-0 z-10 overflow-hidden",
            veryCompactLayout ? "px-0 py-0" : shortContentFrame ? "px-3.5 py-1.5 flex flex-col justify-start" : "px-3.5 py-2.5 flex flex-col justify-center",
            tallNarrowLayout && !veryCompactLayout && "items-center text-center"
          )}
          style={{
            top: compactContentFullShell ? 0 : contentTopOffset,
            height: compactContentFullShell ? height : contentHeight,
          }}
        >
          {(() => {
            const timeStr = `${fmtTime(planStart)} → ${fmtTime(planEnd)}`;
            const planDurationMin = planEnd - planStart;
            const durationStr = (() => { const total = Math.round(planDurationMin); const h = Math.floor(total / 60); const m = total % 60; return h > 0 ? `${h}h${m > 0 ? ` ${m}m` : ''}` : `${m}m`; })();
            const actualDurationMin = hasActual ? Math.max(0, actualEnd - actualStart) : 0;
            const actualDurationStr = (() => {
              const total = Math.round(actualDurationMin);
              const h = Math.floor(total / 60);
              const m = total % 60;
              return h > 0 ? `${h}h${m > 0 ? ` ${m}m` : ''}` : `${m}m`;
            })();
            const showCombinedBothMeta = blockMode === 'both' && hasPlan && hasActual;
            const stackTimeMeta =
              compactLayout || narrowLayout || tallNarrowLayout || showCombinedBothMeta;
            /** Planned / Both(plan-only strip): subtitles. Doing view: omit — block geometry is enough */
            const showPlanRowTime =
              blockMode !== 'actual' &&
              !showCombinedBothMeta &&
              (blockMode === 'both' ? hasPlan : blockMode === 'plan');
            /** Compact strip: prefer actual duration in Doing mode */
            const compactDurationLabel =
              blockMode === 'actual' && hasActual ? actualDurationStr : durationStr;
            const hideElapsedWhileTiming = isTimerActive && !block.isCompleted;
            const maxDurMin = Math.max(planDurationMin, actualDurationMin);
            const planBarPct = maxDurMin > 0 ? (planDurationMin / maxDurMin) * 100 : 100;
            const actualBarPct = maxDurMin > 0 ? (actualDurationMin / maxDurMin) * 100 : 100;
            const overrunMin = actualDurationMin - planDurationMin;
            const showPlanActualBars = false;
            return (
              <>
                {veryCompactLayout ? (
                  /* Very compact pills — flex-centered so text sits mid-block, not at top edge */
                  <div className="absolute inset-x-0 inset-y-0 flex" style={{ alignItems: 'safe center' }}>
                    <div
                      className={cn(
                        'flex min-w-0 w-full items-center',
                        ultraShortOuter || (isPhone && narrowLayout) ? 'gap-1 px-2' : 'gap-[6px] px-[14px]',
                      )}
                    >
                    {!ultraNarrowLayout && (block.emoji || tagIcon) && (
                      <span
                        className={cn(
                          'inline-flex flex-shrink-0 items-center justify-center leading-none',
                          ultraShortOuter ? 'h-3 min-w-[10px] text-caption' : 'h-3.5 w-3.5 text-footnote',
                        )}
                        style={{ margin: 0, lineHeight: 1, opacity: block.isCompleted ? 0.5 : 1 }}
                      >
                        <DoodleEmoji emoji={(block.emoji || tagIcon)!} />
                      </span>
                    )}
                    <span
                      role="button"
                      tabIndex={0}
                      data-block-title="true"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (calendarMode) { calendarMode.onOpenBlock(block); return; }
                        setSelectedResumeBlockId(block.id);
                        if (!block.readOnly) setEditorBlockId(block.id);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          e.stopPropagation();
                          (e.currentTarget as HTMLElement).click();
                        }
                      }}
                      className="min-w-0 flex-1 cursor-text leading-tight"
                      style={{
                        fontSize: ultraShortOuter ? '13px' : microLayout ? '13px' : ultraNarrowLayout ? '14px' : '15px',
                        fontWeight: 500,
                        lineHeight: 1.2,
                        overflowWrap: 'anywhere',
                        margin: 0,
                        color: block.isCompleted
                          ? tintedText(0.12)
                          : !block.title?.trim()
                            ? 'hsl(var(--muted-foreground) / 0.55)'
                            : isPlanOnly ? tintedText(0.45) : 'hsl(var(--foreground))',
                        fontStyle: !block.title?.trim() ? 'italic' : undefined,
                      }}
                    >
                      {hideTitleTooNarrow ? '' : displayBlockTitle(block.title)}
                    </span>
                    {!hideElapsedWhileTiming && !narrowLayout && blockWidthPx >= 280 && compactDurationLabel.length <= 10 && (
                      <span
                        className="flex-shrink-0 tabular-nums text-muted-foreground/60 leading-none"
                        style={{ fontSize: '13px', fontWeight: 500, lineHeight: 1, margin: 0 }}
                      >
                        {compactDurationLabel}
                      </span>
                    )}
                    </div>
                  </div>
                ) : (
                  <>
                    <div className={cn("flex items-center gap-1.5 min-w-0", tallNarrowLayout && "w-full justify-center")}>
                      {!suppressLeadingMeta && (block.emoji || tagIcon) && (
                        <span className="inline-flex h-4 w-4 flex-shrink-0 items-center justify-center leading-none"
                          style={{ fontSize: compactLayout ? '14px' : '15px', opacity: block.isCompleted ? 0.5 : 1 }}>
                          <DoodleEmoji emoji={(block.emoji || tagIcon)!} />
                        </span>
                      )}
                      <span
                        role="button"
                        tabIndex={0}
                        data-block-title="true"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (calendarMode) { calendarMode.onOpenBlock(block); return; }
                          setSelectedResumeBlockId(block.id);
                          if (!block.readOnly) setEditorBlockId(block.id);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            e.stopPropagation();
                            (e.currentTarget as HTMLElement).click();
                          }
                        }}
                        className={cn("min-w-0 cursor-text leading-[1.2]", tallNarrowLayout ? "text-center" : "flex-1")}
                        style={{
                        fontSize: titleFontSize,
                        fontWeight: 500,
                        overflowWrap: 'anywhere',
                        color: block.isCompleted
                          ? tintedText(0.12)
                          : !block.title?.trim()
                            ? 'hsl(var(--muted-foreground) / 0.55)'
                            : isPlanOnly ? (isDarkMode ? 'hsl(0 0% 100% / 0.9)' : tintedText(0.48)) : 'hsl(var(--foreground))',
                        textShadow: isDarkMode && !block.isCompleted ? '0 1px 1.5px rgba(0,0,0,0.30)' : undefined,
                        fontStyle: !block.title?.trim() ? 'italic' : undefined,
                      }}
                      >
                        {hideTitleTooNarrow ? '' : displayBlockTitle(block.title)}
                      </span>
                    </div>
                    {editingTimeBlockId === block.id && (
                      <div className={cn("mt-0.5 gap-1", narrowLayout ? "flex flex-col items-center" : "flex items-center flex-wrap")} onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
                        <input
                          autoFocus
                          value={editingTimeStart}
                          onChange={e => setEditingTimeStart(e.target.value)}
                          className="w-[52px] tabular-nums bg-secondary/90 rounded px-1 py-0.5 text-center focus:outline-none focus:ring-2 focus:ring-primary/35"
                          style={{ fontSize: compactLayout ? '13px' : '14px' }}
                          placeholder="HH:MM"
                          onKeyDown={e => {
                            if ((e.key === 'Enter' && !isImeEnter(e.nativeEvent))) handleSaveBlockTime(block.id);
                            if (e.key === 'Escape') setEditingTimeBlockId(null);
                          }}
                        />
                        <span className="text-muted-foreground/50" style={{ fontSize: '13px' }}>{narrowLayout ? '↓' : '→'}</span>
                        <input
                          value={editingTimeEnd}
                          onChange={e => setEditingTimeEnd(e.target.value)}
                          className="w-[52px] tabular-nums bg-secondary/90 rounded px-1 py-0.5 text-center focus:outline-none focus:ring-2 focus:ring-primary/35"
                          style={{ fontSize: compactLayout ? '13px' : '14px' }}
                          placeholder="HH:MM"
                          onKeyDown={e => {
                            if ((e.key === 'Enter' && !isImeEnter(e.nativeEvent))) handleSaveBlockTime(block.id);
                            if (e.key === 'Escape') setEditingTimeBlockId(null);
                          }}
                          onBlur={() => handleSaveBlockTime(block.id)}
                        />
                      </div>
                    )}
                    {editingTimeBlockId !== block.id && !ultraNarrowLayout && (
                      <div className={cn(
                        "mt-0.5",
                        stackTimeMeta ? "flex flex-col gap-0.5" : "flex items-center gap-1 flex-wrap",
                        tallNarrowLayout ? "items-center text-center" : stackTimeMeta ? "items-start" : ""
                      )}>
                        {/* Plan subtitle — Planned tab, or Both when this block is plan-only */}
                        {showPlanRowTime &&
                          (blockMode === 'plan' ? (
                          <button
                            className="max-w-full whitespace-nowrap tabular-nums leading-none text-muted-foreground/70 hover:text-primary hover:underline underline-offset-2 transition-colors cursor-pointer bg-transparent border-none p-0"
                            style={{ fontSize: timeFontSize, fontWeight: 500 }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingTimeBlockId(block.id);
                              setEditingTimeStart(fmtTime(planStart));
                              setEditingTimeEnd(fmtTime(planEnd));
                            }}
                            onMouseDown={e => e.stopPropagation()}
                          >
                            {narrowLayout ? durationStr : timeStr}
                          </button>
                        ) : (
                          <span
                            className="max-w-full whitespace-nowrap tabular-nums leading-none text-muted-foreground/70"
                            style={{ fontSize: timeFontSize, fontWeight: 500 }}
                          >
                            {narrowLayout ? durationStr : timeStr}
                          </span>
                        ))}
                        {hasActual && blockMode === 'actual' && editingActualBlockId === block.id && (
                          <div className="flex items-center gap-1" onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
                            <span style={{ fontSize: timeFontSize, color: blockColor }}>(</span>
                            <input
                              autoFocus
                              value={editingActualStart}
                              onChange={e => setEditingActualStart(e.target.value)}
                              className="w-[52px] tabular-nums bg-secondary rounded px-1 py-0 text-center focus:outline-none focus:ring-1 focus:ring-primary/40"
                              style={{ fontSize: compactLayout ? '13px' : '14px' }}
                              placeholder="HH:MM"
                              onKeyDown={e => {
                                if ((e.key === 'Enter' && !isImeEnter(e.nativeEvent))) handleSaveActualTime(block.id);
                                if (e.key === 'Escape') setEditingActualBlockId(null);
                              }}
                            />
                            <span className="text-muted-foreground/50" style={{ fontSize: '13px' }}>→</span>
                            <input
                              value={editingActualEnd}
                              onChange={e => setEditingActualEnd(e.target.value)}
                              className="w-[52px] tabular-nums bg-secondary rounded px-1 py-0 text-center focus:outline-none focus:ring-1 focus:ring-primary/40"
                              style={{ fontSize: compactLayout ? '13px' : '14px' }}
                              placeholder="HH:MM"
                              onKeyDown={e => {
                                if ((e.key === 'Enter' && !isImeEnter(e.nativeEvent))) handleSaveActualTime(block.id);
                                if (e.key === 'Escape') setEditingActualBlockId(null);
                              }}
                              onBlur={() => handleSaveActualTime(block.id)}
                            />
                            <span style={{ fontSize: timeFontSize, color: blockColor }}>)</span>
                          </div>
                        )}
                        {/* "Xm doing/done" — only show for completed blocks */}
                        {showCombinedBothMeta && block.isCompleted && (showPlanActualBars ? (
                          <div className="mt-1.5 space-y-[4px]" onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
                            <div className="flex items-center gap-1.5">
                              <span className="text-muted-foreground/50 flex-shrink-0 tabular-nums" style={{ fontSize: '13px', minWidth: '22px' }}>{t('plan.bar.plan')}</span>
                              <div className="relative flex-1 h-[4px]">
                                <DoodleBar pct={planBarPct} thickness={4} color={colorWithAlpha(0.35)} trackColor="hsl(var(--muted) / 0.3)" seed={1} />
                              </div>
                              <span className="text-muted-foreground/55 tabular-nums flex-shrink-0" style={{ fontSize: '13px', minWidth: '28px', textAlign: 'right' }}>{durationStr}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="flex-shrink-0 tabular-nums" style={{ fontSize: '13px', color: blockColor, minWidth: '22px' }}>{t('plan.bar.done')}</span>
                              <div className="relative flex-1 h-[4px]">
                                <DoodleBar pct={actualBarPct} thickness={4} color={blockColor} trackColor="hsl(var(--muted) / 0.3)" seed={2} />
                              </div>
                              <span className="tabular-nums flex-shrink-0" style={{ fontSize: '13px', color: blockColor, minWidth: '28px', textAlign: 'right' }}>
                                {actualDurationStr}{Math.abs(overrunMin) >= 3 ? ` ${overrunMin > 0 ? '+' : ''}${overrunMin}m` : ''}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1 whitespace-nowrap leading-none rounded-full px-1.5 py-[3px] font-medium"
                            style={{ fontSize: '13px', backgroundColor: colorWithAlpha(0.12), color: blockColor }}
                          >
                            <DoodleTick done={!!block.isCompleted} variant={block.id.charCodeAt(0) || 0} color="currentColor" className="h-3 w-3" />
                            {actualDurationStr}
                          </span>
                        ))}
                        {!calendarMode && !hasActual && isTodo && hasPlan && (!isViewingToday || planEnd <= nowMin) && (
                          editingActualBlockId === block.id ? (
                            <div className="flex items-center gap-1" onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
                              <input
                                autoFocus
                                value={editingActualStart}
                                onChange={e => setEditingActualStart(e.target.value)}
                                className="w-[52px] tabular-nums bg-secondary rounded px-1 py-0 text-center focus:outline-none focus:ring-1 focus:ring-primary/40"
                                style={{ fontSize: compactLayout ? '13px' : '14px' }}
                                placeholder="HH:MM"
                                onKeyDown={e => {
                                  if ((e.key === 'Enter' && !isImeEnter(e.nativeEvent))) handleSaveActualTime(block.id);
                                  if (e.key === 'Escape') setEditingActualBlockId(null);
                                }}
                              />
                              <span className="text-muted-foreground/50" style={{ fontSize: '13px' }}>→</span>
                              <input
                                value={editingActualEnd}
                                onChange={e => setEditingActualEnd(e.target.value)}
                                className="w-[52px] tabular-nums bg-secondary rounded px-1 py-0 text-center focus:outline-none focus:ring-1 focus:ring-primary/40"
                                style={{ fontSize: compactLayout ? '13px' : '14px' }}
                                placeholder="HH:MM"
                                onKeyDown={e => {
                                  if ((e.key === 'Enter' && !isImeEnter(e.nativeEvent))) handleSaveActualTime(block.id);
                                  if (e.key === 'Escape') setEditingActualBlockId(null);
                                }}
                                onBlur={() => handleSaveActualTime(block.id)}
                              />
                            </div>
                          ) : (
                            <button
                              className="text-muted-foreground/40 hover:text-primary transition-colors bg-transparent border-none p-0 cursor-pointer"
                              style={{ fontSize: compactLayout ? '13px' : largeBlockLayout ? '14px' : '13px' }}
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingActualBlockId(block.id);
                                setEditingActualStart(fmtTime(planStart));
                                setEditingActualEnd(fmtTime(planEnd));
                              }}
                              onMouseDown={e => e.stopPropagation()}
                            >
                              {lang === 'zh' ? '记录实际时间' : 'Log actual'}
                            </button>
                          )
                        )}
                        {!hideElapsedWhileTiming && !compactLayout && !microLayout && !hasActual && !showCombinedBothMeta && (
                          <span
                            className="whitespace-nowrap leading-none text-muted-foreground/60"
                            style={{ fontSize: timeFontSize }}
                          >
                            {blockMode === 'actual' ? `Not started` : durationStr}
                          </span>
                        )}
                      </div>
                    )}
                  </>
                )}
                {/* Progress bar — recorded partial progress on an open task */}
                {blockProgressPct != null && height > 48 && !isEditingThis && (
                  <div className="flex items-center gap-1 mt-1" onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
                    <div
                      className="flex-1 h-1.5 cursor-pointer relative"
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const pct = Math.round(((e.clientX - rect.left) / rect.width) * 100 / 5) * 5;
                        const clamped = Math.max(0, Math.min(100, pct));
                        onUpdateTodo(parentTimerId, { progress: clamped, is_completed: clamped >= 100 });
                      }}
                    >
                      <DoodleBar pct={blockProgressPct} thickness={6} color={colorWithAlpha(0.5)} trackColor="hsl(var(--muted) / 0.5)" seed={3} />
                    </div>
                    <span
                      className="text-muted-foreground/50 tabular-nums"
                      style={{ fontSize: blockWidthPx >= 215 && height >= 150 ? '14px' : blockWidthPx >= 185 && height >= 110 ? '13px' : '13px' }}
                    >
                      {blockProgressPct}%
                    </span>
                  </div>
                )}
              </>
            );
          })()}
          {block.photos && block.photos.length > 0 && height > 56 && !isEditingThis && (
            <div className="flex gap-1 mt-0.5">
              {block.photos.slice(0, Math.min(3, Math.floor((height - 48) / 20))).map((photo, idx) => (
                <StorageImage key={idx} src={photo} alt="" className="w-6 h-6 rounded object-cover flex-shrink-0" />
              ))}
              {block.photos.length > 3 && <span className="text-caption2 text-muted-foreground/60 self-end">+{block.photos.length - 3}</span>}
            </div>
          )}
        </div>
          );
        })()}
        </div>
        {hasHiddenSiblings && (
          <div
            className="absolute top-1 right-1 z-30 flex items-center justify-center rounded-full leading-none font-medium tabular-nums select-none pointer-events-auto"
            style={{
              minWidth: 20,
              padding: '2px 6px',
              fontSize: 13,
              background: hiddenBadgeBg,
              color: hiddenBadgeFg,
            }}
            title={hiddenBadgeTitle}
          >
            +{hiddenSiblingIds.length}
          </div>
        )}
      </div>
    );
  };

  // Vertical position of the "left today" pill (null when it is not shown). Shared by
  // the pill itself and by the free-time gap pills, so the two never collide.
  const remainingPillLayout = (() => {
    if (calendarMode || !(isViewingToday && nowMin < END_TOTAL_MIN - 5 && planBlocks.length > 0)) return null;
    const GAP_AFTER_BLOCK_PX = 22;
    /** Clear the 1px now line + blur so the pill sits clearly in "future".
        Bumped past the 14px comfort floor because 14px still reads as "stuck to the
        block that just ended" when the block ends right on the now line. */
    const CLEAR_BELOW_NOW_PX = 24;
    const bedMin = BEDTIME_HOUR * 60 + BEDTIME_MINUTE;
    const remainingMin = Math.max(0, bedMin - nowMin);
    const remainingFullPill = remainingMin >= 45;
    const belowNowY = minToY(nowPreciseMin) + CLEAR_BELOW_NOW_PX;
    // Anchor to the live now-line, but never let the pill land on top of a
    // block whose vertical span it would overlap (e.g. a planned block that
    // straddles the now line). Tuck it just below any such block instead.
    const PILL_HEIGHT_PX = 30;
    /** Same rationale as CLEAR_BELOW_NOW_PX — the pill needs breathing room from
        the block above, not just non-overlap. 10px reads as visually glued. */
    const CLEAR_BELOW_BLOCK_PX = 22;
    const ranges = blocksForColumns
      .map(b => ({
        top: minToY(Math.min(b.startMin, b.planStartMin ?? Infinity, b.actualStartMin ?? Infinity)),
        bottom: minToY(Math.max(b.endMin, b.planEndMin ?? -Infinity, b.actualEndMin ?? -Infinity)),
      }))
      .sort((a, b) => a.bottom - b.bottom);
    let anchorY = belowNowY;
    for (const r of ranges) {
      if (r.bottom > anchorY - CLEAR_BELOW_BLOCK_PX && r.top < anchorY + PILL_HEIGHT_PX) {
        anchorY = r.bottom + CLEAR_BELOW_BLOCK_PX;
      }
    }
    const maxTopBeforeBed = Math.max(0, minToY(END_TOTAL_MIN) - 48);
    const topPx = Math.min(Math.max(GAP_AFTER_BLOCK_PX + minToY(WAKE_TOTAL_MIN), anchorY), maxTopBeforeBed);
    return { topPx, heightPx: PILL_HEIGHT_PX, remainingFullPill };
  })();

  return (
    <div
      data-plan-timeline="true"
      className="select-none flex-1 flex flex-col min-h-0 relative isolate"
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => { handlePointerUp(e.clientX, e.clientY); }}
      onPointerCancel={(e) => { handlePointerUp(e.clientX, e.clientY); }}
      onPointerLeave={(e) => {
        // Block drags continue via window listeners — only cancel free-range
        // selection if the pointer leaves without capture (desktop mouse).
        if (dragging || rangeDragging) return;
        handlePointerUp(e.clientX, e.clientY);
      }}
    >
      <DoodleWobbleDefs />
      {/* Timeline area. The maxHeight used to be a flat 600px which, on
          common laptop windows (~800px tall), often cut tasks off mid-block
          even though there was empty space below. Switching to a viewport-
          aware clamp lets the timeline grow with the window but still caps
          on huge monitors so it doesn't eat the entire screen. */}
      <div
        className="relative flex flex-1 overflow-y-auto scrollbar-slim"
        // The running-timer pill's height stays free below the last block (pm-05).
        style={{ maxHeight: calendarMode && calendarMaxHeightPx ? calendarMaxHeightPx : 'min(820px, calc(100vh - 220px))', minHeight: 360, paddingBottom: 'var(--timer-pill-reserve, 0px)', ...TL_EDGE_FADE }}
        ref={containerRef}
        onDragOver={handleTimelineDragOver}
        onDrop={handleTimelineDrop}
        onDragLeave={handleTimelineDragLeave}
        onWheel={handleTimelineWheel}
      >
        {/* Hour labels + quiet “remaining” line (same column as screenshot) */}
        <div
          data-testid="timeline-time-rail"
          className="flex-shrink-0 relative z-20 overflow-visible"
          style={{ width: railWidthPx, height: totalHeight }}
        >
          {hours.map(h => {
            const top = minToY(h * 60);
            const isMidnight = h === 24; // continuous hour 24 = 00:00 next day
            const isYesterday = h < 0;
            return (
              <div
                key={h}
                className={cn("absolute inset-x-0 flex -translate-y-1/2 items-center justify-end", isPhone ? "pr-1" : "pr-2.5")}
                style={{ top }}
              >
                <span
                  className="font-sans tabular-nums leading-none tracking-tight"
                  style={{
                    fontSize: isMidnight ? '13px' : '13px',
                    fontWeight: isMidnight ? 600 : 500,
                    color: isMidnight
                      ? isDarkMode ? 'hsl(214 60% 68% / 0.55)' : 'hsl(214 50% 48% / 0.55)'
                      : timelineRailLabelColor,
                    opacity: isYesterday ? 0.5 : 1,
                  }}
                >
                  {hourLabel(h)}
                </span>
              </div>
            );
          })}
        </div>

        {/* Timeline content */}
        <div
          className={cn(
            "flex-1 relative transition-colors",
            dragTaskTitle && "bg-primary/[0.03]",
          )}
          // pan-y: a finger swipe scrolls the day. Range picking on touch
          // needs a press-and-hold first (see startRangeSelection below).
          style={{ height: totalHeight, touchAction: 'pan-y' }}
          // No native title hint here: the OS draws it past the window edge in a
          // narrow window, and it popped up over the whole canvas on every hover.
          data-testid="plan-timeline-canvas"
          onDragOver={handleTimelineDragOver}
          onDrop={handleTimelineDrop}
          onDragLeave={handleTimelineDragLeave}
          onPointerDown={(e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            const target = e.target as HTMLElement;
            if (target.closest('[data-plan-block="true"]') || target.closest('[data-range-handle="true"]') || target.closest('[data-creation-card="true"]')) return;
            if (selectedRange) {
              setSlotAddTitle('');
              setSelectedSlots(new Set());
              setCustomRange(null);
              return;
            }
            if (e.pointerType === 'mouse') {
              e.preventDefault();
              try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* older WebKit */ }
              startRangeSelection(e.clientY);
              return;
            }
            // Touch / pen: only a press-and-hold starts a selection, so a
            // normal swipe through the timeline just scrolls.
            cancelLongPress();
            const startX = e.clientX;
            const startY = e.clientY;
            const pointerId = e.pointerId;
            const onMove = (ev: PointerEvent) => {
              if (ev.pointerId !== pointerId) return;
              if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > LONG_PRESS_SLOP_PX) cancelLongPress();
            };
            const onEnd = (ev: PointerEvent) => { if (ev.pointerId === pointerId) cancelLongPress(); };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onEnd);
            window.addEventListener('pointercancel', onEnd);
            const timer = window.setTimeout(() => {
              cleanup();
              longPressRef.current = null;
              try { navigator.vibrate?.(10); } catch { /* unsupported */ }
              startRangeSelection(startY);
            }, LONG_PRESS_MS);
            const cleanup = () => {
              window.clearTimeout(timer);
              window.removeEventListener('pointermove', onMove);
              window.removeEventListener('pointerup', onEnd);
              window.removeEventListener('pointercancel', onEnd);
            };
            longPressRef.current = cleanup;
          }}
        >
          {isViewingToday && nowMin > WAKE_TOTAL_MIN && (
            <div
              className="absolute left-0 right-0 top-0 pointer-events-none"
              style={{
                height: minToY(Math.min(nowPreciseMin, END_TOTAL_MIN)),
                ...(timelinePastTint
                  ? { backgroundColor: timelinePastTint }
                  : { backgroundColor: 'hsl(var(--muted) / 0.16)' }),
              }}
            />
          )}

          {/* Hand-drawn margin rule, like a notebook margin line, with a tick at
              every hour: the one vertical thread the eye follows from wake to
              bed. Branches from each leftmost block hook back onto it. */}
          <TimelineMarginRule color={isDarkMode ? 'hsl(var(--foreground) / 0.26)' : 'hsl(var(--foreground) / 0.30)'} totalHeight={totalHeight} tickYs={hours.map(h => minToY(h * 60))} />
          {positioned.map(({ block, col }) => {
            if (col !== 0) return null;
            const startMinForBranch = block.actualStartMin ?? block.startMin;
            const blockTop = minToY(Math.max(axisStartMin, Math.min(END_TOTAL_MIN, startMinForBranch)));
            const tagColor = getThemedTagColor(block.tags, block.title);
            const accentColor =
              tagColor
              || (block.source === 'imported' ? '#8B91A8' : isDarkMode ? 'hsl(18, 45%, 57%)' : 'hsl(18, 45%, 55%)');
            // Block's left edge in px = content-column-left (0) + leftPct% of column width.
            // Because col 0 always means leftPct === 0, the block starts at x = gap/2 (≈3px).
            // We render the branch out to ~that x.
            const blockLeftPx = 3;
            return (
              <TimelineSpineBranch
                key={`spine-branch-${block.id}`}
                top={blockTop}
                blockLeftPx={Math.max(SPINE_X_PX + 8, blockLeftPx + 28)}
                accentColor={accentColor}
                isDarkMode={isDarkMode}
              />
            );
          })}

          {/* Half-hour slot grid: solid hour lines + dashed mid-hour lines */}
          {allSlots.map(slot => {
            const top = minToY(slot.startMin);
            const isTopHalf = slot.half === 0;
            const isMidnightHour = slot.startMin === 24 * 60; // 00:00 divider
            return (
              <div
                key={`slot-${slot.key}`}
                className={cn("absolute left-0 right-0 transition-colors pointer-events-none")}
                style={{
                  top,
                  height: minToY(slot.endMin) - minToY(slot.startMin),
                  // Hour, half-hour and midnight lines are all pencilled SVG strokes
                  // (TimelineHourLine / TimelineHalfHourLine): no CSS borders left.
                }}
              >
                {isTopHalf && !isMidnightHour && (
                  <TimelineHourLine variant={Math.floor(slot.startMin / 60)} color={timelineHourLineColor} fade />
                )}
                {isTopHalf && isMidnightHour && (
                  <TimelineHourLine variant={1} strokeWidth={2} fade color={isDarkMode ? 'hsl(214 60% 68% / 0.32)' : 'hsl(214 50% 48% / 0.26)'} />
                )}
                {!isTopHalf && (
                  <TimelineHalfHourLine variant={Math.floor(slot.startMin / 30)} color={timelineHalfHourLineColor} />
                )}
              </div>
            );
          })}

          {/* Drop preview block */}
          {dropIndicatorMin !== null && (() => {
            const dragTodo = (dragTaskId ? todos.find(t => t.id === dragTaskId) : undefined)
              || (dragTaskTitle ? todos.find(t => t.title === dragTaskTitle) : undefined);
            const previewTitle = dragTodo?.title || dragTaskTitle || '';
            const previewDur = getSmartDuration(previewTitle, dragTodo?.tags);
            const durLabel = previewDur >= 60 ? `${previewDur / 60}h` : `${previewDur}m`;
            const isPastDrop = isElapsedSlot({
              viewingDate: viewingDateKey,
              today: format(new Date(), 'yyyy-MM-dd'),
              boundaryMin: dropIndicatorMin,
              nowMin,
              strict: true,
            });
            const previewTagColor = getThemedTagColor(dragTodo?.tags, previewTitle);
            const previewColor = previewTagColor || (isPastDrop ? '#4B9478' : 'hsl(var(--primary))');
            const previewColorWithAlpha = (alpha: number) => {
              // Tag colors are now hsl(var(--…)/a) strings, not 6-digit hex, so the
              // old `${color}${alphaHex}` concat produced malformed values like
              // `hsl(...)8c` — invalid border/background → an invisible drop preview.
              // color-mix applies the alpha for any color format (same helper the
              // focus timer uses).
              if (previewTagColor) return `color-mix(in srgb, ${previewTagColor} ${Math.round(alpha * 100)}%, transparent)`;
              return isPastDrop ? `rgba(75, 148, 120, ${alpha})` : `hsl(var(--primary) / ${alpha})`;
            };
            const previewDashColor = previewColorWithAlpha(isPastDrop ? 0.42 : 0.55);
            const previewHeight = Math.max(minToY(Math.min(dropIndicatorMin + previewDur, END_TOTAL_MIN)) - minToY(dropIndicatorMin), 28);
            const previewCompact = previewHeight < 46;
            return (
              <div
                className="absolute left-0 right-0 z-40 overflow-visible pointer-events-none"
                style={{
                  top: minToY(dropIndicatorMin),
                  height: previewHeight,
                  borderRadius: `${BLOCK_CORNER_PX}px`,
                  border: '1px solid transparent',
                  background: `linear-gradient(180deg, ${previewColorWithAlpha(isPastDrop ? 0.13 : 0.07)} 0%, ${previewColorWithAlpha(isPastDrop ? 0.045 : 0.025)} 100%)`,
                  boxShadow: `0 8px 24px ${previewColorWithAlpha(0.04)}`,
                  '--sparkle-color': previewColorWithAlpha(0.9),
                } as CssVarStyle}
              >
                <SketchOutline seed="drop-preview" color={previewDashColor} radius={BLOCK_CORNER_PX} width={1} dash="5 4" />
                <SparkleBurst seed={`preview-${dragTaskId || dragTaskTitle || 'x'}`} count={16} />
                {isPastDrop && (
                  <div
                    className="absolute left-0 top-0 bottom-0 w-[3px]"
                    style={{ backgroundColor: previewColorWithAlpha(0.32) }}
                  />
                )}
                <div className={cn('flex h-full min-w-0 items-center gap-2 px-3', isPastDrop && 'pl-3.5')}>
                  {isPastDrop && <span className="flex-shrink-0 text-footnote leading-none" style={{ color: previewColor }}>✓</span>}
                  <span className="min-w-0 flex-1 truncate text-footnote font-medium leading-none text-foreground/88">
                    {previewTitle || t(isPastDrop ? 'plan.dropToLogActual' : 'plan.dropToSchedule')}
                  </span>
                  {!previewCompact && (
                    <span className="flex-shrink-0 tabular-nums text-caption2 leading-none text-muted-foreground/55">
                      {fmtTime(dropIndicatorMin)} → {fmtTime(Math.min(dropIndicatorMin + previewDur, END_TOTAL_MIN))}
                    </span>
                  )}
                  <span
                    className="flex-shrink-0 rounded-full bg-background/75 px-1.5 py-[2px] text-caption2 font-medium leading-none shadow-[inset_0_0_0_1px_hsl(var(--border)/0.35)]"
                    style={{ color: previewColor }}
                  >
                    {isPastDrop ? `✓ ${durLabel}` : durLabel}
                  </span>
                </div>
              </div>
            );
          })()}


          {/* Inline creation card at selected range — looks like a dashed plan block */}
          {selectedRange && (() => {
            const rangeTop = minToY(selectedRange.startMin);
            const rangeHeight = Math.max(minToY(selectedRange.endMin) - rangeTop, 52);
            const isPastRange = isElapsedSlot({
              viewingDate: viewingDateKey,
              today: format(new Date(), 'yyyy-MM-dd'),
              boundaryMin: selectedRange.endMin,
              nowMin,
            });
            const creationTagColor = slotAddTitle.trim() ? getThemedTagColor(undefined, slotAddTitle.trim()) : undefined;
            const pastAccent = '#4B9478';
            const borderColor = creationTagColor || (isPastRange ? pastAccent : 'hsl(var(--muted-foreground) / 0.45)');
            const shellFill = creationTagColor
              ? `linear-gradient(180deg, color-mix(in srgb, hsl(var(--card)) 90%, ${creationTagColor} 10%) 0%, color-mix(in srgb, hsl(var(--card)) 96%, ${creationTagColor} 4%) 100%)`
              : isPastRange
                ? 'linear-gradient(180deg, hsl(152 30% 20% / 0.16) 0%, hsl(152 24% 14% / 0.08) 100%)'
                : 'linear-gradient(180deg, hsl(var(--card) / 0.22) 0%, hsl(var(--card) / 0.08) 100%)';
            const composerBg = creationTagColor
              ? `color-mix(in srgb, hsl(var(--card)) 84%, ${creationTagColor} 16%)`
              : isDarkMode
                ? 'hsl(var(--card) / 0.92)'
                : 'hsl(var(--card) / 0.96)';
            const startH = Math.floor(selectedRange.startMin / 60);
            const startM = selectedRange.startMin % 60;
            const endH = Math.floor(selectedRange.endMin / 60);
            const endM = selectedRange.endMin % 60;
            const durationMin = selectedRange.endMin - selectedRange.startMin;
            const durH = Math.floor(durationMin / 60);
            const durM = durationMin % 60;
            const durStr = durH > 0 ? `${durH}h${durM > 0 ? ` ${durM}m` : ''}` : `${durM}m`;
            const applyTimeEdit = (field: 'start' | 'end', value: string) => {
              const match = value.match(/^(\d{1,2}):(\d{2})$/);
              if (!match) return;
              const h = parseInt(match[1], 10);
              const m = parseInt(match[2], 10);
              if (h < 0 || h > 23 || m < 0 || m > 59) return;
              const newMin = h * 60 + m;
              if (field === 'start' && newMin < selectedRange.endMin) {
                setCustomRange({ startMin: newMin, endMin: selectedRange.endMin });
              } else if (field === 'end' && newMin > selectedRange.startMin) {
                setCustomRange({ startMin: selectedRange.startMin, endMin: newMin });
              }
            };

            const dismiss = () => { setSlotAddTitle(''); setSelectedSlots(new Set()); setCustomRange(null); };
            return (
              <div
                data-creation-card="true"
                className="absolute left-0 right-0 z-30"
                style={{ top: rangeTop, height: rangeHeight }}
                onMouseDown={e => e.stopPropagation()}
              >
                <div className="absolute inset-0 rounded-[10px]" style={{ background: shellFill }} />
                {isPastRange && (
                  <div
                    className="absolute left-0 top-0 bottom-0 w-[3px] rounded-l-[10px]"
                    style={{ backgroundColor: pastAccent }}
                  />
                )}
                <div
                  className="absolute inset-[3px] z-10"
                >
                  <form
                    className="relative h-full rounded-[10px] border border-transparent px-3 shadow-[0_8px_22px_hsl(var(--foreground)/0.10)] backdrop-blur-md"
                    style={{
                      maxWidth: 'none',
                      background: composerBg,
                    }}
                    onSubmit={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      confirmSlotCreate();
                    }}
                    onPointerDown={e => e.stopPropagation()}
                  >
                  <DoodleBlockOutline color={`color-mix(in srgb, ${borderColor} 38%, hsl(var(--border)) 62%)`} radius={10} />
                  {(
                    <div className="flex h-full min-w-0 items-center gap-2">
                        <input
                          ref={slotInputRef}
                          value={slotAddTitle}
                          onChange={e => setSlotAddTitle(e.target.value)}
                          onPointerDown={e => e.stopPropagation()}
                          onKeyDown={e => {
                            if (isEnterSubmit(e)) {
                              e.preventDefault();
                              e.stopPropagation();
                              confirmSlotCreate();
                              return;
                            }
                            if (e.key === 'Escape') {
                              e.preventDefault();
                              dismiss();
                            }
                          }}
                          placeholder={
                            calendarMode
                              ? (lang === 'zh' ? '输入日程标题…' : 'Event title…')
                              : isPastRange
                              ? (lang === 'zh' ? '那时做了什么？' : 'What happened then?')
                              : (lang === 'zh' ? '任务名称…' : 'Task name…')
                          }
                          className="min-w-[96px] flex-1 bg-transparent text-subhead font-medium leading-none focus:outline-none placeholder:text-muted-foreground/45 text-foreground"
                          style={{ color: creationTagColor || undefined }}
                          autoFocus
                          enterKeyHint="done"
                        />
                      <div className="flex flex-shrink-0 items-center gap-1 tabular-nums text-muted-foreground/68" style={{ fontSize: '13px' }}>
                        <div className="hidden items-center gap-0.5 rounded-full bg-background/48 px-1.5 py-1 shadow-[inset_0_0_0_1px_hsl(var(--border)/0.24)] xl:inline-flex">
                          <input
                            className="w-[36px] bg-transparent text-center focus:outline-none"
                            defaultValue={`${String(startH).padStart(2, '0')}:${String(startM).padStart(2, '0')}`}
                            key={`start-${selectedRange.startMin}`}
                            onBlur={e => applyTimeEdit('start', e.target.value)}
                            onKeyDown={e => { if ((e.key === 'Enter' && !isImeEnter(e.nativeEvent))) (e.target as HTMLInputElement).blur(); }}
                            onPointerDown={e => e.stopPropagation()}
                          />
                          <span className="text-muted-foreground/40">→</span>
                          <input
                            className="w-[36px] bg-transparent text-center focus:outline-none"
                            defaultValue={`${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`}
                            key={`end-${selectedRange.endMin}`}
                            onBlur={e => applyTimeEdit('end', e.target.value)}
                            onKeyDown={e => { if ((e.key === 'Enter' && !isImeEnter(e.nativeEvent))) (e.target as HTMLInputElement).blur(); }}
                            onPointerDown={e => e.stopPropagation()}
                          />
                        </div>
                        <span className="inline-flex items-center rounded-full bg-background/38 px-1.5 py-1 text-caption2 font-semibold tracking-[0.02em] text-muted-foreground/72">
                          {durStr}
                        </span>
                      </div>
                      <button
                        type="submit"
                        disabled={!slotAddTitle.trim()}
                        className="inline-flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-30"
                        style={{
                          background: slotAddTitle.trim()
                            ? `color-mix(in srgb, ${borderColor} 20%, hsl(var(--surface-soft)))`
                            : 'transparent',
                          color: creationTagColor || 'hsl(var(--foreground))',
                        }}
                        aria-label={lang === 'zh' ? '添加' : 'Add'}
                        title={lang === 'zh' ? '回车添加' : 'Press Enter to add'}
                      >
                        <Check size={15} strokeWidth={2} />
                      </button>
                    </div>
                  )}
                </form>
                </div>
              </div>
            );
          })()}

          {/* Drag handles for selected range */}
          {selectedRange && (() => {
            const topPx = minToY(selectedRange.startMin);
            const bottomPx = minToY(selectedRange.endMin);
            return (
              <>
                <div
                  data-range-handle="true"
                  className="absolute left-0 right-0 z-[25] h-4 touch-none cursor-n-resize flex items-center justify-center"
                  style={{ top: topPx - 8 }}
                  onPointerDown={e => handleEdgeDragStart('top', e)}
                >
                  <div className="h-[3px] w-8 rounded-full bg-primary/30" />
                </div>
                <div
                  data-range-handle="true"
                  className="absolute left-0 right-0 z-[25] h-4 touch-none cursor-s-resize flex items-center justify-center"
                  style={{ top: bottomPx - 8 }}
                  onPointerDown={e => handleEdgeDragStart('bottom', e)}
                >
                  <div className="h-[3px] w-8 rounded-full bg-primary/30" />
                </div>
              </>
            );
          })()}

          {/* Lane highlights removed — blocks render their own backgrounds */}

          {/* Rest blocks — background layer, always beneath task blocks */}
          {[...restBlocks, ...(restStartMin !== null ? [{ id: 'rest-active', startMin: restStartMin, endMin: Math.max(restStartMin + 5, nowMin) }] : [])].map(rb => {
            const rbTop = minToY(rb.startMin);
            const rbHeight = Math.max(minToY(rb.endMin) - rbTop, 12);
            const isActive = rb.id === 'rest-active';
            const durationMin = rb.endMin - rb.startMin;
            const durStr = durationMin >= 60 ? `${Math.floor(durationMin / 60)}h ${durationMin % 60}m` : `${durationMin}m`;
            return (
              <div
                key={rb.id}
                className="absolute z-[2] group/rest"
                style={{ top: rbTop, height: rbHeight, left: 0, right: 0 }}
              >
                {/* Subtle tinted fill */}
                <div
                  className="absolute inset-0"
                  style={{
                    backgroundColor: REST_COLOR,
                    opacity: isActive ? 0.1 : 0.07,
                    borderRadius: '6px',
                  }}
                />
                {/* Left accent bar */}
                <div
                  className="absolute top-0 bottom-0 left-0"
                  style={{
                    width: '3px',
                    backgroundColor: REST_COLOR,
                    opacity: isActive ? 0.65 : 0.45,
                    borderRadius: '3px 0 0 3px',
                  }}
                />
                {/* Label — always shown, duration text only when tall enough */}
                <div className="absolute left-3 top-0 bottom-0 flex items-center gap-1 pointer-events-none select-none overflow-hidden">
                  <span style={{ fontSize: '13px', color: REST_COLOR, opacity: 0.75, lineHeight: 1 }}>
                    😴{!isActive && rbHeight >= 20 ? ` ${durStr}` : ''}
                  </span>
                </div>
                {/* Delete on hover — only for completed rest blocks */}
                {!isActive && (
                  <button
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 opacity-0 group-hover/rest:opacity-60 hover:!opacity-100 transition-opacity pointer-events-auto"
                    onClick={() => setRestBlocks(prev => prev.filter(b => b.id !== rb.id))}
                    style={{ color: REST_COLOR }}
                  >
                    <X size={9} />
                  </button>
                )}
              </div>
            );
          })}

          {/* (Free-time bands removed — a dashed bordered rectangle read as an
              empty "event card", not as breathing room. The gap-duration pill
              below already labels open stretches, which is the legible signal
              without boxing the emptiness.) */}

          {/* Plan blocks */}
          {positioned.map(({ block, col, totalCols, visibleCols, hiddenSiblingIds, tailRowIndex }) => renderBlock(block, col, totalCols, visibleCols, hiddenSiblingIds, tailRowIndex ?? 0))}

          {/* Auto-plan ghost preview — proposed placements. Focus blocks keep the main
              lane; background (parallel) blocks stay full-width but sit deeper in the
              canvas so they read as "alongside", not "broken in half". */}
          {suggestions?.map(s => {
            const top = minToY(s.startMin);
            const height = Math.max(20, minToY(s.endMin) - top);
            const isBg = s.lane === 'background';
            const title = todos.find(t => t.id === s.todoId)?.title ?? '';
            const durLabel = `${s.endMin - s.startMin}m`;
            const showMeta = height >= 42;
            const leftInset = railWidthPx + (isBg ? 22 : 4);
            const laneLabel = isBg
              ? (lang === 'zh' ? '并行' : 'Parallel')
              : (lang === 'zh' ? '专注' : 'Focus');
            const laneChipBg = isBg
              ? 'hsl(var(--foreground) / 0.08)'
              : 'hsl(var(--primary) / 0.16)';
            const laneChipFg = isBg
              ? 'hsl(var(--foreground) / 0.72)'
              : 'hsl(var(--primary))';
            const actionShellBg = isDarkMode ? 'hsl(0 0% 0% / 0.18)' : 'hsl(0 0% 100% / 0.58)';
            const actionShellBorder = 'hsl(var(--border) / 0.7)';
            return (
              <div
                key={`ghost-${s.todoId}`}
                data-testid="auto-plan-ghost"
                className="absolute z-[9] overflow-hidden rounded-[12px] px-2.5 py-1.5 transition-shadow pointer-events-auto group/ghost"
                style={{
                  top: top + 1,
                  height: height - 2,
                  left: leftInset,
                  right: 6,
                  background: isBg ? ghostBgBg : ghostFocusBg,
                  border: '1.5px solid transparent',
                  boxShadow: isBg
                    ? '0 8px 18px hsl(var(--foreground) / 0.06)'
                    : '0 10px 22px hsl(var(--foreground) / 0.08)',
                }}
                onPointerDown={e => e.stopPropagation()}
                onMouseDown={e => e.stopPropagation()}
                onClick={e => e.stopPropagation()}
              >
                <DoodleBlockOutline
                  color={isBg ? ghostBgEdge : ghostFocusEdge}
                  radius={12}
                  dash={isBg ? '1.5 4' : '6 4'}
                />
                <div className="flex h-full items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-start gap-1.5">
                      <span
                        className="mt-[4px] shrink-0 rounded-full"
                        style={{
                          width: 6,
                          height: 6,
                          background: isBg ? 'transparent' : ghostFocusEdge,
                          border: isBg ? `1.5px solid ${ghostBgEdge}` : undefined,
                        }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <div
                          className="truncate text-footnote font-medium leading-tight"
                          style={{ color: 'hsl(var(--foreground) / 0.88)' }}
                        >
                          {title}
                        </div>
                        {showMeta ? (
                          <div
                            className="mt-1 flex items-center gap-1.5 text-caption2 leading-tight tabular-nums"
                            style={{ color: 'hsl(var(--foreground) / 0.56)' }}
                          >
                            <span
                              className="inline-flex items-center rounded-full px-1.5 py-[2px] font-medium"
                              style={{ background: laneChipBg, color: laneChipFg }}
                            >
                              {laneLabel}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Clock size={9} />
                              {durLabel}
                            </span>
                          </div>
                        ) : (
                          <div
                            className="mt-0.5 text-caption2 leading-tight tabular-nums"
                            style={{ color: 'hsl(var(--foreground) / 0.54)' }}
                          >
                            {durLabel}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                  <div
                    className="shrink-0 rounded-full border p-[2px] opacity-78 transition-opacity group-hover/ghost:opacity-100"
                    style={{ background: actionShellBg, borderColor: actionShellBorder }}
                  >
                    <div className="flex items-center gap-0.5">
                    <button
                      onPointerDown={e => e.stopPropagation()}
                      onMouseDown={e => e.stopPropagation()}
                      onClick={() => toggleSuggestionLane(s.todoId)}
                      title={isBg ? (lang === 'zh' ? '改为专注（独占）' : 'Make focus') : (lang === 'zh' ? '改为后台（可并行）' : 'Make background')}
                      className="rounded-full p-[3px] hover:bg-[hsl(var(--foreground)/0.08)] transition-colors"
                      style={{ color: 'hsl(var(--foreground) / 0.55)' }}
                    >
                      <Timer size={12} />
                    </button>
                    <button
                      onPointerDown={e => e.stopPropagation()}
                      onMouseDown={e => e.stopPropagation()}
                      onClick={() => acceptSuggestion(s)}
                      title={lang === 'zh' ? '接受' : 'Accept'}
                      className="rounded-full p-[3px] hover:bg-primary/15 transition-colors"
                      style={{ color: 'hsl(var(--primary))' }}
                    >
                      <Check size={13} />
                    </button>
                    <button
                      onPointerDown={e => e.stopPropagation()}
                      onMouseDown={e => e.stopPropagation()}
                      onClick={() => removeSuggestion(s.todoId)}
                      title={lang === 'zh' ? '忽略' : 'Dismiss'}
                      className="rounded-full p-[3px] hover:bg-[hsl(var(--foreground)/0.08)] transition-colors"
                      style={{ color: 'hsl(var(--foreground) / 0.45)' }}
                    >
                      <X size={13} />
                    </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          {/* Empty state */}
          {planBlocks.length === 0 && !selectedRange && !calendarMode && (
            <div
              className="absolute left-0 right-0 z-[3] pointer-events-none flex items-center justify-center"
              style={{ top: minToY(Math.max(WAKE_TOTAL_MIN + 90, Math.min(nowMin, END_TOTAL_MIN - 120))) }}
            >
              <div className="relative w-[min(360px,calc(100%-32px))] rounded-2xl border border-transparent bg-[hsl(var(--surface-contrast)/0.8)] px-4 py-4 text-center shadow-[0_12px_30px_hsl(var(--foreground)/0.04)] backdrop-blur-sm">
                <DoodleBlockOutline color="hsl(var(--border) / 0.45)" radius={16} width={1} dash="6 4" />
                <p className="text-subhead font-semibold text-foreground/90">
                  {tOr('plan.dragHere', 'Drag a task here to schedule it')}
                </p>
                <p className="mt-1.5 text-footnote leading-snug text-muted-foreground/75">
                  {tOr('plan.dragHereHint', 'Left side is your task list. This side becomes today’s plan.')}
                </p>
                <div className="relative mt-3 rounded-[16px] border-2 border-transparent bg-[hsl(var(--primary)/0.05)] px-3 py-2.5 text-left">
                  <DoodleBlockOutline color="hsl(var(--primary) / 0.24)" radius={16} width={2} dash="6 4" />
                  <div className="flex items-center gap-2">
                    <span className="rounded-[7px] bg-background/80 px-1.5 py-0.5 text-caption font-semibold text-muted-foreground/80">
                      {t('plan.block.plan')}
                    </span>
                    <span className="truncate text-subhead font-medium text-foreground/85">
                      {tOr('plan.sampleBlock', 'Example task')}
                    </span>
                  </div>
                  <div className="mt-1 tabular-nums text-footnote text-muted-foreground/75">
                    {tOr('plan.sampleTimeRange', '09:00 → 10:00')} <span className="text-muted-foreground/50">• {lang === 'zh' ? '1小时' : '1h'}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Gap labels: full pill only when gap is roomy; short gaps stay quiet (subtle) */}
          {(() => {
            if (!SHOW_FREE_TIME_LABELS || calendarMode) return [];
            const MIN_PX = 22;
            /** Minutes between tasks — primary cue for readable “hero” pill vs quiet chip */
            const FULL_PILL_MIN_MINUTES = 28;
            const gaps: { startMin: number; endMin: number }[] = [];
            // Track the latest end seen so far: with overlapping columns the
            // previous block by start time can end before an earlier, longer one,
            // which produced "free" pills drawn on top of occupied time.
            let coveredUntil = -Infinity;
            for (let i = 0; i < sortedPlanBlocks.length - 1; i++) {
              coveredUntil = Math.max(coveredUntil, sortedPlanBlocks[i].endMin);
              const gapStart = coveredUntil;
              const gapEnd = sortedPlanBlocks[i + 1].startMin;
              if (gapEnd - gapStart < 5) continue;
              // Note: we intentionally still show the gap pill even when the NEXT
              // block is an actively-timed task. The floating pomodoro shows the
              // live *elapsed* working time — a different number from the free
              // *gap* before it — so hiding the gap here dropped genuine info
              // (the "中间时间差" the user expects between two blocks).
              gaps.push({ startMin: gapStart, endMin: gapEnd });
            }
            if (sortedPlanBlocks.length > 0) {
              const lastEnd = sortedPlanBlocks[sortedPlanBlocks.length - 1].endMin;
              if (END_TOTAL_MIN - lastEnd >= 30) gaps.push({ startMin: lastEnd, endMin: END_TOTAL_MIN });
            }
            const elems: React.ReactNode[] = [];
            gaps.forEach((gap, i) => {
              const isTrailingGap = gap.endMin === END_TOTAL_MIN;
              const gapPx = minToY(gap.endMin) - minToY(gap.startMin);
              if (gapPx < MIN_PX) return;
              if (isTrailingGap) return;
              // On today, the "· left today" pill already labels the free stretch the
              // now-line sits in — skip this gap's pill so the same duration isn't
              // shown twice (avoids the duplicated remaining/gap time).
              if (isViewingToday && nowMin >= gap.startMin && nowMin < gap.endMin) return;
              // Same-session continue chrome already shows "Nh · gap ↓" on this
              // stretch — drop the plain free-time pill so the two don't stack.
              const coveredBySessionGap = sessionGapRanges.some(s => {
                const overlap = Math.min(s.endMin, gap.endMin) - Math.max(s.startMin, gap.startMin);
                return overlap >= 5;
              });
              if (coveredBySessionGap) return;
              const centerY = (minToY(gap.startMin) + minToY(gap.endMin)) / 2;
              // The "left today" pill sits in the free stretch below now; a gap pill
              // whose box would touch it is dropped instead of peeking out underneath.
              if (remainingPillLayout) {
                const GAP_PILL_HALF_PX = 18;
                if (
                  centerY + GAP_PILL_HALF_PX > remainingPillLayout.topPx
                  && centerY - GAP_PILL_HALF_PX < remainingPillLayout.topPx + remainingPillLayout.heightPx
                ) return;
              }
              const diffMin = gap.endMin - gap.startMin;
              const useFullPill = diffMin >= FULL_PILL_MIN_MINUTES;
              const labelOffset = useFullPill ? 11 : 7;
              elems.push(
                <div
                  key={`gap-${gap.startMin}-${gap.endMin}-${i}`}
                  className="absolute left-0 right-0 z-[3] pointer-events-none flex items-center justify-center"
                  style={{ top: centerY - labelOffset }}
                >
                  <TimelineGapLabel variant={useFullPill ? 'default' : 'subtle'}>
                    {formatGapMinutesLabel(diffMin)}
                  </TimelineGapLabel>
                </div>,
              );
            });
            return elems;
          })()}

          {/* Current time indicator — NOW (only show on today) */}
          {isViewingToday && nowMin >= WAKE_TOTAL_MIN && nowMin <= END_TOTAL_MIN && (
            <>
              {/* Past wash — a soft neutral tint over time that has already
                  elapsed. The future canvas stays clean white so it reads as
                  "still open". Sits at z-[1] so it only colors the empty
                  canvas; task blocks render above it untouched.
                  The gradient fades just before "now" so the transition into
                  the white future feels seamless rather than abrupt. */}
              {nowPreciseMin > WAKE_TOTAL_MIN + 2 && (
                <div
                  className="absolute left-0 right-0 pointer-events-none z-[1]"
                  style={{
                    top: 0,
                    height: minToY(nowPreciseMin),
                    background: isDarkMode
                      ? 'linear-gradient(to bottom, hsl(var(--foreground) / 0.032) 0%, hsl(var(--foreground) / 0.028) 80%, hsl(var(--foreground) / 0.012) 100%)'
                      : 'linear-gradient(to bottom, rgba(15,23,42,0.022) 0%, rgba(15,23,42,0.014) 82%, rgba(15,23,42,0.004) 100%)',
                  }}
                />
              )}
              {/* Now line — a wobbly marker stroke, fading to the right, with a hand-inked dot */}
              <TimelineNowLine color={rhythmNowMarkers.dot} top={minToY(nowPreciseMin)} />
              {/* "Now" pointer — an inked arrowhead in the left margin, where the line is strongest. */}
              <div
                className="absolute left-0 z-[53] -translate-y-1/2 pointer-events-none"
                style={{ top: minToY(nowPreciseMin) }}
              >
                <DoodleNowPointer size={18} style={{ color: rhythmNowMarkers.dot }} />
              </div>

              {/* Timestamp — right edge, away from the hour-label spine on the left.
                  Lightly backdropped so it stays readable when a task block
                  happens to extend across the now-line. */}
              <div
                className="absolute right-1 z-[53] -translate-y-1/2 pointer-events-none"
                style={{ top: minToY(nowPreciseMin) }}
              >
                <span className="inline-flex items-center rounded-full bg-background/72 px-1.5 py-[2px] tabular-nums text-caption2 tracking-[0.02em] text-foreground/55 backdrop-blur-[3px]">
                  {nowTimeLabel}
                </span>
              </div>
            </>
          )}

          {/* Today remaining — always tuck *below* the precise now line (not last block end alone, which can land on the line).
              Suppressed when the timeline is empty: the empty-state card already labels an unstarted day, and stacking a "13h left" pill on top of it just doubles the same signal in overlapping copy. */}
          {remainingPillLayout && (
              <div
                className="absolute left-0 right-0 z-[48] pointer-events-none flex justify-center px-3"
                style={{ top: remainingPillLayout.topPx }}
              >
                <TimelineTodayRemainingPill
                  isDarkMode={isDarkMode}
                  time={remainingTimeStr}
                  label={lang === 'zh' ? '今日剩余' : 'left today'}
                  variant={remainingPillLayout.remainingFullPill ? 'default' : 'subtle'}
                />
              </div>
          )}

        </div>
      </div>

      {/* Timeline chrome: phone uses a full-width bar so Rest stays on-screen
          (left) and Plan/Doing/Both stay right — never one overflowing row.
          Desktop keeps a single right cluster. */}
      {!calendarMode && (
      <div className="pointer-events-none absolute inset-x-1.5 top-1.5 z-30 flex w-[calc(100%-0.75rem)] max-w-full items-start justify-end gap-1 sm:inset-x-auto sm:right-12 sm:top-3 sm:w-auto sm:justify-end sm:gap-1">
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-1">
          <button
            type="button"
            onClick={handleRestToggle}
            className="pointer-events-auto relative flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-[5px] text-caption font-medium transition-all backdrop-blur-md shadow-[0_4px_12px_hsl(var(--foreground)/0.05)] sm:px-2.5 sm:py-[3px] sm:text-footnote"
            style={{
              background: restStartMin !== null
                ? `color-mix(in srgb, hsl(var(--surface-contrast)) 80%, ${REST_COLOR} 20%)`
                : 'hsl(var(--surface-contrast) / 0.9)',
              border: '1px solid transparent',
              color: restStartMin !== null ? REST_COLOR : 'hsl(var(--muted-foreground))',
            }}
          >
            <DoodleBlockOutline color={restStartMin !== null ? REST_COLOR : 'hsl(var(--border) / 0.5)'} radius={999} width={1} />
            {restStartMin !== null ? (
              <>
                <span className="animate-pulse">●</span>
                <span>{lang === 'zh' ? '结束' : 'Stop'}</span>
              </>
            ) : (
              <>
                <span aria-hidden>😴</span>
                <span>{lang === 'zh' ? '休息' : 'Rest'}</span>
              </>
            )}
          </button>
          {isViewingToday && (unscheduledTodos.length > 0 || suggestions) && (
            <div className="pointer-events-auto flex min-w-0 items-center gap-1">
              {suggestions && !autoInSlot ? (
                <div
                  className="flex max-w-[min(100%,280px)] flex-wrap items-center justify-start gap-1 rounded-full border p-[3px] backdrop-blur-md shadow-[0_8px_20px_hsl(var(--foreground)/0.08)] sm:justify-end"
                  style={{ background: suggestionToolbarBg, borderColor: suggestionToolbarBorder }}
                  onPointerDown={e => e.stopPropagation()}
                  onMouseDown={e => e.stopPropagation()}
                  onClick={e => e.stopPropagation()}
                >
                  {suggestions.length > 0 && (
                  <span
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-[5px] text-caption font-medium leading-none"
                    style={{ background: suggestionToolbarLabelBg, color: suggestionToolbarLabelFg }}
                  >
                    <CalendarDays size={11} />
                    <span data-testid="auto-plan-count">{lang === 'zh' ? `${suggestions.length} 条` : `${suggestions.length}`}</span>
                  </span>
                  )}
                  <div
                    className="flex items-center gap-0.5 rounded-full border p-[2px]"
                    style={{ background: suggestionToolbarActionBg, borderColor: suggestionToolbarActionBorder }}
                  >
                    {suggestions.length > 0 && (
                    <button
                      type="button"
                      onPointerDown={e => e.stopPropagation()}
                      onMouseDown={e => e.stopPropagation()}
                      onClick={acceptAllSuggestions}
                      className="flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-[4px] text-caption font-medium transition-colors"
                      style={{
                        background: 'hsl(var(--primary) / 0.16)',
                        border: '1px solid hsl(var(--primary) / 0.40)',
                        color: 'hsl(var(--primary))',
                      }}
                      data-testid="auto-plan-accept-all"
                    >
                      <Check size={12} />
                      <span>{lang === 'zh' ? '全部接受' : 'Accept all'}</span>
                    </button>
                    )}
                    <button
                      type="button"
                      onPointerDown={e => e.stopPropagation()}
                      onMouseDown={e => e.stopPropagation()}
                      onClick={dismissSuggestions}
                      className="flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-[4px] text-caption font-medium text-muted-foreground/85 transition-colors hover:text-foreground"
                      style={{
                        background: isDarkMode ? 'hsl(0 0% 100% / 0.04)' : 'hsl(0 0% 100% / 0.46)',
                        border: '1px solid hsl(var(--border) / 0.7)',
                      }}
                      title={lang === 'zh' ? '关闭' : 'Close'}
                      aria-label={lang === 'zh' ? '关闭' : 'Close'}
                      data-testid="auto-plan-dismiss"
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleAutoPlan}
                  title={lang === 'zh' ? '按截止日期和习惯，把未排任务排进空档' : 'Fit unscheduled tasks into free time by deadline and habit'}
                  className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-[5px] text-caption font-medium transition-colors backdrop-blur-md shadow-[0_4px_12px_hsl(var(--foreground)/0.05)] sm:px-2.5 sm:py-[3px] sm:text-footnote"
                  data-testid="auto-plan-button"
                  aria-pressed={!!suggestions}
                  style={{
                    background: suggestions ? 'hsl(var(--primary) / 0.22)' : 'hsl(var(--primary) / 0.12)',
                    border: '1px solid hsl(var(--primary) / 0.38)',
                    color: 'hsl(var(--primary))',
                  }}
                >
                  <CalendarDays size={12} />
                  <span>{lang === 'zh' ? '自动排程' : 'Auto plan'}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      )}

      {isViewingToday && suggestions && !autoInSlot && (
        <div
          className="pointer-events-auto absolute left-1.5 top-[46px] z-30 w-[min(calc(100%-0.75rem),22rem)] rounded-2xl border p-2 backdrop-blur-md shadow-[0_8px_20px_hsl(var(--foreground)/0.08)] sm:left-auto sm:right-12 sm:top-12 md:w-80"
          style={{ background: suggestionToolbarBg, borderColor: suggestionToolbarBorder }}
          data-testid="auto-plan-panel"
          onPointerDown={e => e.stopPropagation()}
          onMouseDown={e => e.stopPropagation()}
          onClick={e => e.stopPropagation()}
        >
          {suggestions.length === 0 ? (
            <p className="px-1 py-0.5 text-caption text-muted-foreground">
              {lang === 'zh' ? '今天没有合适的空档' : 'No free slot fits today'}
            </p>
          ) : autoInSlot ? null : (
            <button
              type="button"
              onClick={() => setAutoPanelOpen(o => !o)}
              aria-expanded={autoPanelOpen}
              data-testid="auto-plan-toggle"
              className="flex w-full items-center justify-between gap-2 px-1 py-0.5 text-caption text-muted-foreground"
            >
              <span>
                {lang === 'zh' ? `${suggestions.length} 条建议` : `${suggestions.length} proposed`}
                {unfitTasks.length > 0 ? (lang === 'zh' ? ` · ${unfitTasks.length} 条排不下` : ` · ${unfitTasks.length} didn't fit`) : ''}
              </span>
              <span>{autoPanelOpen ? (lang === 'zh' ? '收起' : 'Hide') : (lang === 'zh' ? '展开' : 'Show')}</span>
            </button>
          )}
          {suggestions.length > 0 && (
            <ul className={cn('max-h-[30vh] space-y-0.5 overflow-y-auto md:max-h-[40vh]', autoInSlot && 'max-h-none md:max-h-none', !autoPanelOpen && !autoInSlot && 'hidden md:block')}>
              {suggestions.map(s => (
                <li key={s.todoId} className="flex items-center gap-1.5 rounded-lg px-1 py-1" data-testid="auto-plan-item">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-footnote font-medium text-foreground">
                      <span className="tabular-nums text-muted-foreground">{fmtTime(s.startMin)}</span>
                      {' '}
                      {todos.find(t => t.id === s.todoId)?.title ?? s.title}
                    </div>
                    <div className="truncate text-caption2 text-muted-foreground">{s.reason}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => acceptSuggestion(s)}
                    title={lang === 'zh' ? '接受' : 'Accept'}
                    aria-label={lang === 'zh' ? '接受' : 'Accept'}
                    className="shrink-0 rounded-full p-1 text-primary transition-colors hover:bg-primary/15"
                  >
                    <Check size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeSuggestion(s.todoId)}
                    title={lang === 'zh' ? '移除' : 'Remove'}
                    aria-label={lang === 'zh' ? '移除' : 'Remove'}
                    className="shrink-0 rounded-full p-1 text-muted-foreground transition-colors hover:bg-foreground/10"
                  >
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {unfitTasks.length > 0 && (
            <p
              className={cn('mt-1 border-t border-border/60 px-1 pt-1 text-caption2 text-muted-foreground', suggestions.length > 0 && !autoPanelOpen && !autoInSlot && 'hidden md:block')}
              data-testid="auto-plan-unfit"
              title={unfitTasks.map(u => u.title).join(', ')}
            >
              {lang === 'zh'
                ? `${unfitTasks.length} 个任务今天排不下`
                : `${unfitTasks.length} ${unfitTasks.length === 1 ? 'task' : 'tasks'} didn't fit today`}
            </p>
          )}
        </div>
      )}
      {isViewingToday && suggestions && autoInSlot && autoSlot && createPortal(
        <section
          className="rounded-2xl border border-border/60 p-2.5"
          data-testid="auto-plan-panel"
          aria-label={lang === 'zh' ? '自动排程' : 'Auto plan'}
        >
          <div className="mb-1 flex items-center justify-between gap-2 px-1">
            <h3 className="text-footnote font-semibold text-foreground">{lang === 'zh' ? '自动排程' : 'Auto plan'}</h3>
            <div className="flex items-center gap-1">
              {suggestions.length > 0 && (
                <button
                  type="button"
                  onClick={acceptAllSuggestions}
                  data-testid="auto-plan-accept-all"
                  className="flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-[3px] text-caption font-medium"
                  style={{ background: 'hsl(var(--primary) / 0.16)', border: '1px solid hsl(var(--primary) / 0.40)', color: 'hsl(var(--primary))' }}
                >
                  <Check size={12} />
                  <span>{lang === 'zh' ? '全部接受' : 'Accept all'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={dismissSuggestions}
                data-testid="auto-plan-dismiss"
                title={lang === 'zh' ? '关闭' : 'Close'}
                aria-label={lang === 'zh' ? '关闭' : 'Close'}
                className="rounded-full p-1 text-muted-foreground transition-colors hover:bg-foreground/10"
              >
                <X size={14} />
              </button>
            </div>
          </div>
          {suggestions.length === 0 ? (
            <p className="px-1 py-0.5 text-caption text-muted-foreground">
              {lang === 'zh' ? '今天没有合适的空档' : 'No free slot fits today'}
            </p>
          ) : autoInSlot ? null : (
            <button
              type="button"
              onClick={() => setAutoPanelOpen(o => !o)}
              aria-expanded={autoPanelOpen}
              data-testid="auto-plan-toggle"
              className="flex w-full items-center justify-between gap-2 px-1 py-0.5 text-caption text-muted-foreground"
            >
              <span>
                {lang === 'zh' ? `${suggestions.length} 条建议` : `${suggestions.length} proposed`}
                {unfitTasks.length > 0 ? (lang === 'zh' ? ` · ${unfitTasks.length} 条排不下` : ` · ${unfitTasks.length} didn't fit`) : ''}
              </span>
              <span>{autoPanelOpen ? (lang === 'zh' ? '收起' : 'Hide') : (lang === 'zh' ? '展开' : 'Show')}</span>
            </button>
          )}
          {suggestions.length > 0 && (
            <ul className={cn('max-h-[30vh] space-y-0.5 overflow-y-auto md:max-h-[40vh]', autoInSlot && 'max-h-none md:max-h-none', !autoPanelOpen && !autoInSlot && 'hidden md:block')}>
              {suggestions.map(s => (
                <li key={s.todoId} className="flex items-center gap-1.5 rounded-lg px-1 py-1" data-testid="auto-plan-item">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-footnote font-medium text-foreground">
                      <span className="tabular-nums text-muted-foreground">{fmtTime(s.startMin)}</span>
                      {' '}
                      {todos.find(t => t.id === s.todoId)?.title ?? s.title}
                    </div>
                    <div className="truncate text-caption2 text-muted-foreground">{s.reason}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => acceptSuggestion(s)}
                    title={lang === 'zh' ? '接受' : 'Accept'}
                    aria-label={lang === 'zh' ? '接受' : 'Accept'}
                    className="shrink-0 rounded-full p-1 text-primary transition-colors hover:bg-primary/15"
                  >
                    <Check size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeSuggestion(s.todoId)}
                    title={lang === 'zh' ? '移除' : 'Remove'}
                    aria-label={lang === 'zh' ? '移除' : 'Remove'}
                    className="shrink-0 rounded-full p-1 text-muted-foreground transition-colors hover:bg-foreground/10"
                  >
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {unfitTasks.length > 0 && (
            <p
              className={cn('mt-1 border-t border-border/60 px-1 pt-1 text-caption2 text-muted-foreground', suggestions.length > 0 && !autoPanelOpen && !autoInSlot && 'hidden md:block')}
              data-testid="auto-plan-unfit"
              title={unfitTasks.map(u => u.title).join(', ')}
            >
              {lang === 'zh'
                ? `${unfitTasks.length} 个任务今天排不下`
                : `${unfitTasks.length} ${unfitTasks.length === 1 ? 'task' : 'tasks'} didn't fit today`}
            </p>
          )}
        </section>,
        autoSlot,
      )}

      {editorBlock && (() => {
        const close = () => setEditorBlockId(null);
        const momentId = parseMomentBlockId(editorBlock.id);
        const moment = momentId ? moments.find(m => m.id === momentId) : undefined;
        const todoId = editorBlock.source === 'todo' ? todoIdFromBlockId(editorBlock.id) : null;
        const todo = todoId ? todos.find(td => td.id === todoId) : undefined;
        if (!moment && !todo) return null;
        const d = date || format(new Date(), 'yyyy-MM-dd');
        const shownAt = new Date(localMinuteToISOString(d, Math.max(0, editorBlock.startMin)));
        const shownEnd = new Date(localMinuteToISOString(d, Math.max(0, editorBlock.endMin)));
        const initial: EntryEditorValues = moment
          ? momentEditValues(moment)
          : (() => {
            const span = todoEditSpan(todo!, shownAt, shownEnd);
            return { title: todo!.title, note: todo!.note ?? '', location: null, photos: [], tags: todo!.tags || [], start: span.start, end: span.end };
          })();
        const save = (values: EntryEditorValues) => {
          close();
          if (moment) {
            onUpdateMoment?.(moment.id, {
              text: joinTitleNote(values.title, values.note) || undefined,
              location: values.location ?? null,
              photos: uniquePhotoList(values.photos),
              tags: values.tags,
              ...momentTimeUpdate(moment, values.start, values.end),
            } as unknown as Partial<Moment>);
            return;
          }
          const patch = buildTodoEditPatch(todo!, values, todoEditSpan(todo!, shownAt, shownEnd));
          if (patch) onUpdateTodo(todo!.id, patch);
        };
        const remove = moment
          ? (onDeleteMoment ? () => { close(); onDeleteMoment(moment.id); } : undefined)
          : (onDeleteTodo ? () => { close(); onDeleteTodo(todo!.id); } : undefined);
        return (
          <div
            data-testid="timeline-entry-editor"
            className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 px-4 backdrop-blur-sm animate-fade-in"
          >
            <div className="w-full max-w-[420px]">
              <EntryEditor
                key={editorBlock.id}
                kind={moment ? 'moment' : 'todo'}
                initial={initial}
                onSave={save}
                onCancel={close}
                onDelete={remove}
                placeholder={lang === 'zh' ? '标题' : 'Title'}
                placeOptions={moment ? placeOptions : undefined}
                workType={{ entity: moment ? 'moment' : 'todo', id: moment ? moment.id : todo!.id, title: initial.title, tags: initial.tags }}
              />
            </div>
          </div>
        );
      })()}

      {photoLightbox && (
        <PhotoLightbox
          photos={photoLightbox.photos}
          index={photoLightbox.index}
          onIndexChange={index => setPhotoLightbox({ ...photoLightbox, index })}
          onClose={() => setPhotoLightbox(null)}
          closeLabel="Close photo preview"
          className="z-[90]"
        />
      )}

      <AlertDialog open={confirmDeleteGcal !== null} onOpenChange={open => { if (!open) setConfirmDeleteGcal(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {lang === 'zh' ? '从 Google 日历删除?' : 'Delete from Google Calendar?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {lang === 'zh'
                ? `“${confirmDeleteGcal?.title ?? ''}”会从你的 Google 日历中删除。`
                : `"${confirmDeleteGcal?.title ?? ''}" will be removed from your Google Calendar.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{lang === 'zh' ? '取消' : 'Cancel'}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                const id = confirmDeleteGcal?.gcalEventId;
                setConfirmDeleteGcal(null);
                if (id) void onDeleteGoogleEvent?.(id);
              }}
            >
              {lang === 'zh' ? '删除' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </div>
  );
}
