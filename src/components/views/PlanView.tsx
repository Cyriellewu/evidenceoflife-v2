import { dockMeasureBlocked, subscribeDockMeasure } from '@/lib/dockMeasure';
import { Composer, ComposerIconButton } from '@/components/composer/Composer';
import { DoodleCheckbox, DoodleStrike, DoodleStrikeText, DOODLE_STRIKE_MS, DOODLE_TICK_MS } from '@/components/DoodleCircle';
import { DoodleChevron, DoodleHabit, DoodleTimer } from '@/components/DoodleIcons';
import { DoodleBar } from '@/components/DoodleProgress';
import { ComposerPlusMenu } from '@/components/composer/ComposerPlusMenu';
import { useTimerPillCovered } from '@/lib/timerPillCover';
import { ComposerOptionRow, ComposerPlusButton, type ComposerOption } from '@/components/composer/ComposerOptions';
import { isTouchComposer } from '@/components/composer/composerLayout';
import { useState, useEffect, useRef, useCallback, useMemo, useLayoutEffect, type ReactNode } from 'react';
import { useLanguage } from '@/hooks/useLanguage';
import { PlanStickyNote } from '@/components/views/PlanStickyNote';
import { PlanUpcomingGlance } from '@/components/views/PlanUpcomingGlance';
import { type GlanceDue } from '@/lib/upcomingGlance';
import { MAX_PHOTO_PICK_BYTES } from '@/lib/photoValidation';
import { Plus, Trash2, Timer, ChevronDown, ChevronRight, Square, Pause, Play, Check, X, Loader2, Mic, ArrowUp, Bell, Repeat, NotebookPen, Camera, MapPin, CornerDownLeft, Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn, isEnterSubmit, isImeComposing, isImeEnter } from '@/lib/utils';
import { hapticTap, playDoneTick } from '@/lib/feedback';
import { mergeCarriedTodos, presentCarryOnTimeline } from '@/lib/carryTodos';
import { buildTodoOrderUpdates, compareTodoImportance, compareTodoListOrder, manualOrderKey, markManualOrderSection, readManualOrderSections, todoImportance } from '@/lib/todoOrdering';
import { markDropZone, useMouseTaskDragAssist, useTouchTaskDrag } from '@/hooks/useTouchTaskDrag';
import { TOUCH_DRAG_HOLD_MS } from '@/lib/touchTaskDrag';
import { SwipeToDeleteRow } from '@/components/views/notes/SwipeToDeleteRow';
import { isElapsedSlot } from '@/lib/elapsedSlot';
import { isDailyRepeatTodo } from '@/lib/recurringTodos';
import { extractLeadingEmoji } from '@/lib/emoji';
import { computeStepSession } from '@/lib/stepSession';
import type { useTodos, Todo, TodoStep, AddTodoOptions } from '@/hooks/useTodos';

type TodosApi = ReturnType<typeof useTodos>;
import { useImportedEvents, type ImportedEvent } from '@/hooks/useImportedEvents';
import { Slider } from '@/components/ui/slider';
import { Textarea } from '@/components/ui/textarea';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuSub, ContextMenuSubContent, ContextMenuSubTrigger, ContextMenuTrigger } from '@/components/ui/context-menu';
import { showUndoToast } from '@/lib/undoToast';
import { parkThought, unparkThought } from '@/lib/parkThought';
import { toast } from 'sonner';
import { autoDoneTimerPatch, collectRunningSteps, collectRunningTodos, isTodoTimerRunning as isActivelyRunningTodo, timelineDropPatch, togglePause, workEndMs } from '@/lib/focusTimer';
import { TIMER_AUTO_STOPPED_EVENT } from '@/hooks/useTimerAutoStop';
import { getAutoStopNotice } from '@/lib/autoStopNotice';
import { onPauseChange, pauseStates as sharedPauseStates, savePauseStates } from '@/lib/pauseStore';
import { format } from 'date-fns';
import { parseQuickTask } from '@/lib/quickDue';
import { anchoredToday } from '@/lib/demoAnchor';
import { describeQuickTaskWhen, quickTaskPlan } from '@/lib/quickTaskWhen';
import { supabase } from '@/integrations/supabase/client';


import { useCustomOptions } from '@/hooks/useCustomOptions';
import { useTaskHistory, useTaskSuggestions } from '@/hooks/useTaskHistory';
import { useReminders } from '@/hooks/useReminders';
import { PlanTimelineView } from '@/components/views/PlanTimelineView';
import { autoClassifyTag, TAG_CATEGORY_COLORS } from '@/lib/autoTag';
import { PlanDrift } from '@/components/today/PlanDrift';
import { FocusTimerOverlay, FloatingTimer } from '@/components/FocusTimerOverlay';
import { Moment } from '@/types';
import type { MomentLinkPreview } from '@/types';
import { CategoryDoodle } from '@/components/doodles/CategoryDoodle';
import { DoodlePhaseIcon } from '@/components/DoodlePhaseIcon';
import { DoodleCoffee, DoodleFlame, DoodleSprout, DoodleTickLong } from '@/components/doodles';
import { AnytimeIcon, MorningIcon, AfternoonIcon, EveningIcon } from './segmentIcons';
import { useAuth } from '@/hooks/useAuth';
import { LocationPopover } from '@/components/LocationPopover';
import { displayPlaceName, isPlaceholderPlaceName } from '@/lib/geoPlaceName';
import { reversePlace } from '@/lib/geoClient';
import { detectedPlaceName } from '@/lib/capturePlace';
import { loadGazetteer } from '@/lib/placeGeo';
import { classifyGeoError, getGeoPosition } from '@/lib/geolocation';
import { writeCachedGeoCoords } from '@/lib/geoCoords';
import { LinkPreviewCard } from '@/components/LinkPreviewCard';
import { extractFirstUrl, normalizeUrl, isUrlLike, getDomain } from '@/lib/linkUtils';
import { resolveStepLink, type DueLink } from '@/lib/dueLinks';
import { getLinkDisplayName } from '@/components/views/dues/DueLinkItems';
import { isStandaloneUrl } from '@/components/views/today/todayHelpers';
import { useWorkTypes } from '@/hooks/useWorkTypes';
import { WorkType, WORK_TYPE_META, resolveWorkType, getWorkTypeKey, workTypeLabel } from '@/lib/workType';
import { tidyTaskTitle } from '@/lib/tidyTaskTitle';
import { useIsDarkMode } from '@/hooks/useIsDarkMode';
import { useIsMobile } from '@/hooks/use-mobile';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { getActivityAccentColor } from '@/lib/activityColors';
import { FirstRunChecklist } from '@/components/FirstRunChecklist';
import type { FirstRunSteps } from '@/lib/firstRun';
import { trackEvent } from '@/lib/analytics';
import { useFocusTimer } from '@/hooks/useFocusTimer';
import type { GuardedStopResult } from '@/lib/guardedTimerWrite';
import { buildTimerSpanISO } from '@/components/views/today/todayHelpers';
import { createTodoDoneUndoSnapshot, restoreTodoDoneFromUndo } from '@/lib/todoDoneUndo';
import {
  PLAN_MOBILE_PANE_EVENT,
  readPlanMobilePane,
  type PlanMobilePane,
  writePlanMobilePane,
} from '@/components/PlanPaneSwitcher';
import { PLAN_LIST_MODE_EVENT, PlanListModeToggle, readPlanListMode, writePlanListMode } from '@/components/PlanListModeToggle';
import {
  getPlanTimelineRhythmPreset,
  loadPlanTimelineRhythmPresetId,
  presetToRhythmPalette,
} from '@/lib/planTimelineRhythmPresets';
import { StorageImage } from '@/components/StorageImage';
import { formatElapsedShort, getTimerLayout, journalTimerRequested, timerOpensOnStart } from '@/lib/timerLayout';
import { focusSavedText, saveFocusNote } from '@/lib/focusNote';
import { useTimerPillReserve } from '@/lib/timerPillReserve';
import { scrollToTask } from '@/lib/scrollToTask';
import { pickOngoingTaskId } from '@/lib/ongoingTask';
import { autocorrectTitle } from '@/lib/titleAutocorrect';




/** Above this movement (px, L1) we treat as dock drag and call setPointerCapture — below, leave click to FloatingTimer */
const TIMER_DOCK_DRAG_COMMIT_PX = 10;

const TIME_SEGMENTS = [
  { id: 'anytime' as const, label: 'Anytime', emoji: '🗂️', Icon: AnytimeIcon },
  { id: 'morning' as const, label: 'Morning', emoji: '☀', Icon: MorningIcon },
  { id: 'afternoon' as const, label: 'Afternoon', emoji: '🌤', Icon: AfternoonIcon },
  { id: 'evening' as const, label: 'Evening', emoji: '🌙', Icon: EveningIcon },
];

/** Drop-zone highlight; `data-drop-over` is set by markDropZone while a dragged task is over the zone. */
const DROP_OVER_CLS = 'transition-colors data-[drop-over]:bg-primary/5 data-[drop-over]:outline-dashed data-[drop-over]:outline-2 data-[drop-over]:outline-primary/40';

const TASK_EMOJIS = ['📚', '💻', '🏋️', '✍️', '🎯', '📝', '🔬', '🎨', '🏃', '🧹', '📞', '🛒'];
const CAPTURE_NOTE_TAG = 'capture-note';
const CAPTURE_TYPES = ['win', 'blocker', 'thought', 'gratitude', 'idea', 'progress'] as const;
const CAPTURE_MOODS = ['good', 'neutral', 'tired', 'stressed', 'excited'] as const;
const CAPTURE_MOOD_EMOJIS: Record<(typeof CAPTURE_MOODS)[number], string> = {
  good: '🙂',
  neutral: '😌',
  tired: '😮‍💨',
  stressed: '😵‍💫',
  excited: '🤩',
};

const WORK_TYPE_ORDER: WorkType[] = ['deep', 'shallow', 'admin', 'errand', 'recovery'];
function autoDetectCaptureType(text: string): (typeof CAPTURE_TYPES)[number] | null {
  const lower = text.toLowerCase();
  if (/\b(win|won|finished|completed|accomplished|nailed|shipped)\b/.test(lower)) return 'win';
  if (/\b(block|blocked|stuck|issue|problem|can't|cannot|error|fail)\b/.test(lower)) return 'blocker';
  if (/\b(grateful|thankful|appreciate|blessed)\b/.test(lower)) return 'gratitude';
  if (/\b(idea|what if|how about)\b/.test(lower)) return 'idea';
  if (/\b(progress|worked|built|implemented|fixed|pushed)\b/.test(lower)) return 'progress';
  return 'thought';
}

function getTimeSegmentForHour(hour: number): Todo['time_segment'] {
  if (hour < 12) return 'morning';
  if (hour < 18) return 'afternoon';
  return 'evening';
}

function getAutoDoneDurationMinutes(todo: Todo): number {
  const normalizedTags = (todo.tags || []).map(tag => tag.toLowerCase());
  const inferredTag = autoClassifyTag(todo.title);
  const workType = resolveWorkType({
    entity: 'todo',
    id: todo.id,
    title: todo.title,
    tags: todo.tags,
  });
  const title = todo.title.toLowerCase();
  const isTinyTask =
    normalizedTags.some(tag => ['tiny', 'quick', 'small'].includes(tag)) ||
    /\b(quick|small|tiny|minor|reply|email|message|text|call|check|submit|upload|print|scan)\b/.test(title) ||
    /小任务|快速|回复|邮件|消息|检查|提交|上传|打印|电话/.test(title);

  if (isTinyTask) return 5;
  if (normalizedTags.some(tag => ['admin', 'shallow'].includes(tag))) return 10;
  if (normalizedTags.some(tag => ['errand', 'shopping', 'travel'].includes(tag))) return 15;
  if (normalizedTags.some(tag => ['health', 'recovery'].includes(tag))) return 20;
  if (normalizedTags.some(tag => ['deep', 'study'].includes(tag))) return 60;
  if (inferredTag === 'shopping' || inferredTag === 'travel') return 15;
  if (inferredTag === 'health') return 20;
  if (inferredTag === 'study') return workType === 'deep' ? 60 : 30;
  if (inferredTag === 'work') return workType === 'deep' ? 60 : 20;

  switch (workType) {
    case 'deep':
      return 60;
    case 'errand':
      return 15;
    case 'recovery':
      return 20;
    case 'shallow':
    case 'admin':
    default:
      return 10;
  }
}

function getAutoDoneTimerUpdates(todo: Todo): Partial<Todo> {
  return autoDoneTimerPatch(todo, getAutoDoneDurationMinutes(todo), Date.now()) as Partial<Todo>;
}

/* ── Rotating second tick SVG ── */
function SecondTick({ elapsed, size = 56 }: { elapsed: number; size?: number }) {
  const secs = elapsed % 60;
  const angle = (secs / 60) * 360 - 90;
  const r = size / 2 - 4;
  const cx = size / 2;
  const cy = size / 2;
  const tickLen = 6;
  const rad = (angle * Math.PI) / 180;
  const x1 = cx + (r - tickLen) * Math.cos(rad);
  const y1 = cy + (r - tickLen) * Math.sin(rad);
  const x2 = cx + r * Math.cos(rad);
  const y2 = cy + r * Math.sin(rad);

  return (
    <svg width={size} height={size} className="absolute inset-0">
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="currentColor" strokeWidth={1} className="text-border/30" />
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="text-primary" />
    </svg>
  );
}

/* ── Immersive Focusing Overlay ── */
function FocusingOverlay({ taskTitle, elapsed, isPaused, onTogglePause, onStop, onCancel, onMinimize }: {
  taskTitle: string; elapsed: number; isPaused: boolean;
  onTogglePause: () => void; onStop: () => void; onCancel: () => void; onMinimize: () => void;
}) {
  const hrs = Math.floor(elapsed / 3600);
  const mins = Math.floor((elapsed % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, '0');

  return (
    <div className="fixed inset-0 z-50 bg-background/92 backdrop-blur-md flex flex-col items-center justify-center gap-10 animate-fade-in cursor-pointer" onClick={onMinimize}>
      <p className="text-xs text-muted-foreground/60">{isPaused ? 'Paused' : 'Focusing'}</p>
      <p className="text-base font-medium text-foreground/80">{taskTitle}</p>
      <div className="relative w-56 h-56 flex items-center justify-center">
        <SecondTick elapsed={isPaused ? 0 : elapsed} size={224} />
        <span className="text-4xl font-extralight text-foreground/35 tabular-nums">{pad(hrs)}:{pad(mins)}</span>
      </div>
      <div className="flex items-center gap-8" onClick={e => e.stopPropagation()}>
        <button onClick={onTogglePause} aria-label={isPaused ? 'Resume timer' : 'Pause timer'} className="w-12 h-12 rounded-full border border-border/50 flex items-center justify-center text-foreground/60 hover:text-foreground transition-colors">
          {isPaused ? <Play size={20} /> : <Pause size={20} />}
        </button>
        <button onClick={onStop} aria-label="Finish timer" className="w-10 h-10 rounded-full border border-border/30 flex items-center justify-center text-primary/60 hover:text-primary transition-colors" title="Finish"><Square size={14} /></button>
        <button onClick={onCancel} aria-label="Cancel timer" className="w-10 h-10 rounded-full border border-border/30 flex items-center justify-center text-destructive/50 hover:text-destructive transition-colors" title="Cancel"><X size={14} /></button>
      </div>
      <p className="text-xs text-muted-foreground/30 mt-4">tap anywhere to minimize</p>
    </div>
  );
}

/* ── Timer Completion Summary ── */
function TimerCompletionOverlay({ taskTitle, elapsed, startedAt, onConfirm, onCancel }: {
  taskTitle: string; elapsed: number; startedAt: string;
  onConfirm: (data: { progress: number; isCompleted: boolean; startTime: string; endTime: string }) => void;
  onCancel: () => void;
}) {
  const startDate = new Date(startedAt);
  const endDate = new Date();
  const [startTime, setStartTime] = useState(format(startDate, 'HH:mm'));
  const [endTime, setEndTime] = useState(format(endDate, 'HH:mm'));
  const [progress, setProgress] = useState(0);
  const [showConfirmComplete, setShowConfirmComplete] = useState(false);
  const hrs = Math.floor(elapsed / 3600);
  const mins = Math.floor((elapsed % 3600) / 60);
  const secs = elapsed % 60;
  const pad = (n: number) => String(n).padStart(2, '0');

  const handleConfirm = () => {
    if (progress >= 100) { onConfirm({ progress: 100, isCompleted: true, startTime, endTime }); }
    else { setShowConfirmComplete(true); }
  };

  if (showConfirmComplete) {
    return (
      <div className="fixed inset-0 z-50 bg-background/95 backdrop-blur-sm flex items-center justify-center animate-fade-in">
        <div className="w-[300px] bg-card border border-border rounded-2xl p-6 space-y-5 shadow-xl text-center">
          <p className="text-sm text-foreground/80">Mark this task as complete?</p>
          <p className="text-xs text-muted-foreground">Progress: {progress}%</p>
          <div className="flex items-center gap-4 justify-center pt-2">
            <button onClick={() => onConfirm({ progress, isCompleted: false, startTime, endTime })} className="w-12 h-12 rounded-full border border-border/50 flex items-center justify-center text-muted-foreground hover:text-destructive transition-colors" title="Keep open"><X size={20} /></button>
            <button onClick={() => onConfirm({ progress, isCompleted: true, startTime, endTime })} className="w-12 h-12 rounded-full bg-primary text-primary-foreground flex items-center justify-center hover:opacity-90 transition-opacity" title="Mark complete"><Check size={20} /></button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-background/95 backdrop-blur-sm flex items-center justify-center animate-fade-in"
      onClick={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="w-[320px] bg-card border border-border rounded-2xl p-6 space-y-5 shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="text-center space-y-1">
          <p className="text-xs text-muted-foreground/60">Session complete</p>
          <p className="text-base font-medium text-foreground">{taskTitle}</p>
        </div>
        <div className="text-center">
          <span className="text-3xl font-light text-foreground/40 tabular-nums">{hrs > 0 ? `${pad(hrs)}:` : ''}{pad(mins)}:{pad(secs)}</span>
        </div>
        <div className="flex items-center justify-center gap-3">
          <input type="time"value={startTime} onChange={e => setStartTime(e.target.value)} className="bg-secondary rounded-lg px-2 py-1 text-sm tabular-nums text-center w-24 focus:outline-none focus:ring-1 focus:ring-primary" />
          <span className="text-muted-foreground text-sm">→</span>
          <input type="time"value={endTime} onChange={e => setEndTime(e.target.value)} className="bg-secondary rounded-lg px-2 py-1 text-sm tabular-nums text-center w-24 focus:outline-none focus:ring-1 focus:ring-primary" />
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between"><span className="text-xs text-muted-foreground">Progress</span><span className="text-xs tabular-nums text-muted-foreground">{progress}%</span></div>
          <Slider value={[progress]} onValueChange={([v]) => setProgress(v)} max={100} step={5} className="w-full" />
        </div>
        <div className="flex items-center gap-3 justify-center pt-1">
          <button onClick={onCancel} aria-label="Discard" className="w-12 h-12 rounded-full border border-border/50 flex items-center justify-center text-muted-foreground hover:text-destructive transition-colors" title="Discard"><X size={20} /></button>
          <button onClick={handleConfirm} aria-label="Save" className="w-12 h-12 rounded-full bg-primary text-primary-foreground flex items-center justify-center hover:opacity-90 transition-opacity" title="Save"><Check size={20} /></button>
        </div>
      </div>
    </div>
  );
}

/* ── Floating mini timer ── */
function FloatingTimerWidgets({ timers, onClickTimer }: { timers: { id: string; title: string; elapsed: number; isPaused: boolean }[]; onClickTimer: (id: string) => void; }) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    <div className="fixed bottom-20 right-3 z-[70] flex flex-col gap-2" style={{ pointerEvents: 'auto' }}>
      {timers.map(t => (
        <div
          key={t.id}
          role="button"
          tabIndex={0}
          onPointerDown={(e) => { e.stopPropagation(); e.preventDefault(); }}
          onPointerUp={(e) => { e.stopPropagation(); onClickTimer(t.id); }}
          onKeyDown={(e) => { if ((e.key === 'Enter' && !isImeEnter(e.nativeEvent))) onClickTimer(t.id); }}
          className={cn("flex items-center gap-2.5 px-4 py-2.5 rounded-2xl shadow-lg transition-colors text-left border cursor-pointer select-none", t.isPaused ? "bg-muted border-border text-muted-foreground" : "bg-primary/10 border-primary/20 text-primary")}
        >
          <Timer size={16} />
          <div className="flex flex-col">
            <span className="text-xs truncate max-w-[120px] leading-tight font-medium">{t.title}</span>
            <span className="text-base font-semibold tabular-nums">{pad(Math.floor(t.elapsed / 60))}:{pad(t.elapsed % 60)}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ── Progress dialog ── */
function ProgressDialog({ taskTitle, initialProgress, onConfirm, onCancel }: {
  taskTitle: string; initialProgress: number;
  onConfirm: (progress: number, isCompleted: boolean) => void; onCancel: () => void;
}) {
  const [progress, setProgress] = useState(initialProgress);
  return (
    <div className="fixed inset-0 z-50 bg-background/95 backdrop-blur-sm flex items-center justify-center animate-fade-in">
      <div className="w-[300px] bg-card border border-border rounded-2xl p-6 space-y-4 shadow-xl">
        <p className="text-sm font-medium text-foreground text-center">{taskTitle}</p>
        <div className="space-y-2">
          <div className="flex items-center justify-between"><span className="text-xs text-muted-foreground">How much done?</span><span className="text-xs tabular-nums text-muted-foreground">{progress}%</span></div>
          <Slider value={[progress]} onValueChange={([v]) => setProgress(v)} max={100} step={5} className="w-full" />
        </div>
        <div className="flex items-center gap-3 justify-center">
          <button onClick={() => onConfirm(progress, false)} className="w-10 h-10 rounded-full border border-border/50 flex items-center justify-center text-muted-foreground hover:text-destructive transition-colors" title="Save progress, keep open"><X size={18} /></button>
          <button onClick={() => onConfirm(progress, true)} className="w-10 h-10 rounded-full bg-primary text-primary-foreground flex items-center justify-center hover:opacity-90 transition-opacity" title="Mark complete"><Check size={18} /></button>
        </div>
      </div>
    </div>
  );
}

/* ── Todo item for the left list ── */
function fmtSec(sec: number): string {
  const m = Math.floor(sec / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) {
    const rm = m % 60;
    return rm > 0 ? `${h}h${rm}m` : `${h}h`;
  }
  const d = Math.floor(h / 24);
  const rh = h % 24;
  return rh > 0 ? `${d}d${rh}h` : `${d}d`;
}

// Rows can remount when a completed task moves lists, so remember (briefly)
// which ids were just checked off by the user and animate those on arrival.
const recentlyChecked = new Map<string, number>();
/** A just-ticked task stays in the open list while its tick and strike draw, then lingers a beat. */
const LINGER_MS = DOODLE_TICK_MS + DOODLE_STRIKE_MS + 1000;
const lingerLeft = (id: string) => LINGER_MS - (Date.now() - (recentlyChecked.get(id) ?? 0));

/**
 * A hand-drawn strike that follows a wrapping title: one stroke per line box,
 * so a long done title wraps instead of ending in "…". Without layout (tests,
 * first paint) it falls back to one stroke over the whole box.
 */
function WrappingStrike({ text, variant }: { text: string; variant: number }) {
  const boxRef = useRef<HTMLSpanElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const [lines, setLines] = useState<{ left: number; top: number; width: number; height: number }[]>([]);
  useLayoutEffect(() => {
    const box = boxRef.current;
    const span = textRef.current;
    if (!box || !span) return;
    const measure = () => {
      const origin = box.getBoundingClientRect();
      const rects = Array.from(span.getClientRects()).filter(r => r.width > 0);
      const next = rects.map(r => ({ left: r.left - origin.left, top: r.top - origin.top, width: r.width, height: r.height }));
      setLines(prev => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    return () => ro.disconnect();
  }, [text]);
  return (
    <span ref={boxRef} className="relative block">
      <span ref={textRef}>{text}</span>
      {lines.length > 0
        ? lines.map((l, i) => (
            <span key={i} aria-hidden className="pointer-events-none absolute" style={l}>
              <DoodleStrike variant={variant + i} animate={false} />
            </span>
          ))
        : <DoodleStrike variant={variant} animate={false} />}
    </span>
  );
}

/**
 * A task in the Done fold: one quiet line (tick, struck title, time spent).
 * Everything in the fold is done, so no "Done" chip, tag line or action icons
 * (owner). The tick reopens it; long press / right-click offers Reopen and
 * Delete; swipe left deletes on a phone.
 */
function DoneTodoRow({ todo, onReopen, onDelete, onDragStart, onDragEnd }: {
  todo: Todo;
  onReopen: () => void;
  onDelete: () => void;
  onDragStart: (e: React.DragEvent) => void;
  onDragEnd: () => void;
}) {
  const { lang } = useLanguage();
  const spent = todo.timer_seconds || 0;
  const variant = todo.id.charCodeAt(0) || 0;
  const reopenLabel = lang === 'zh' ? '恢复为未完成' : 'Reopen task';
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div data-testid="plan-done-row" data-task-id={todo.id}>
          <SwipeToDeleteRow onDelete={onDelete} touchOnly maxHoldMs={TOUCH_DRAG_HOLD_MS}>
            <div
              draggable
              data-task-row={todo.id}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
              className="flex min-h-11 select-none items-center gap-3 px-1.5 py-1 opacity-65 transition-opacity hover:opacity-90 dark:opacity-50 dark:hover:opacity-75"
            >
              <button
                type="button"
                onClick={onReopen}
                className="-my-1 -ml-3 -mr-3 flex h-11 w-11 flex-shrink-0 items-center justify-center md:m-0 md:h-auto md:w-auto"
                title={reopenLabel}
                aria-label={reopenLabel}
              >
                <DoodleCheckbox round checked size={17} variant={variant} className="m-px" />
              </button>
              <p className="min-w-0 flex-1 break-words font-serif text-subhead leading-snug text-muted-foreground md:text-body" title={todo.title}>
                <WrappingStrike text={todo.title} variant={variant} />
              </p>
              {spent >= 60 && (
                <span className="flex-shrink-0 font-handwriting text-footnote tabular-nums text-muted-foreground/80">{fmtSec(spent)}</span>
              )}
            </div>
          </SwipeToDeleteRow>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="z-[90] w-56">
        <ContextMenuItem onSelect={onReopen}>
          <CornerDownLeft size={14} className="mr-2 text-muted-foreground" />
          <span>{reopenLabel}</span>
        </ContextMenuItem>
        <ContextMenuItem onSelect={onDelete} className="text-destructive focus:text-destructive">
          <Trash2 size={14} className="mr-2" />
          <span>{lang === 'zh' ? '删除任务' : 'Delete task'}</span>
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

/** Work types had no mark of their own; reuse doodles from the approved set (admin/errand share the category drawings). */
function WorkTypeDoodle({ type, size }: { type: WorkType; size: number }) {
  if (type === 'deep') return <DoodleFlame size={size} />;
  if (type === 'shallow') return <DoodleCoffee size={size} />;
  if (type === 'recovery') return <DoodleSprout size={size} />;
  return <CategoryDoodle category={type === 'admin' ? 'admin' : 'shopping'} size={size} decorative />;
}

/**
 * One coloured tag on the task meta line (category or work type). Owner picked
 * look b (the tag's own colour) on 2026-12-24; on 2026-12-28 the chip fill went
 * (Reminders-style rows): the icon carries the colour, the word stays quiet ink.
 */
function TaskTagMark({ accent, isDark, icon, children }: {
  accent: string | undefined;
  isDark: boolean;
  icon: ReactNode;
  children: ReactNode;
}) {
  // Small text needs more colour than the dark timeline fills (which cap
  // saturation hard), so start from the light-mode tag colour and soften it
  // toward the ink in dark instead; otherwise every tag reads the same grey-lilac.
  const ink = accent && isDark ? `color-mix(in srgb, ${accent} 78%, hsl(var(--foreground)) 22%)` : accent;
  return (
    <span
      data-testid="task-tag-chip"
      className="inline-flex min-w-0 items-center gap-1 leading-snug"
    >
      <span className="inline-flex flex-shrink-0" style={{ color: ink }}>{icon}</span>
      {children}
    </span>
  );
}

function TodoItem({ todo, onToggle, onDelete, onFocus, onUpdateTitle, onUpdateTime, onUpdateProgress, isTiming, timerElapsed, isPaused, onDragStart, onDragEnd, onToggleWithProgress, steps, onAddStep, onToggleStep, onDeleteStep, onStartStepTimer, onStopStepTimer, onUpdateStepPlanTime, onUpdateStepTitle, onUpdateStepLink, carriedFromDate, onToggleRecurring, onReopen, ongoingTaskId, segment, onMoveToSegment }: {
  todo: Todo; onToggle: () => void; onDelete: () => void; onFocus: () => void;
  onUpdateTitle: (title: string) => void; onUpdateTime: (startTime: string, endTime: string) => void;
  onUpdateProgress: (progress: number) => void;
  isTiming: boolean; timerElapsed: number; isPaused: boolean;
  onDragStart: (e: React.DragEvent) => void; onDragEnd: () => void; onToggleWithProgress: () => void;
  steps: TodoStep[]; onAddStep: (title: string, options?: { links?: DueLink[] }) => Promise<string | null> | void;
  onToggleStep: (stepId: string, completed: boolean) => void;
  onDeleteStep: (stepId: string) => void;
  onStartStepTimer: (stepId: string) => void;
  onStopStepTimer: (stepId: string) => void;
  onUpdateStepPlanTime: (stepId: string, startTime: string, endTime: string) => void;
  onUpdateStepTitle: (stepId: string, title: string) => void;
  onUpdateStepLink: (stepId: string, link: DueLink, displayTitle?: string) => void;
  carriedFromDate?: string | null;
  onToggleRecurring: (next: boolean) => void;
  onReopen?: () => void;
  /** The single task allowed to read "Ongoing"; undefined = no limit. */
  ongoingTaskId?: string | null;
  /** Grouped list: the section the row sits in; the menu offers the other sections. */
  segment?: Todo['time_segment'];
  onMoveToSegment?: (segment: Todo['time_segment']) => void;
}) {
  const { t: tLang, lang } = useLanguage();
  const { getWorkType, setWorkType, overrides } = useWorkTypes();
  // The work-type chip is hidden until row hover (or when it duplicates the tag).
  // Radix anchors the popover to it, so while the popover is open the chip must stay
  // laid out, otherwise moving the pointer into the portal (row no longer hovered)
  // or picking a type that matches the tag makes the anchor display:none and the
  // popover jumps to the top-left corner.
  const [workTypeOpen, setWorkTypeOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(todo.title);
  const [isEditingTime, setIsEditingTime] = useState(false);
  const [editStart, setEditStart] = useState('');
  const [editEnd, setEditEnd] = useState('');
  const [isExpanded, setIsExpanded] = useState(false);
  const [newStepTitle, setNewStepTitle] = useState('');
  const [showAddStepInput, setShowAddStepInput] = useState(false);
  // Inline step-title rename. Click a step's title to edit it in place; Enter
  // saves (guarded against IME composition so a Chinese/Japanese candidate
  // confirmation doesn't submit early), Escape cancels, blur saves.
  const [editingStepId, setEditingStepId] = useState<string | null>(null);
  const [editingStepTitle, setEditingStepTitle] = useState('');
  // Two-step delete for steps: a bare X was too easy to hit by accident. The
  // first click "arms" the specific step (button turns into a red confirm),
  // the second click within the window actually deletes. Auto-disarms after a
  // few seconds so a stray first click can't linger as a loaded trigger.
  const [confirmDeleteStepId, setConfirmDeleteStepId] = useState<string | null>(null);
  useEffect(() => {
    if (!confirmDeleteStepId) return;
    const timer = setTimeout(() => setConfirmDeleteStepId(null), 3000);
    return () => clearTimeout(timer);
  }, [confirmDeleteStepId]);
  // Per-step plan-time editor. Only one step's time inputs are open at a time.
  const [planTimeStepId, setPlanTimeStepId] = useState<string | null>(null);
  const [planStart, setPlanStart] = useState('');
  const [planEnd, setPlanEnd] = useState('');
  const hasProgress = todo.progress > 0 && todo.progress < 100 && !todo.is_completed;
  const stepCount = steps.length;
  const stepsDone = steps.filter(s => s.is_completed).length;
  const hasSteps = stepCount > 0;
  // A running step timer is surfaced on the parent row so it is visible while collapsed.
  const runningStep = steps.find(st => !!st.timer_started_at && !st.is_completed) ?? null;
  const runningStepSec = runningStep
    ? (runningStep.timer_seconds || 0) + Math.max(0, Math.floor((Date.now() - new Date(runningStep.timer_started_at!).getTime()) / 1000))
    : 0;

  // "Resting" = a recorded session ended but the task isn't done. The timer
  // button still resumes it, but the row shows no "Resume 20m · 0m ago" chip:
  // the owner found it noise (e.g. after reopening a task ticked by mistake).
  const priorWorkSec = todo.timer_seconds || 0;
  const isResting = !isTiming && !todo.is_completed && priorWorkSec > 0 && !!todo.timer_ended_at;
  const canContinueWhenDone = !!todo.is_completed && priorWorkSec > 0 && !!todo.timer_ended_at;
  // The 8h guard stopped this timer: say so and show what it logged, or the
  // task reads as if the work was erased (owner report 2026-12-23).
  const autoStop = useMemo(
    () => (isTiming ? null : getAutoStopNotice(todo)),
    [isTiming, todo],
  );

  const handleSaveTitle = () => {
    const cleaned = tidyTaskTitle(editTitle);
    if (cleaned && cleaned !== todo.title) onUpdateTitle(cleaned);
    else setEditTitle(todo.title);
    setIsEditing(false);
  };

  const handleStartEditTime = () => {
    const start = todo.timer_started_at ? format(new Date(todo.timer_started_at), 'HH:mm') : format(new Date(), 'HH:mm');
    const end = todo.timer_ended_at ? format(new Date(todo.timer_ended_at), 'HH:mm') : format(new Date(), 'HH:mm');
    setEditStart(start); setEditEnd(end); setIsEditingTime(true);
  };

  const handleSaveTime = () => { onUpdateTime(editStart, editEnd); setIsEditingTime(false); };

  const isScheduled = !!todo.plan_started_at && !todo.is_completed;
  const isDoing = isActivelyRunningTodo(todo);
  // A task is "ongoing" when its own timer runs OR any of its steps is being
  // timed. A running step means the user is actively working the task even
  // though the parent's own timer was never started — so the row should read
  // as live, not merely "Planned".
  const hasRunningStep = steps.some(s => !!s.timer_started_at);
  // Only one row reads as live at a time (pm-15); other running rows keep their lit timer icon.
  const isOngoing = (isDoing || hasRunningStep) && (ongoingTaskId === undefined || ongoingTaskId === todo.id);
  const inferredTag = todo.tags?.[0] || autoClassifyTag(todo.title);
  const tagLabel = inferredTag
    ? inferredTag.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
    : null;
  // Built-in categories read in the app language; a user's own tag stays as typed.
  const categoryKey = `category.${inferredTag}`;
  const tagText = inferredTag && tLang(categoryKey) !== categoryKey ? tLang(categoryKey) : tagLabel;
  const workType = getWorkType({ entity: 'todo', id: todo.id, title: todo.title, tags: todo.tags });
  const workTypeMeta = WORK_TYPE_META[workType];
  // Only treat the work type as "set" when the user deliberately picked one
  // (an explicit override). Otherwise the pill is just auto-inferred noise and
  // stays hidden; the row menu sets it (never a hover reveal: it moved rows).
  const hasExplicitWorkType = !!overrides[getWorkTypeKey('todo', todo.id)];
  // The work-type pill is redundant when it would just repeat the tag pill
  // (e.g. a task tagged "Admin" whose work type also resolves to Admin) — show
  // a single chip instead of two identical "Admin" pills.
  const workTypeMatchesTag = !!tagLabel &&
    workTypeMeta?.shortLabel.toLowerCase() === tagLabel.toLowerCase();
  const statusLabel = todo.is_completed
    ? tLang('plan.status.done')
    : isDoing
      ? null
      : hasRunningStep && isOngoing
        ? (lang === 'zh' ? '进行中' : 'Ongoing')
        : isScheduled
            ? tLang('plan.status.planned')
            : null;

  const storedDaily = isDailyRepeatTodo(todo);
  // A free-typed tag ("面试") has no colour of its own and used to hash to a grey.
  // Colour it as the category its title reads as, else its work type (the icon stays its own).
  const tagColorKey = inferredTag && TAG_CATEGORY_COLORS[inferredTag.toLowerCase()]
    ? inferredTag.toLowerCase()
    : autoClassifyTag(todo.title) ?? null;
  const tagAccent = tagColorKey
    ? getActivityAccentColor({ tags: [tagColorKey], isDarkMode: false })
    : getActivityAccentColor({ fallback: workTypeMeta?.color, isDarkMode: false });
  const showWorkTypeChip = workTypeOpen || (!workTypeMatchesTag && hasExplicitWorkType);
  // Remember the click immediately. A list refresh that still has the old
  // row must not flip the color or the menu back to "Repeat daily".
  const [dailyIntent, setDailyIntent] = useState<boolean | null>(null);
  const isDaily = dailyIntent ?? storedDaily;
  const hasMeta = isDaily || hasSteps || !!runningStep || !!carriedFromDate || !!statusLabel
    || !!tagLabel || showWorkTypeChip || !!autoStop || hasProgress;
  useEffect(() => {
    if (dailyIntent == null) return;
    if (storedDaily === dailyIntent) setDailyIntent(null);
  }, [storedDaily, dailyIntent]);
  const setDaily = (next: boolean) => {
    setDailyIntent(next);
    onToggleRecurring(next);
  };
  const isDark = useIsDarkMode();
  const suppressTitleClickRef = useRef(false);
  const titleClickTimerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (titleClickTimerRef.current != null) window.clearTimeout(titleClickTimerRef.current);
  }, []);

  // A long press (touch) or right-click opens the task menu (repeat daily,
  // delete). It used to flip daily repeat silently, and the menu popping up at
  // the same moment made the row flash (owner report). The release that ends
  // a long press must not also start renaming the title.
  const onMenuOpenChange = (open: boolean) => {
    if (!open) return;
    suppressTitleClickRef.current = true;
    window.setTimeout(() => { suppressTitleClickRef.current = false; }, 600);
    if (titleClickTimerRef.current != null) {
      window.clearTimeout(titleClickTimerRef.current);
      titleClickTimerRef.current = null;
    }
  };

  // Live colour for a running task = the same colour the timeline block and
  // the floating timer use for it (tag colour, else work-type colour), so the
  // list row, the block and the timer pill all agree. It used to be locked to
  // the page accent, which made a Work task glow orange in the list while it
  // was purple everywhere else. Still only a light wash + 2px spine.
  const liveHex = (() => {
    const inferredTag = todo.tags?.[0] || autoClassifyTag(todo.title);
    const tagHex = inferredTag ? TAG_CATEGORY_COLORS[inferredTag.toLowerCase()] : null;
    const hex = tagHex || workTypeMeta?.color;
    return hex && /^#[0-9A-Fa-f]{6}$/.test(hex) ? hex : null;
  })();
  const liveTint = (a: number) => liveHex
    ? `${liveHex}${Math.round(Math.min(1, Math.max(0, a)) * 255).toString(16).padStart(2, '0')}`
    : `hsl(var(--primary) / ${a})`;

  // ── Visual hierarchy (the whole point of this block) ─────────────
  // Goal:   active   ▓▓▓ dominates
  //         inactive ░░░ recedes (especially on dark)
  //         done     ·   barely there
  //
  // Light mode keeps the original "white card on warm paper" treatment
  // because that already reads correctly. The interesting logic is the
  // dark mode branch, where we INVERT the previous mistake: bright
  // surfaces had been making inactive rows louder than the active one.
  // Now inactive rows go transparent with a hairline border, the
  // active row leans hard into its tag color (stronger tint + ring +
  // soft glow halo), and completed rows fade with opacity.

  // Journal look: a task is words written on the dot-grid page, never a box.
  // Ongoing is marked by a live-colour marker line under the title (below),
  // recurring by the primary-coloured title and a small hand-drawn loop.
  const containerCls = todo.is_completed
    ? "opacity-65 hover:opacity-90 dark:opacity-45 dark:hover:opacity-75"
    : "";

  return (
    <ContextMenu onOpenChange={onMenuOpenChange}>
      <ContextMenuTrigger asChild>
    <div
      data-testid="plan-task-card"
      data-task-id={todo.id}
      className={cn(
        "relative flex w-full max-w-[920px] flex-col transition-colors",
        containerCls
      )}
    >
    {/* Phone: swipe the row left to delete (Undo in the toast). A finger that
        rests first is the press-and-hold drag between sections instead. */}
    <SwipeToDeleteRow onDelete={onDelete} touchOnly maxHoldMs={TOUCH_DRAG_HOLD_MS}>
    <div
      className={cn(
        // min-h (not a fixed height) on desktop too: titles wrap instead of being cut, so a long one may need more than 50px.
        // Title and meta share one line only when the list column is ≥520px; a
        // narrower column (1024–1279px window) stacks them so the title keeps the width.
        "group relative flex w-full select-none items-start gap-2 px-1.5 md:gap-3 md:[@container_(min-width:520px)]:items-center",
        // Reminders density: ~44px for a bare one-line task, ~60px with a meta line.
        "min-h-11 py-2 md:min-h-[44px] md:py-1.5"
      )}
      draggable={!isEditing}
      data-task-row={todo.id}
      onDragStart={e => { if (isEditing) { e.preventDefault(); return; } onDragStart(e); }}
      onDragEnd={onDragEnd}
      onDoubleClick={e => {
        e.preventDefault();
        e.stopPropagation();
        const target = e.target as HTMLElement;
        if (target.closest('button, input, a, textarea')) return;
        if (titleClickTimerRef.current != null) {
          window.clearTimeout(titleClickTimerRef.current);
          titleClickTimerRef.current = null;
        }
        setIsEditing(false);
        setDaily(!isDaily);
      }}
    >
      <button
        onClick={() => {
          if (!todo.is_completed) {
            recentlyChecked.set(todo.id, Date.now());
            playDoneTick();
            hapticTap();
          }
          onToggleWithProgress();
        }}
        // 44px hit area on phones; negative margins keep the 17px mark where it was.
        className="-mb-[22px] -ml-3 -mr-3 -mt-[11px] flex h-11 w-11 flex-shrink-0 items-center justify-center md:m-0 md:h-auto md:w-auto"
      >
        <DoodleCheckbox round checked={todo.is_completed} size={17} variant={todo.id.charCodeAt(0) || 0} className="m-px" />
      </button>
      {/* Phone: title owns the width; chips move to a second row so long titles
          are not truncated by date/Resume badges in the same flex line. */}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 md:[@container_(min-width:520px)]:flex-row md:[@container_(min-width:520px)]:items-center md:[@container_(min-width:520px)]:gap-2.5">
        {isEditing ? (
          <input value={editTitle} onChange={e => setEditTitle(e.target.value)}
            onBlur={handleSaveTitle}
            onKeyDown={e => { if ((e.key === 'Enter' && !isImeEnter(e.nativeEvent))) handleSaveTitle(); if (e.key === 'Escape') { setEditTitle(todo.title); setIsEditing(false); } }}
            className="min-w-0 w-full flex-1 appearance-none border-0 bg-transparent p-0 font-serif text-subhead leading-snug text-foreground caret-primary outline-none focus:border-0 focus:outline-none focus:ring-0 md:text-body md:leading-tight" autoFocus />
        ) : (
          <div className="relative flex min-w-0 w-full items-baseline gap-1.5 md:[@container_(min-width:520px)]:flex-1">
            <p
              className={cn(
                "min-w-0 break-words font-serif text-subhead leading-snug cursor-pointer transition-colors md:text-body md:leading-tight",
                todo.is_completed
                  ? "text-muted-foreground transition-colors duration-200"
                  : isDaily
                      ? "text-primary"
                    : isOngoing
                    ? "text-foreground hover:text-foreground/90"
                    : "text-foreground hover:text-foreground/85 dark:text-foreground/72 dark:hover:text-foreground"
              )}
              title={todo.title}
              onClick={() => {
                if (suppressTitleClickRef.current) {
                  suppressTitleClickRef.current = false;
                  return;
                }
                if (titleClickTimerRef.current != null) window.clearTimeout(titleClickTimerRef.current);
                titleClickTimerRef.current = window.setTimeout(() => {
                  titleClickTimerRef.current = null;
                  setEditTitle(todo.title);
                  setIsEditing(true);
                }, 240);
              }}
            >
              {/* One line when done (a two-line title would get a strike through the box, not the words). */}
              <DoodleStrikeText done={todo.is_completed} variant={todo.id.charCodeAt(0) || 0}>{todo.title}</DoodleStrikeText>
            </p>
          </div>
        )}
        {!isEditing && (
          // No meta line at all when there is nothing to say. Hover never adds it:
          // a row that grew under the pointer pushed the rows below, the pointer
          // landed on the next row, that one grew, and the list flickered (owner,
          // 2027-01-02). The work type is set from the row's menu instead.
          <div data-testid="plan-task-meta" className={cn(
            "min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5 md:[@container_(min-width:520px)]:flex-shrink-0 md:[@container_(min-width:520px)]:flex-nowrap",
            // A phone (no hover) still shows the guessed work type, as before.
            hasMeta ? "flex" : "hidden [@media(hover:none)]:flex"
          )}>
            {isDaily && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setDaily(false);
                }}
                className="flex-shrink-0 inline-flex items-center gap-1 font-handwriting text-footnote text-primary/85 transition-colors hover:text-primary"
                title={tLang('plan.dailyBadgeHint')}
                aria-label={tLang('plan.stopRepeatDaily')}
              >
                <DoodleHabit size={13} strokeWidth={1.8} />
                <span>{tLang('plan.dailyBadge')}</span>
              </button>
            )}
            {hasSteps && (
              // The step count is the steps toggle: no chevron column beside the title.
              <button
                type="button"
                // Hit area grows down into the row padding (36px tall), never up over the title.
                className="-mx-1.5 -mb-3.5 -mt-0.5 flex-shrink-0 inline-flex items-center gap-1.5 rounded px-1.5 pb-3.5 pt-0.5 transition-opacity hover:opacity-80"
                data-testid="plan-task-progress"
                onClick={(e) => { e.stopPropagation(); setIsExpanded(v => !v); }}
                aria-label={isExpanded ? tLang('plan.collapseSteps') : tLang('plan.expandSteps')}
                aria-expanded={isExpanded}
                title={`${lang === 'zh' ? '完成步骤 / 总步骤' : 'Completed / total steps'}${hasProgress ? ` · ${todo.progress}%` : ''}`}
              >
                <span className="relative block h-1 w-6">
                  <DoodleBar
                    pct={stepCount ? (stepsDone / stepCount) * 100 : 0}
                    thickness={4}
                    color={stepsDone === stepCount ? 'hsl(var(--primary))' : 'hsl(var(--primary) / 0.55)'}
                    trackColor="hsl(var(--foreground) / 0.12)"
                    seed={stepCount}
                  />
                </span>
                <span
                  className={cn(
                    "text-caption tabular-nums transition-colors",
                    stepsDone === stepCount ? "text-primary/80" : "text-muted-foreground/75"
                  )}
                >
                  {stepsDone}/{stepCount}
                </span>
              </button>
            )}
            {runningStep && (
              <span
                data-testid="plan-task-step-running"
                className="flex-shrink-0 inline-flex items-center gap-1 text-footnote tabular-nums text-foreground/70"
                title={lang === 'zh' ? `步骤计时中：${runningStep.title}` : `Step timer running: ${runningStep.title}`}
              >
                <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-primary/80" />
                <span>{formatElapsedShort(runningStepSec, lang)}</span>
              </span>
            )}
            <div className="contents font-handwriting text-footnote text-muted-foreground/70">
              {/* Carried over from an earlier day: a short muted date on the meta line, so it never takes width from the title. */}
              {carriedFromDate && (
                <span
                  data-testid="carried-day-marker"
                  className="whitespace-nowrap tabular-nums text-muted-foreground/70"
                  title={lang === 'zh' ? '从往日延续 · 还没做' : 'Carried over from a past day'}
                >
                  {format(new Date(`${carriedFromDate}T00:00:00`), lang === 'zh' ? 'M/d' : 'MMM d')}
                </span>
              )}
              {statusLabel && (
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  {todo.is_completed
                    ? <DoodleTickLong size={13} className="text-primary/70" />
                  : isOngoing
                      ? null
                      : null}
                  <span className={cn(
                    "font-handwriting",
                    todo.is_completed && "text-primary/70",
                    !todo.is_completed && !isOngoing && "text-muted-foreground/55"
                  )}
                    style={isOngoing ? { color: liveTint(0.85) } : undefined}
                  >{statusLabel}</span>
                </span>
              )}
              {/* Tag and work type wrap as one unit, so a lone "Deep"/"Admin" never drops under the title by itself. */}
              <span data-testid="plan-task-meta-group" className="inline-flex min-w-0 items-center gap-x-2.5 whitespace-nowrap">
              {tagLabel && (
                <span data-testid="plan-task-tag" className="inline-flex max-w-[140px] min-w-0 items-center text-muted-foreground">
                  <TaskTagMark
                    accent={tagAccent}
                    isDark={isDark}
                    icon={<CategoryDoodle category={inferredTag} size={11} decorative />}
                  >
                    <span className="truncate">{tagText}</span>
                  </TaskTagMark>
                </span>
              )}
              <Popover open={workTypeOpen} onOpenChange={setWorkTypeOpen}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    data-testid="work-type-chip"
                    className={cn(
                      "items-center gap-1 text-muted-foreground transition-colors hover:text-foreground",
                      // Never revealed on hover: a wider meta line rewraps the title and the row grows.
                      // A phone (no hover) keeps showing the guessed type, as it always did.
                      showWorkTypeChip
                        ? "inline-flex"
                        : workTypeMatchesTag ? "hidden" : "hidden [@media(hover:none)]:inline-flex"
                    )}
                    title={tLang('plan.workType')}
                  >
                    <TaskTagMark
                      accent={getActivityAccentColor({ fallback: workTypeMeta?.color, isDarkMode: false })}
                      isDark={isDark}
                      icon={<WorkTypeDoodle type={workType} size={11} />}
                    >
                      <span className="truncate">{workTypeLabel(workType, lang)}</span>
                    </TaskTagMark>
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-40 rounded-2xl p-1.5">
                  <div className="mb-1 px-2 py-1 text-caption font-semibold text-muted-foreground/70">
                    {tLang('plan.workTypeHeading')}
                  </div>
                  <div className="space-y-1">
                    {WORK_TYPE_ORDER.map((type) => {
                      const active = type === workType;
                      return (
                        <button
                          key={type}
                          type="button"
                          onClick={() => setWorkType('todo', todo.id, type)}
                          className={cn(
                            'flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition-colors',
                            active ? 'bg-secondary text-foreground' : 'hover:bg-secondary/70 text-muted-foreground'
                          )}
                        >
                          <span>{workTypeLabel(type, lang)}</span>
                          {active && <Check size={12} />}
                        </button>
                      );
                    })}
                  </div>
                </PopoverContent>
              </Popover>
              </span>
              {autoStop && (
                <span data-testid="plan-task-autostopped" className="whitespace-nowrap">
                  {lang === 'zh'
                    ? `自动停止 · 记了${formatElapsedShort(autoStop.sessionSec, lang)}`
                    : `Auto-stopped · ${formatElapsedShort(autoStop.sessionSec, lang)} logged`}
                </span>
              )}
              {hasProgress && !hasSteps && (
                <span data-testid="plan-task-progress" className="inline-flex flex-shrink-0 items-center gap-1.5 text-footnote text-primary/80">
                  <span className="relative inline-block h-1 w-4">
                    <DoodleBar pct={todo.progress ?? 0} thickness={4} color="hsl(var(--primary) / 0.6)" trackColor="hsl(var(--primary) / 0.14)" seed={todo.id.charCodeAt(0) || 1} />
                  </span>
                  <span>{todo.progress}%</span>
                </span>
              )}
            </div>
          </div>
        )}
        {isEditingTime ? (
          <div className="flex items-center gap-1 mt-1" onClick={e => e.stopPropagation()}>
            <input type="time"value={editStart} onChange={e => setEditStart(e.target.value)} className="bg-secondary rounded px-1 py-0.5 text-xs tabular-nums w-[70px] focus:outline-none focus:ring-1 focus:ring-primary" />
            <span className="text-muted-foreground text-xs">→</span>
            <input type="time"value={editEnd} onChange={e => setEditEnd(e.target.value)} className="bg-secondary rounded px-1 py-0.5 text-xs tabular-nums w-[70px] focus:outline-none focus:ring-1 focus:ring-primary" />
            <button onClick={handleSaveTime} aria-label={tLang('plan.saveTime')} className="text-primary hover:text-primary/80"><Check size={12} /></button>
            <button onClick={() => setIsEditingTime(false)} aria-label={tLang('plan.cancelEditTime')} className="text-muted-foreground hover:text-destructive"><X size={12} /></button>
          </div>
        ) : null}
      </div>
      {/* Phone: one 44px timer target hugging the right edge; the title gets the rest of the width. */}
      <div className="-my-1.5 -ml-2 -mr-2.5 flex flex-shrink-0 items-center gap-0 self-center md:m-0 md:gap-1.5">
        {todo.is_completed && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleStartEditTime();
            }}
            className="group/act flex h-11 w-11 items-center justify-center md:h-[34px] md:w-[34px] md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
            title={lang === 'zh' ? '编辑完成时间' : 'Edit completion time'}
            aria-label={lang === 'zh' ? '编辑完成时间' : 'Edit completion time'}
          >
            <span className="flex h-[34px] w-[34px] items-center justify-center rounded-full border border-transparent text-muted-foreground/55 transition-colors group-hover/act:border-primary/25 group-hover/act:bg-primary/[0.08] group-hover/act:text-primary">
              <Clock size={14} />
            </span>
          </button>
        )}
        {todo.is_completed && onReopen && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onReopen();
            }}
            className="group/act flex h-11 w-11 items-center justify-center md:h-[34px] md:w-[34px] md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
            title={lang === 'zh' ? '恢复为未完成' : 'Reopen task'}
            aria-label={lang === 'zh' ? '恢复为未完成' : 'Reopen task'}
          >
            <span className="flex h-[34px] w-[34px] items-center justify-center rounded-full border border-transparent text-muted-foreground/55 transition-colors group-hover/act:border-primary/25 group-hover/act:bg-primary/[0.08] group-hover/act:text-primary">
              <CornerDownLeft size={14} />
            </span>
          </button>
        )}
        {/* Desktop only, on hover, for a task with no steps yet: start its steps.
            A task with steps toggles them from its step count on the meta line;
            on phones "Add steps" lives in the long-press menu (no chevron column). */}
        {!isEditing && !hasSteps && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsExpanded(v => !v);
              if (!isExpanded) setShowAddStepInput(true);
            }}
            className={cn(
              "hidden h-[28px] w-[28px] items-center justify-center rounded-full text-muted-foreground/55 transition-all hover:text-foreground md:flex md:opacity-0 md:group-hover:opacity-60 md:focus-visible:opacity-100",
              isExpanded && "md:opacity-100 text-foreground rotate-90"
            )}
            title={isExpanded ? tLang('plan.collapseSteps') : tLang('plan.addSteps')}
            aria-label={isExpanded ? tLang('plan.collapseSteps') : tLang('plan.addSteps')}
            aria-expanded={isExpanded}
          >
            <span className="flex h-[28px] w-[28px] items-center justify-center rounded-full">
              <DoodleChevron size={20} strokeWidth={1.6} />
            </span>
          </button>
        )}
        <button
          onClick={onDelete}
          className="hidden h-[34px] w-[34px] items-center justify-center rounded-full border border-transparent text-muted-foreground/55 opacity-100 transition-opacity transition-colors hover:border-destructive/25 hover:bg-destructive/[0.08] hover:text-destructive md:flex md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
          title={lang === 'zh' ? '删除' : 'Delete'}
          aria-label={lang === 'zh' ? '删除' : 'Delete'}
        >
          <Trash2 size={14} />
        </button>
        {(!todo.is_completed || canContinueWhenDone) && (
          <button
            type="button"
            data-testid="task-timer-button"
            onClick={onFocus}
            // 44px hit area on phones; the 34px circle is the inner span.
            className="flex h-11 w-11 items-center justify-center rounded-full md:h-[34px] md:w-[34px]"
            aria-label={
              canContinueWhenDone
                ? (lang === 'zh' ? '继续计时（自动恢复任务）' : 'Continue timing (reopen task)')
                : isTiming
                ? (lang === 'zh' ? '查看计时器' : 'Show timer')
                : isResting
                  ? tLang('plan.resumeTimer')
                  : tLang('plan.startFocusTimer')
            }
            title={
              canContinueWhenDone
                ? (lang === 'zh' ? '继续计时（自动恢复任务）' : 'Continue timing (reopen task)')
                : isTiming
                ? (lang === 'zh' ? '查看计时器' : 'Show timer')
                : isResting
                  ? tLang('plan.resumeTimer')
                  : tLang('plan.startFocusTimer')
            }
          >
            <span className={cn(
              "flex h-[34px] w-[34px] items-center justify-center rounded-full transition-colors",
              canContinueWhenDone
                ? "text-primary hover:text-primary/80"
                : isTiming
                ? (isPaused ? "text-foreground/45" : "text-primary")
                : isResting
                  ? "text-foreground/70 hover:text-foreground"
                  : "text-muted-foreground hover:text-foreground"
            )}>
              <DoodleTimer size={20} strokeWidth={1.6} />
            </span>
          </button>
        )}
      </div>
    </div>
    </SwipeToDeleteRow>
    {isExpanded && !isEditing && (
      <div data-testid="plan-task-steps" className="relative flex flex-col gap-0 py-1 pl-[38px] pr-1.5 before:absolute before:bottom-3 before:left-[16px] before:top-0 before:w-px before:bg-foreground/[0.14] before:content-['']">
        {steps.map(step => {
          const stepRunning = !!step.timer_started_at;
          const stepBaseSec = step.timer_seconds || 0;
          const stepElapsed = stepBaseSec + (stepRunning
            ? Math.max(0, Math.floor((Date.now() - new Date(step.timer_started_at!).getTime()) / 1000))
            : 0);
          const pad2 = (n: number) => String(n).padStart(2, '0');
          const stepLiveLabel = `${pad2(Math.floor(stepElapsed / 60))}:${pad2(stepElapsed % 60)}`;
          const planLabel = step.plan_started_at && step.plan_ended_at
            ? `${format(new Date(step.plan_started_at), 'HH:mm')}–${format(new Date(step.plan_ended_at), 'HH:mm')}`
            : null;
          const isEditingPlan = planTimeStepId === step.id;
          const timerActive = stepRunning || stepElapsed > 0;
          const stepLink = resolveStepLink(step, normalizeUrl, isUrlLike, getDomain);
          const openPlanEditor = () => {
            if (isEditingPlan) { setPlanTimeStepId(null); return; }
            setPlanStart(step.plan_started_at ? format(new Date(step.plan_started_at), 'HH:mm') : format(new Date(), 'HH:mm'));
            setPlanEnd(step.plan_ended_at ? format(new Date(step.plan_ended_at), 'HH:mm') : format(new Date(), 'HH:mm'));
            setPlanTimeStepId(step.id);
          };

          const stepRevealMore = editingStepId === step.id || isEditingPlan || confirmDeleteStepId === step.id;
          const stepTimerActions = (
            <>
              {timerActive ? (
                <button
                  type="button"
                  onClick={() => { if (stepRunning) onStopStepTimer(step.id); else onStartStepTimer(step.id); }}
                  className={cn(
                    "flex-shrink-0 inline-flex items-center gap-1 px-1 py-0.5 rounded transition-colors",
                    stepRunning
                      ? "text-foreground/70 hover:bg-[hsl(var(--surface-soft-hover))]"
                      : "text-muted-foreground/60 hover:text-foreground hover:bg-[hsl(var(--surface-soft-hover))]"
                  )}
                  title={stepRunning
                    ? (lang === 'zh' ? '停止步骤计时' : 'Stop step timer')
                    : (lang === 'zh' ? '继续步骤计时' : 'Resume step timer')}
                  aria-label={stepRunning
                    ? (lang === 'zh' ? '停止步骤计时' : 'Stop step timer')
                    : (lang === 'zh' ? '继续步骤计时' : 'Resume step timer')}
                >
                  {stepRunning ? (
                    <>
                      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-primary/80" />
                      <span className="text-footnote tabular-nums leading-none">{stepLiveLabel}</span>
                    </>
                  ) : (
                    <>
                      <Timer size={11} strokeWidth={1.75} />
                      <span className="text-footnote tabular-nums leading-none">{fmtSec(stepElapsed)}</span>
                    </>
                  )}
                </button>
              ) : planLabel ? (
                <button
                  type="button"
                  onClick={openPlanEditor}
                  className="flex-shrink-0 inline-flex items-center gap-1 px-1 py-0.5 rounded text-muted-foreground/55 transition-colors hover:text-foreground hover:bg-[hsl(var(--surface-soft-hover))]"
                  title={lang === 'zh' ? '编辑计划时间' : 'Edit planned time'}
                  aria-label={lang === 'zh' ? '编辑计划时间' : 'Edit planned time'}
                >
                  <Clock size={11} strokeWidth={1.75} />
                  <span className="text-footnote tabular-nums leading-none">{planLabel}</span>
                </button>
              ) : null}

              <div className="flex flex-shrink-0 items-center justify-end gap-0.5">
                {!timerActive && (
                  <button
                    type="button"
                    onClick={() => onStartStepTimer(step.id)}
                    className="order-2 rounded-full p-1 text-muted-foreground/55 transition-colors hover:text-primary"
                    title={lang === 'zh' ? '开始步骤计时' : 'Start step timer'}
                    aria-label={lang === 'zh' ? '开始步骤计时' : 'Start step timer'}
                  >
                    <Timer size={12} strokeWidth={1.75} />
                  </button>
                )}
                {/* Timer stays rightmost (order) so revealing the others never shifts it under the pointer.
                    Quiet by default: one timer affordance per idle step. Schedule and
                    delete appear on row hover / keyboard focus, or while the step is
                    being edited (tap the step text on phone). */}
                <div className={cn("order-1 items-center gap-0.5", stepRevealMore ? "flex" : "hidden group-hover/step:flex group-focus-within/step:flex")}>
                {(!timerActive && !planLabel) && (
                  <button
                    type="button"
                    onClick={openPlanEditor}
                    className={cn(
                      "rounded-full p-1 transition-colors",
                      isEditingPlan ? "text-primary" : "text-muted-foreground/40 hover:text-primary"
                    )}
                    title={lang === 'zh' ? '设置计划时间' : 'Set planned time'}
                    aria-label={lang === 'zh' ? '设置计划时间' : 'Set planned time'}
                  >
                    <Clock size={12} strokeWidth={1.75} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (confirmDeleteStepId === step.id) {
                      onDeleteStep(step.id);
                      setConfirmDeleteStepId(null);
                    } else {
                      setConfirmDeleteStepId(step.id);
                    }
                  }}
                  onMouseLeave={() => {
                    if (confirmDeleteStepId === step.id) setConfirmDeleteStepId(null);
                  }}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full transition-colors",
                    confirmDeleteStepId === step.id
                      ? "px-1.5 py-0.5 bg-destructive/12 text-destructive"
                      : "p-1 text-muted-foreground/40 hover:text-destructive"
                  )}
                  title={confirmDeleteStepId === step.id
                    ? (lang === 'zh' ? '再次点击确认删除' : 'Click again to confirm')
                    : (lang === 'zh' ? '删除步骤' : 'Delete step')}
                  aria-label={confirmDeleteStepId === step.id
                    ? (lang === 'zh' ? '确认删除步骤' : 'Confirm delete step')
                    : (lang === 'zh' ? '删除步骤' : 'Delete step')}
                >
                  {confirmDeleteStepId === step.id ? (
                    <>
                      <Trash2 size={11} strokeWidth={1.75} />
                      <span className="text-caption2 font-medium leading-none">
                        {lang === 'zh' ? '确认' : 'Delete'}
                      </span>
                    </>
                  ) : (
                    <Trash2 size={12} strokeWidth={1.75} />
                  )}
                </button>
                </div>
              </div>
            </>
          );

          return (
          <div key={step.id} className="group/step">
          {stepLink ? (
            <div className="flex min-h-11 items-center gap-2.5 py-1.5 md:min-h-0">
              <button
                type="button"
                onClick={() => onToggleStep(step.id, !step.is_completed)}
                className="flex-shrink-0 text-muted-foreground/55 hover:text-primary transition-colors"
                aria-label={step.is_completed ? tLang('plan.stepIncomplete') : tLang('plan.stepComplete')}
              >
                <DoodleCheckbox round checked={step.is_completed} size={15} variant={step.id.charCodeAt(0) || 0} />
              </button>
              {/* Single-line favicon pill — same density as habit/deadline link chips,
                  so a URL step doesn't balloon past a normal text step. */}
              <a
                href={stepLink.url}
                target="_blank"
                rel="noreferrer"
                className={cn(
                  "group/lp inline-flex min-w-0 max-w-full flex-1 items-center gap-1.5 rounded-md border border-border/55 bg-[hsl(var(--surface-soft))] px-2 py-1 text-footnote text-foreground/85 transition-colors hover:border-border hover:text-foreground",
                  step.is_completed && "opacity-60"
                )}
                title={stepLink.url}
              >
                <img
                  src={`https://www.google.com/s2/favicons?sz=64&domain_url=${encodeURIComponent(stepLink.url)}`}
                  alt=""
                  className="h-3.5 w-3.5 flex-shrink-0 rounded-sm"
                  onError={(e) => { (e.currentTarget as HTMLImageElement).style.visibility = 'hidden'; }}
                />
                <span className="truncate">{getLinkDisplayName(stepLink)}</span>
              </a>
              {stepTimerActions}
            </div>
          ) : (
          <div className="flex min-h-11 items-center gap-2.5 py-1.5 md:min-h-0">
            <button
              type="button"
              onClick={() => onToggleStep(step.id, !step.is_completed)}
              className="flex-shrink-0 text-muted-foreground/55 hover:text-primary transition-colors"
              aria-label={step.is_completed ? tLang('plan.stepIncomplete') : tLang('plan.stepComplete')}
            >
              <DoodleCheckbox round checked={step.is_completed} size={15} variant={step.id.charCodeAt(0) || 0} />
            </button>
            {editingStepId === step.id ? (
              <input
                autoFocus
                value={editingStepTitle}
                onChange={e => setEditingStepTitle(e.target.value)}
                onKeyDown={e => {
                  // IME-safe Enter: composition confirm must not save; real Enter does.
                  // Use isEnterSubmit (isComposing only) so CJK mobile keyboards that
                  // still report keyCode 229 after composition can save.
                  if (isEnterSubmit(e)) {
                    e.preventDefault();
                    if (editingStepTitle.trim()) onUpdateStepTitle(step.id, editingStepTitle);
                    setEditingStepId(null);
                  } else if (e.key === 'Escape') {
                    setEditingStepId(null);
                  }
                }}
                onBlur={() => {
                  if (editingStepTitle.trim() && editingStepTitle.trim() !== step.title) {
                    onUpdateStepTitle(step.id, editingStepTitle);
                  }
                  setEditingStepId(null);
                }}
                className="flex-1 min-w-0 bg-transparent p-0 font-serif text-subhead md:text-body leading-relaxed text-foreground caret-primary focus:outline-none"
              />
            ) : (
              <button
                type="button"
                onClick={() => { setEditingStepId(step.id); setEditingStepTitle(step.title); }}
                className={cn(
                  "flex-1 min-w-0 break-words whitespace-normal text-left font-serif text-subhead md:text-body leading-relaxed bg-transparent border-none p-0",
                  "cursor-text hover:text-foreground transition-colors",
                  step.is_completed
                    // Line-through + foreground/45 keeps text ≥4.5:1 on both light
                    // and dark backgrounds (AA), while still reading as "past".
                    // Decoration is muted separately so the strike doesn't add its
                    // own noise on top of the already-faded title.
                    ? "text-foreground/45"
                    : stepRunning
                      // The currently-timing step: full foreground, no color fill.
                      // The live time on the right + the parent header's spine are
                      // the "live" signals. This row is just fully legible.
                      ? "text-foreground"
                      : "text-foreground/80"
                )}
              >
                <DoodleStrikeText done={step.is_completed} variant={step.id.charCodeAt(0) || 0}>{step.title}</DoodleStrikeText>
              </button>
            )}
            {stepTimerActions}
          </div>
          )}
          {isEditingPlan && (
            <div className="flex items-center gap-2 pl-6 pb-1.5" onClick={e => e.stopPropagation()}>
              <div className="inline-flex h-7 items-center gap-1 rounded-full bg-secondary/40 pl-2.5 pr-2 text-footnote tabular-nums text-foreground">
                <Clock size={12} className="flex-shrink-0 text-muted-foreground" />
                <input
                  type="time"
                  value={planStart}
                  onChange={e => setPlanStart(e.target.value)}
                  aria-label={lang === 'zh' ? '开始时间' : 'Start time'}
                  className="min-w-[4.75rem] bg-transparent text-footnote focus:outline-none [&::-webkit-calendar-picker-indicator]:hidden"
                />
                <span className="text-muted-foreground">–</span>
                <input
                  type="time"
                  value={planEnd}
                  onChange={e => setPlanEnd(e.target.value)}
                  aria-label={lang === 'zh' ? '结束时间' : 'End time'}
                  className="min-w-[4.75rem] bg-transparent text-footnote focus:outline-none [&::-webkit-calendar-picker-indicator]:hidden"
                />
              </div>
              <button
                type="button"
                onClick={() => { onUpdateStepPlanTime(step.id, planStart, planEnd); setPlanTimeStepId(null); }}
                aria-label={lang === 'zh' ? '保存计划时间' : 'Save planned time'}
                className="text-primary hover:text-primary/80"
              >
                <Check size={12} />
              </button>
              {planLabel && (
                <button
                  type="button"
                  onClick={() => { onUpdateStepPlanTime(step.id, '', ''); setPlanTimeStepId(null); }}
                  className="text-caption text-muted-foreground/70 hover:text-destructive"
                >
                  {lang === 'zh' ? '清除' : 'Clear'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setPlanTimeStepId(null)}
                aria-label={lang === 'zh' ? '取消' : 'Cancel'}
                className="text-muted-foreground hover:text-destructive"
              >
                <X size={12} />
              </button>
            </div>
          )}
          </div>
          );
        })}
        <div className="flex items-center justify-between gap-2">
          {(showAddStepInput || stepCount === 0) ? (
            <div className="flex min-h-11 items-center gap-2.5 py-1.5 md:min-h-0">
              <DoodleCheckbox round checked={false} size={15} />
              <input
                type="text"
                value={newStepTitle}
                onChange={e => setNewStepTitle(e.target.value)}
                onKeyDown={e => {
                  if (isEnterSubmit(e) && newStepTitle.trim()) {
                    const typed = newStepTitle.trim();
                    if (isUrlLike(typed)) {
                      e.preventDefault();
                      const url = normalizeUrl(typed);
                      if (!url) return;
                      setNewStepTitle('');
                      if (stepCount > 0) setShowAddStepInput(false);
                      const siteFallback = getDomain(url);
                      const seedLink: DueLink = {
                        url,
                        label: siteFallback,
                        title: siteFallback,
                        siteName: siteFallback,
                      };
                      void (async () => {
                        const stepId = await onAddStep(siteFallback, { links: [seedLink] });
                        try {
                          const { data, error } = await supabase.functions.invoke('link-preview', { body: { url } });
                          if (error) throw error;
                          const previewTitle = typeof data?.title === 'string' && data.title.trim()
                            ? data.title.trim()
                            : siteFallback;
                          const upgraded: DueLink = {
                            url,
                            label: previewTitle,
                            title: typeof data?.title === 'string' ? data.title : previewTitle,
                            description: typeof data?.description === 'string' ? data.description : undefined,
                            image: typeof data?.image === 'string' ? data.image : undefined,
                            siteName: typeof data?.siteName === 'string' ? data.siteName : siteFallback,
                          };
                          if (stepId) onUpdateStepLink(stepId, upgraded, previewTitle);
                        } catch (err) {
                          console.error('Plan step link preview failed:', err);
                        }
                      })();
                      return;
                    }
                    void onAddStep(typed);
                    setNewStepTitle('');
                  } else if (e.key === 'Escape') {
                    setNewStepTitle('');
                    setShowAddStepInput(false);
                  }
                }}
                onPaste={async e => {
                  const pasted = e.clipboardData.getData('text/plain').trim();
                  if (!pasted || !isUrlLike(pasted)) return;
                  e.preventDefault();
                  const url = normalizeUrl(pasted);
                  if (!url) return;
                  setShowAddStepInput(false);
                  setNewStepTitle('');
                  const siteFallback = getDomain(url);
                  const seedLink: DueLink = {
                    url,
                    label: siteFallback,
                    title: siteFallback,
                    siteName: siteFallback,
                  };
                  const stepId = await onAddStep(siteFallback, { links: [seedLink] });
                  try {
                    const { data, error } = await supabase.functions.invoke('link-preview', { body: { url } });
                    if (error) throw error;
                    const previewTitle = typeof data?.title === 'string' && data.title.trim()
                      ? data.title.trim()
                      : siteFallback;
                    const upgraded: DueLink = {
                      url,
                      label: previewTitle,
                      title: typeof data?.title === 'string' ? data.title : previewTitle,
                      description: typeof data?.description === 'string' ? data.description : undefined,
                      image: typeof data?.image === 'string' ? data.image : undefined,
                      siteName: typeof data?.siteName === 'string' ? data.siteName : siteFallback,
                    };
                    if (stepId) onUpdateStepLink(stepId, upgraded, previewTitle);
                  } catch (err) {
                    console.error('Plan step paste link preview failed:', err);
                  }
                }}
                onBlur={() => {
                  if (newStepTitle.trim()) {
                    void onAddStep(newStepTitle);
                    setNewStepTitle('');
                  }
                  if (stepCount > 0) setShowAddStepInput(false);
                }}
                placeholder={stepCount === 0
                  ? (lang === 'zh' ? '第一小步是什么？' : "What's the first tiny step?")
                  : (lang === 'zh' ? '添加步骤或粘贴链接…' : 'Add step or paste a link…')}
                className="flex-1 min-w-0 bg-transparent font-serif text-subhead md:text-body placeholder:text-muted-foreground/40 focus:outline-none"
                autoFocus={showAddStepInput}
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowAddStepInput(true)}
              className="flex min-h-11 items-center gap-2.5 py-1.5 md:min-h-0 text-subhead text-muted-foreground/60 transition-colors hover:text-foreground/70 self-start"
            >
              <Plus size={15} strokeWidth={1.75} className="text-muted-foreground/50" />
              <span>{lang === 'zh' ? '添加步骤' : 'Add step'}</span>
            </button>
          )}
          {(showAddStepInput || stepCount === 0) && (
            // Removes only this new step line. (A whole-task trash used to sit
            // here on phones and deleted the task when the owner meant the step.)
            <button
              type="button"
              // Keep focus in the input so its blur doesn't save a half-typed step first.
              onMouseDown={e => e.preventDefault()}
              onClick={() => {
                setNewStepTitle('');
                setShowAddStepInput(false);
                if (stepCount === 0) setIsExpanded(false);
              }}
              className="mr-[-6px] flex h-11 w-8 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground/55 transition-colors hover:text-foreground md:h-8"
              title={lang === 'zh' ? '移除这一步' : 'Remove step'}
              aria-label={lang === 'zh' ? '移除这一步' : 'Remove step'}
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>
    )}
    </div>
      </ContextMenuTrigger>
      {/* Above the docked composer: a long press on a low row opens the menu over it. */}
      <ContextMenuContent className="z-[90] w-56">
        <ContextMenuItem onSelect={() => setDaily(!isDaily)}>
          <Repeat size={14} className={cn("mr-2", isDaily ? "text-primary" : "text-muted-foreground")} />
          <span>{isDaily ? tLang('plan.stopRepeatDaily') : tLang('plan.repeatDaily')}</span>
        </ContextMenuItem>
        {!hasSteps && (
          <ContextMenuItem onSelect={() => { setIsExpanded(true); setShowAddStepInput(true); }}>
            <Plus size={14} className="mr-2 text-muted-foreground" />
            <span>{tLang('plan.addSteps')}</span>
          </ContextMenuItem>
        )}
        {/* Work type lives here (right-click / long press): the chip shows only once one is chosen. */}
        <ContextMenuSub>
          <ContextMenuSubTrigger data-testid="task-menu-work-type">
            <span className="mr-2 inline-flex text-muted-foreground"><WorkTypeDoodle type={workType} size={14} /></span>
            <span>{tLang('plan.workType')}</span>
          </ContextMenuSubTrigger>
          <ContextMenuSubContent className="z-[91] w-40">
            {WORK_TYPE_ORDER.map((type) => (
              <ContextMenuItem key={type} onSelect={() => setWorkType('todo', todo.id, type)}>
                <span className="flex-1">{workTypeLabel(type, lang)}</span>
                {type === workType && <Check size={12} />}
              </ContextMenuItem>
            ))}
          </ContextMenuSubContent>
        </ContextMenuSub>
        {onMoveToSegment && (
          <>
            {/* The direct way to change section: no dragging past the other groups. */}
            <ContextMenuSeparator />
            {TIME_SEGMENTS.filter(s => s.id !== segment).map(s => (
              <ContextMenuItem key={s.id} onSelect={() => onMoveToSegment(s.id)}>
                <DoodlePhaseIcon phase={s.id} className="mr-2 text-muted-foreground" />
                <span>{lang === 'zh' ? `移到${tLang(`plan.seg.${s.id}`)}` : `Move to ${s.label}`}</span>
              </ContextMenuItem>
            ))}
            <ContextMenuSeparator />
          </>
        )}
        <ContextMenuItem onSelect={onDelete} className="text-destructive focus:text-destructive">
          <Trash2 size={14} className="mr-2" />
          <span>{lang === 'zh' ? '删除任务' : 'Delete task'}</span>
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

/* ══════════════════════════════════════════════════════════════
   Main PlanView — Split layout: Task List (left) + Timeline (right)
   ══════════════════════════════════════════════════════════════ */
export function PlanView({
  onTodosChanged,
  date,
  onViewDues,
  onOpenNotes,
  upcoming = [],
  upcomingNow,
  onViewFullTimeline,
  onOpenVoiceSheet,
  voiceSheetOpen,
  vocabulary,
  overlayOpen,
  onSwitchToRecap,
  firstRunGuide,
  moments = [],
  todos,
  pastDayOpenTodos = [],
  stepsByParent,
  importedEvents: importedEventsProp = [],
  onUpdateGoogleEvent,
  onDeleteGoogleEvent,
  prevDayTodos = [],
  prevDayMoments = [],
  toggleRecurring,
  addTodo: addTodoProp,
  updateTodo: updateTodoProp,
  stopTimerGuarded: stopTimerGuardedProp,
  deleteTodo: deleteTodoProp,
  restoreTodo,
  addStep: rawAddStep,
  toggleStep: rawToggleStep,
  deleteStep: rawDeleteStep,
  startStepTimer: rawStartStepTimer,
  stopStepTimer: rawStopStepTimer,
  updateStepPlanTime: rawUpdateStepPlanTime,
  updateStepTitle: rawUpdateStepTitle,
  updateStepLink: rawUpdateStepLink,
  onAddMoment,
  onEditMoment,
  onDeleteMoment,
}: {
  onTodosChanged?: () => void;
  date?: string;
  onViewDues?: () => void;
  /** Opens the Notes page (on a category's tab); shows the sticky note under the task list. */
  onOpenNotes?: (category?: string) => void;
  /** The next open deadlines, already loaded by Index's useDues (no query here). */
  upcoming?: GlanceDue[];
  /** The day "relative due" counts from (the demo is pinned). Defaults to now. */
  upcomingNow?: Date;
  /** Opens the What to eat page (no longer a nav row). */
  onViewFullTimeline?: () => void;
  onOpenVoiceSheet?: (seedText?: string) => void;
  voiceSheetOpen?: boolean;
  /** The person's recent titles and tags (Index's voiceVocabulary): spells brand names in new tasks. */
  vocabulary?: string[];
  overlayOpen?: boolean;
  onSwitchToRecap?: () => void;
  /** New-account checklist; when set it replaces the empty-list placeholder. */
  firstRunGuide?: { steps: FirstRunSteps; onDismiss: () => void };
  moments?: Moment[];
  /** Index's single useTodos instance: Plan never fetches or keeps its own copy. */
  todos: Todo[];
  pastDayOpenTodos?: Todo[];
  stepsByParent: TodosApi['stepsByParent'];
  importedEvents?: ImportedEvent[];
  /** Google Calendar write-back for editable timeline blocks (undefined in demo mode). */
  onUpdateGoogleEvent?: (eventId: string, patch: { title?: string; start?: string; end?: string }) => Promise<boolean>;
  onDeleteGoogleEvent?: (eventId: string) => Promise<boolean>;
  prevDayTodos?: Todo[];
  prevDayMoments?: Moment[];
  toggleRecurring: TodosApi['toggleRecurring'];
  addTodo: TodosApi['addTodo'];
  updateTodo: (id: string, updates: Partial<Todo>) => void | Promise<void | boolean>;
  /** conditional stop write (same session only); falls back to updateTodo when absent */
  stopTimerGuarded?: (id: string, snapStart: string, patch: Partial<Todo>) => Promise<GuardedStopResult>;
  deleteTodo: TodosApi['deleteTodo'];
  restoreTodo: TodosApi['restoreTodo'];
  addStep: TodosApi['addStep'];
  toggleStep: TodosApi['toggleStep'];
  deleteStep: TodosApi['deleteStep'];
  startStepTimer: TodosApi['startStepTimer'];
  stopStepTimer: TodosApi['stopStepTimer'];
  updateStepPlanTime: TodosApi['updateStepPlanTime'];
  updateStepTitle: TodosApi['updateStepTitle'];
  updateStepLink: TodosApi['updateStepLink'];
  onAddMoment?: (data: {
    text?: string;
    emoji?: string;
    photos: string[];
    links?: MomentLinkPreview[];
    tags?: string[];
    isSpecial?: boolean;
    location?: { name: string; lat: number; lng: number; category?: 'restaurant' | 'coffee' | 'grocery' | 'park' | 'museum' | 'other' };
    timer_started_at?: string | null;
    timer_ended_at?: string | null;
    timer_seconds?: number | null;
    date?: string;
  }) => Promise<unknown>;
  onEditMoment?: (id: string, updates: Partial<Moment>) => void;
  onDeleteMoment?: (id: string) => void;
}) {
  const todayStr = date || format(new Date(), 'yyyy-MM-dd');
  const { events: importedEvents } = useImportedEvents();
  const dateMoments = moments;
  const dateImportedEvents = useMemo(() => {
    if (importedEventsProp.length > 0) return importedEventsProp;
    return importedEvents.filter(e => format(new Date(e.start_time), 'yyyy-MM-dd') === todayStr);
  }, [importedEvents, importedEventsProp, todayStr]);
  const { defaultPlanTags, customPlanTags, orderedPlanTags } = useCustomOptions();
  const { getWorkType: getPlanWorkType } = useWorkTypes();
  const { t: tLang, lang } = useLanguage();
  const planViewIsDark = useIsDarkMode();
  // The timer pill steps aside while a sheet, dialog or the composer "+" row is open.
  const pillCovered = useTimerPillCovered();
  const { addReminder, reminders, toggleReminder } = useReminders();
  const getElapsedRef = useRef<(todo: Todo) => number>(() => 0);
  const getCurrentSessionElapsedRef = useRef<(todo: Todo) => number>(() => 0);
  const clearFreshTimerStartRef = useRef<(todoId: string) => void>(() => {});
  const withFreshTimerStartRef = useRef<(todo: Todo) => Todo>(t => t);
  const clearPauseStateRef = useRef<(todoId: string) => void>(() => {});
  const planTags = orderedPlanTags.map(key => {
    const def = defaultPlanTags.find(d => d.key === key);
    return def ? tLang(key) : key;
  });
  const { user, isDemo } = useAuth();
  const addTodo = useCallback(async (
    title: string,
    timeSegment: Todo['time_segment'] = 'anytime',
    dueDate?: string,
    options?: AddTodoOptions,
  ) => {
    const cleanTitle = tidyTaskTitle(title);
    const result = await addTodoProp(cleanTitle, timeSegment, dueDate, options);
    // Auto-classify tag if none assigned
    if (result && (!result.tags || result.tags.length === 0)) {
      const autoTag = autoClassifyTag(cleanTitle);
      if (autoTag) {
        await updateTodoProp(result.id, { tags: [autoTag] });
      }
    }
    if (!isDemo) onTodosChanged?.();
    return result;
  }, [addTodoProp, updateTodoProp, onTodosChanged, isDemo]);

  const updateTodo = useCallback(async (id: string, updates: Partial<Todo>) => {
    await updateTodoProp(id, updates);
    if (!isDemo) onTodosChanged?.();
  }, [updateTodoProp, onTodosChanged, isDemo]);

  const stopTimerGuarded = useCallback(async (id: string, snapStart: string, patch: Partial<Todo>) => {
    if (!stopTimerGuardedProp) return 'applied' as const;
    const result = await stopTimerGuardedProp(id, snapStart, patch);
    if (!isDemo && result === 'applied') onTodosChanged?.();
    return result;
  }, [stopTimerGuardedProp, onTodosChanged, isDemo]);

  const { stop: stopFocus } = useFocusTimer({
    viewedDate: todayStr,
    isDemo,
    userId: user?.id,
    updateTodo,
    stopTimerGuarded: stopTimerGuardedProp ? stopTimerGuarded : undefined,
    addMoment: async (draft) => (await onAddMoment?.(draft)) as { id: string } | null | undefined,
    onSaveFailed: () => toast.error(lang === 'zh'
      ? '这段计时没有完全保存，请检查网络后再看一下'
      : "This session didn't fully save. Check your connection and take a look."),
  });

  const deleteTodo = useCallback(async (id: string) => {
    setPausedTimers(prev => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    setShowOverlayForId(prev => prev === id ? null : prev);
    clearPauseStateRef.current(id);
    await deleteTodoProp(id);
    onTodosChanged?.();
  }, [deleteTodoProp, onTodosChanged]);

  // Delete with an Undo affordance: remove immediately (no blocking dialog),
  // then offer a brief window to restore the exact task that was removed.
  const deleteTodoWithUndo = useCallback((id: string) => {
    const snapshot = todos.find(t => t.id === id) ?? pastDayOpenTodos.find(t => t.id === id);
    deleteTodo(id);
    if (!snapshot) return;
    showUndoToast({
      description: lang === 'zh' ? `已删除“${snapshot.title}”` : `Deleted “${snapshot.title}”`,
      undoLabel: lang === 'zh' ? '撤销' : 'Undo',
      onUndo: () => { restoreTodo(snapshot); onTodosChanged?.(); },
    });
  }, [todos, pastDayOpenTodos, deleteTodo, restoreTodo, lang, onTodosChanged]);

  const showDoneUndo = useCallback((opts: {
    todo: Pick<Todo, 'id' | 'title' | 'parent_due_id'>;
    previous: ReturnType<typeof createTodoDoneUndoSnapshot>;
  }) => {
    showUndoToast({
      description: lang === 'zh' ? `已完成"${opts.todo.title}"` : `Completed "${opts.todo.title}"`,
      undoLabel: lang === 'zh' ? '撤销' : 'Undo',
      onUndo: async () => {
        await updateTodo(opts.todo.id, restoreTodoDoneFromUndo(opts.previous));
        if (opts.todo.parent_due_id) {
          await supabase
            .from('todos')
            .update({
              progress: opts.previous.progress,
              is_completed: opts.previous.is_completed,
            })
            .eq('id', opts.todo.parent_due_id);
        }
      },
    });
  }, [lang, updateTodo]);

  const toggleComplete = useCallback(async (id: string) => {
    // Carried past-day rows live in pastDayOpenTodos (merged into mainListTodos)
    // but not always in the Index-owned `todos` prop — look in both.
    const todo = todos.find(t => t.id === id) ?? pastDayOpenTodos.find(t => t.id === id);
    if (!todo) return;

    const newCompleted = !todo.is_completed;
    const previousSnapshot = createTodoDoneUndoSnapshot(todo);
    const updates: Partial<Todo> = {
      is_completed: newCompleted,
      progress: newCompleted ? 100 : todo.progress,
    };

    if (newCompleted && isActivelyRunningTodo(todo)) {
      // Completing a running task from the checkbox records the session like
      // the overlay's Complete does (moment, banked seconds, analytics).
      clearFreshTimerStartRef.current(todo.id);
      setShowOverlayForId(prev => prev === id ? null : prev);
      const snap = withFreshTimerStartRef.current(todo);
      await stopFocus('complete', snap, { workingSec: getCurrentSessionElapsedRef.current(todo), progress: 100 });
      showDoneUndo({ todo, previous: previousSnapshot });
      return;
    }

    if (newCompleted && todo.timer_started_at && !todo.timer_ended_at) {
      // Task was actively running — record end time
      updates.timer_ended_at = new Date().toISOString();
      updates.timer_seconds = getElapsedRef.current(todo);
      clearFreshTimerStartRef.current(todo.id);
      // Clears the persisted pause state too, not just the paused flag.
      clearPauseStateRef.current(todo.id);
      setShowOverlayForId(prev => prev === id ? null : prev);
    } else if (newCompleted && todo.plan_started_at && !todo.timer_started_at) {
      // Plan-only completion — treat plan time as actual so Doing view matches Plan view
      const endedAt = todo.plan_ended_at ?? new Date().toISOString();
      updates.timer_started_at = todo.plan_started_at;
      updates.timer_ended_at = endedAt;
      updates.timer_seconds = Math.max(0, Math.floor(
        (new Date(endedAt).getTime() - new Date(todo.plan_started_at).getTime()) / 1000
      ));
    } else if (newCompleted && !todo.timer_started_at && !todo.plan_started_at) {
      Object.assign(updates, getAutoDoneTimerUpdates(todo));
    }

    // The shared write path (not rawUpdateTodo): it updates Index's lists and
    // yesterday's cross-midnight copy, so a timer stopped here can't live on.
    await updateTodo(id, updates);

    // Only offer undo when we're marking Done (accidental clicks); reverting
    // to open state is already trivial (re-click the circle).
    if (newCompleted) {
      showDoneUndo({
        todo,
        previous: previousSnapshot,
      });
    }
  }, [todos, pastDayOpenTodos, updateTodo, showDoneUndo, stopFocus]);

  const handleToggleRecurring = useCallback(async (todoId: string, next: boolean) => {
    await toggleRecurring(todoId, next);
    if (!isDemo) onTodosChanged?.();
    toast(next ? tLang('plan.repeatDailyOn') : tLang('plan.repeatDailyOff'));
  }, [toggleRecurring, onTodosChanged, isDemo, tLang]);

  const [newTitle, setNewTitle] = useState('');
  const [selectedEmoji, setSelectedEmoji] = useState<string | null>(null);
  const taskHistory = useTaskHistory();
  const [suggestionsDismissed, setSuggestionsDismissed] = useState(false);
  const taskSuggestions = useTaskSuggestions(taskHistory, suggestionsDismissed ? '' : newTitle);
  // "Buy milk tomorrow 3pm": the same phrasing the Deadlines composer reads.
  // Previewed as a small "Thu · 15:00" line before sending.
  const quickTask = useMemo(() => {
    const now = anchoredToday(isDemo);
    const parsed = parseQuickTask(newTitle, now);
    // "…tonight before bed" with no clock time, or a day that is already the
    // one being viewed, changes nothing: keep the title exactly as typed.
    if (parsed && !parsed.time && (parsed.date === todayStr || parsed.date === format(now, 'yyyy-MM-dd'))) return null;
    return parsed;
  }, [newTitle, isDemo, todayStr]);
  const taskInputRef = useRef<HTMLTextAreaElement>(null);
  const taskColumnRef = useRef<HTMLDivElement>(null);
  const timelineFrameRef = useRef<HTMLDivElement>(null);
  const [taskInputDock, setTaskInputDock] = useState<{ left: number; width: number } | null>(null);
  const [recapDock, setRecapDock] = useState<{ right: number; bottom: number } | null>(null);
  
  const [collapsedSegments, setCollapsedSegments] = useState<Set<string>>(new Set());
  const [archiveCollapsed, setArchiveCollapsed] = useState(true);

  const [addingSegment, setAddingSegment] = useState<string | null>(null);
  // Enter already added the task; the blur that follows must not add it again.
  const segmentSubmittedRef = useRef(false);
  const [segmentNewTitle, setSegmentNewTitle] = useState('');
  const [isAddingQuick, setIsAddingQuick] = useState(false);
  const [listMode, setListModeState] = useState<'grouped' | 'flat'>(() => readPlanListMode());
  const setListMode = useCallback((mode: 'grouped' | 'flat') => {
    setListModeState(mode);
    writePlanListMode(mode);
  }, []);
  // Phone/tablet: one pane at a time (list ↔ timeline). Side-by-side 50/50
  // squeezes both columns until titles and blocks are unreadable. The switcher
  // lives in MobileNavChrome (Chat|Work-style top pill); we only keep state here.
  const isMobile = useIsMobile();
  // Desktop: size the split so its bottom lands where the fixed composer
  // sits (16px above the viewport edge), instead of a fixed guess at the
  // header height that let the timeline run past the bottom of the window.
  const splitRef = useRef<HTMLDivElement>(null);
  const [splitTop, setSplitTop] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (isMobile) return;
    const measure = () => {
      const el = splitRef.current;
      if (!el) return;
      const scroller = el.closest('main');
      const top = el.getBoundingClientRect().top + (scroller?.scrollTop ?? 0);
      setSplitTop(Math.round(top));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [isMobile]);
  const desktopSplitHeight = splitTop != null ? `calc(100dvh - ${splitTop + 16}px)` : 'calc(100vh - 180px)';
  // Desktop: the fixed composer has no fill (ruled), so the task list must end
  // above it rather than scroll underneath — rows used to sit under the + /
  // placeholder / mic. Follow the composer's real height (it grows when the
  // options row opens) into --plan-composer-room on the task column.
  const composerRoomObserver = useRef<ResizeObserver | null>(null);
  const taskComposerDockRef = useCallback((el: HTMLDivElement | null) => {
    composerRoomObserver.current?.disconnect();
    composerRoomObserver.current = null;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const sync = () => {
      const h = el.getBoundingClientRect().height;
      // 8px gap between the last row and the composer's top edge.
      if (h > 0) taskColumnRef.current?.style.setProperty('--plan-composer-room', `${Math.ceil(h) + 8}px`);
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    composerRoomObserver.current = observer;
  }, []);
  const [mobilePane, setMobilePaneState] = useState<PlanMobilePane>(() => readPlanMobilePane());
  // A narrow desktop window (768–1023px, e.g. a tall Mac window) keeps the
  // desktop chrome but shows one pane at a time like the phone, switched from
  // the header's Tasks / Timeline / Recap words. Side by side at that width the
  // timeline got ~35% and its blocks broke a word per line.
  const isWideDesktop = useIsDesktop();
  const singlePane = isMobile || !isWideDesktop;
  const showListPane = !singlePane || mobilePane === 'list';
  const showTimelinePane = !singlePane || mobilePane === 'timeline';

  useEffect(() => {
    if (typeof window === 'undefined') return;
    writePlanListMode(listMode);
  }, [listMode]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePaneChange = (event: Event) => {
      const next = (event as CustomEvent<PlanMobilePane>).detail;
      if (next === 'list' || next === 'timeline') setMobilePaneState(next);
    };
    window.addEventListener(PLAN_MOBILE_PANE_EVENT, handlePaneChange);
    return () => window.removeEventListener(PLAN_MOBILE_PANE_EVENT, handlePaneChange);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleListModeChange = (event: Event) => {
      const next = (event as CustomEvent<'grouped' | 'flat'>).detail;
      if (next === 'grouped' || next === 'flat') setListModeState(next);
    };
    window.addEventListener(PLAN_LIST_MODE_EVENT, handleListModeChange);
    return () => window.removeEventListener(PLAN_LIST_MODE_EVENT, handleListModeChange);
  }, []);

  // The shared pause store (src/lib/pauseStore.ts) — the same Map the global
  // focus overlay in Index uses, so a pause made in either place is seen here.
  const _initPauseStates = sharedPauseStates;
  const pauseStatesRef = useRef(sharedPauseStates);
  const [pausedTimers, setPausedTimers] = useState<Set<string>>(() => {
    const s = new Set<string>();
    _initPauseStates.forEach((v, k) => { if (v.pausedAt !== null) s.add(k); });
    return s;
  });
  const [pauseStateVersion, setPauseStateVersion] = useState(0);
  const [showOverlayForId, setShowOverlayForId] = useState<string | null>(null);
  // The pill's Finish opens the timer straight on its finish step (bar at 100% + Done).
  const [overlayStep, setOverlayStep] = useState<'running' | 'finish'>('running');
  const timerLayout = getTimerLayout();
  useEffect(() => { if (showOverlayForId === null) setOverlayStep('running'); }, [showOverlayForId]);
  const startFocusInFlightRef = useRef<Set<string>>(new Set());
  const [pendingStopIds, setPendingStopIds] = useState<Set<string>>(new Set());
  const [freshTimerStarts, setFreshTimerStarts] = useState<Record<string, string>>({});
  const [tick, setTick] = useState(0);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [optionsRowOpen, setOptionsRowOpen] = useState(false);
  const [recurringUntilDone, setRecurringUntilDone] = useState(false);
  const [reminderConfig, setReminderConfig] = useState<{ enabled: boolean; type: 'browser' | 'email'; intervalDays: number }>({ enabled: false, type: 'browser', intervalDays: 1 });
  // User-picked time slot for the next quick-add. null = auto-follow the current
  // hour's segment (so it stays correct through the day until explicitly chosen).
  const [quickSegmentOverride, setQuickSegmentOverride] = useState<Todo['time_segment'] | null>(null);
  const [showFullTimeline, setShowFullTimeline] = useState(false);
  const [timelineRhythmPresetId] = useState(loadPlanTimelineRhythmPresetId);
  const timelineRhythmPreset = useMemo(() => getPlanTimelineRhythmPreset(timelineRhythmPresetId), [timelineRhythmPresetId]);
  const timelineRhythmPalette = useMemo(() => presetToRhythmPalette(timelineRhythmPreset), [timelineRhythmPreset]);
  const [captureSheetOpen, setCaptureSheetOpen] = useState(false);
  const [captureDraft, setCaptureDraft] = useState('');
  const [captureMood, setCaptureMood] = useState<(typeof CAPTURE_MOODS)[number] | null>(null);
  const [capturePhotos, setCapturePhotos] = useState<string[]>([]);
  const [captureLinks, setCaptureLinks] = useState<MomentLinkPreview[]>([]);
  const [isResolvingCaptureLink, setIsResolvingCaptureLink] = useState(false);
  const [captureLocation, setCaptureLocation] = useState<{ name: string; lat: number; lng: number; category: 'restaurant' | 'coffee' | 'grocery' | 'park' | 'museum' | 'other' } | null>(null);
  const [captureLocationAutoFilled, setCaptureLocationAutoFilled] = useState(false);
  const [showCaptureLocationPopover, setShowCaptureLocationPopover] = useState(false);
  const [showMoodDrawer, setShowMoodDrawer] = useState(false);
  const captureFileInputRef = useRef<HTMLInputElement>(null);
  const [isSavingCapture, setIsSavingCapture] = useState(false);
  const [timerDockPos, setTimerDockPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const saved = localStorage.getItem('plan-floating-timer-pos');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const timerDockRef = useRef<HTMLDivElement>(null);
  const timerDockDragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    /** True only after user moved past TIMER_DOCK_DRAG_COMMIT_PX — then we hold pointer capture */
    committed: boolean;
  } | null>(null);
  const suppressTimerClickRef = useRef(false);
  const captureDraftStorageKey = useMemo(
    () => `plan-capture-draft:${user?.id || 'guest'}:${todayStr}`,
    [todayStr, user?.id]
  );
  const todayActiveTimerTodos = useMemo(
    () => todos.filter(t => isActivelyRunningTodo(t) && !pendingStopIds.has(t.id)),
    [todos, pendingStopIds],
  );
  // A focus timer started yesterday and never stopped keeps running past
  // midnight. Its todo record stays filed under yesterday (rollOverYesterdayTodos
  // deliberately skips timers), so without this it would vanish from today's
  // live bookkeeping — the timeline tail would freeze and no FloatingTimer would
  // show. Fold those still-running prev-day todos in (deduped) so the timer
  // "follows" into today: live growth + floating pill + reset-on-new-task all
  // treat it as active. Only bookkeeping/overlay consume this list, never the
  // task-list render, so no duplicate row appears.
  // Tasks carried over from earlier days (pastDayOpenTodos) are listed on today
  // but filed on their own day: a timer started on one must count too, or it
  // runs with no pill and an idle row (owner report: a carried task's timer).
  const prevDayActiveTimerTodos = useMemo(
    () => collectRunningTodos(todos, [...pastDayOpenTodos, ...(prevDayTodos || [])])
      .filter(t => !pendingStopIds.has(t.id) && !todos.some(td => td.id === t.id)),
    [prevDayTodos, pastDayOpenTodos, pendingStopIds, todos],
  );
  const activeTimerTodos = useMemo(
    () => [...todayActiveTimerTodos, ...prevDayActiveTimerTodos],
    [todayActiveTimerTodos, prevDayActiveTimerTodos],
  );
  // Step timers aren't todos, so the dock needs its own list (one capsule per running step).
  const runningSteps = collectRunningSteps(stepsByParent, todos);
  const ongoingTaskId = pickOngoingTaskId(activeTimerTodos, runningSteps);
  const restingTodos = todos.filter(t => !t.is_completed && !isActivelyRunningTodo(t) && (t.timer_seconds || 0) > 0 && !!t.timer_ended_at);
  // Tasks whose work is happening via a running STEP timer (not the task's own
  // timer). Maps parentId → the running step's `timer_started_at`. Used to
  // surface the parent on the timeline as an "ongoing" block (synthesized from
  // the step) and to keep the per-second tick alive while only a step runs.
  const runningStepByParent = useMemo(() => {
    const map = new Map<string, string>();
    for (const [pid, steps] of Object.entries(stepsByParent)) {
      // A finished parent's block must not keep live-extending to "now". Once the
      // user has ended/completed the parent, a still-running (or forgotten) child
      // step is stale — ignoring it here stops the timeline block from following
      // the clock forever.
      const parent = todos.find(t => t.id === pid);
      if (parent?.is_completed) continue;
      const running = steps.find(s => !!s.timer_started_at);
      if (running?.timer_started_at) map.set(pid, running.timer_started_at);
    }
    return map;
  }, [stepsByParent, todos]);
  const defaultQuickSegment = getTimeSegmentForHour(new Date().getHours()) as Todo['time_segment'];
  // Effective slot the next quick-add lands in: the user's explicit pick, or —
  // until they pick — the segment for the current hour.
  const effectiveQuickSegment = quickSegmentOverride ?? defaultQuickSegment;

  // Clean up pendingStopIds only once todos reflects the task has actually stopped —
  // prevents the FloatingTimer from briefly remounting (which resets its mountTime cap).
  useEffect(() => {
    if (pendingStopIds.size === 0) return;
    setPendingStopIds(prev => {
      const next = new Set(prev);
      let changed = false;
      prev.forEach(id => {
        const todo = todos.find(t => t.id === id);
        if (!todo || !isActivelyRunningTodo(todo)) { next.delete(id); changed = true; }
      });
      return changed ? next : prev;
    });
  }, [todos]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (activeTimerTodos.length === 0 && restingTodos.length === 0 && runningStepByParent.size === 0) return;
    const interval = setInterval(() => setTick(t => t + 1), 1000);
    return () => clearInterval(interval);
  }, [activeTimerTodos.length, restingTodos.length, runningStepByParent.size]);

  useEffect(() => {
    const saved = localStorage.getItem(captureDraftStorageKey);
    if (!saved) return;
    try {
      const parsed = JSON.parse(saved) as {
        draft?: string;
        mood?: (typeof CAPTURE_MOODS)[number] | null;
        photos?: string[];
        links?: MomentLinkPreview[];
      };
      setCaptureDraft(parsed.draft || '');
      setCaptureMood(parsed.mood || null);
      setCapturePhotos(Array.isArray(parsed.photos) ? parsed.photos : []);
      setCaptureLinks(Array.isArray(parsed.links) ? parsed.links : []);
    } catch {
      localStorage.removeItem(captureDraftStorageKey);
    }
  }, [captureDraftStorageKey]);

  // Soft-fill current location when Capture opens. Only mark "denied" for
  // real permission refusals — timeouts/unavailable used to poison the whole
  // session and make "I already allowed location" feel broken on iOS.
  useEffect(() => {
    if (!captureSheetOpen) return;
    if (captureLocation) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    if (sessionStorage.getItem('capture-geo-denied') === '1') return;

    let cancelled = false;
    void (async () => {
      try {
        const { lat, lng } = await getGeoPosition({ force: false, allowCache: true });
        if (cancelled) return;
        writeCachedGeoCoords({ lat, lng });
        let place: Awaited<ReturnType<typeof reversePlace>> | null = null;
        try {
          place = await reversePlace({ lat, lng, lang });
        } catch {
          place = null;
        }
        if (cancelled) return;
        // Real name, else city, else coordinates: never a placeholder, never nothing.
        await loadGazetteer();
        if (cancelled) return;
        const name = detectedPlaceName({ lat, lng }, place, lang);
        const category = (place?.category || 'other') as 'restaurant' | 'coffee' | 'grocery' | 'park' | 'museum' | 'other';
        setCaptureLocation((prev) => prev ?? { name, lat: place?.lat ?? lat, lng: place?.lng ?? lng, category });
        setCaptureLocationAutoFilled(true);
      } catch (err) {
        if (classifyGeoError(err) === 'permission') {
          try { sessionStorage.setItem('capture-geo-denied', '1'); } catch { /* private mode */ }
        }
      }
    })();
    return () => { cancelled = true; };
  }, [captureSheetOpen, captureLocation, lang]);

  useEffect(() => {
    const hasDraft = Boolean(
      captureDraft.trim() ||
      captureMood ||
      capturePhotos.length > 0 ||
      captureLinks.length > 0
    );
    if (!hasDraft) {
      localStorage.removeItem(captureDraftStorageKey);
      return;
    }
    localStorage.setItem(
      captureDraftStorageKey,
      JSON.stringify({
        draft: captureDraft,
        mood: captureMood,
        photos: capturePhotos,
        links: captureLinks,
        // No location: coordinates don't belong in plain localStorage, and the
        // sheet re-detects the place when it reopens.
      })
    );
  }, [captureDraft, captureDraftStorageKey, captureMood, capturePhotos, captureLinks]);
  void pauseStateVersion;

  const getElapsed = (todo: Todo) => {
    const accumulatedSec = Math.max(0, todo.timer_seconds || 0);
    const startedAtISO = freshTimerStarts[todo.id] ?? todo.timer_started_at;
    if (!startedAtISO) return accumulatedSec;
    const startedAt = new Date(startedAtISO).getTime();
    if (!Number.isFinite(startedAt)) return accumulatedSec;
    const pauseState = pauseStatesRef.current.get(todo.id);
    const now = Date.now();
    const currentPauseMs = pauseState?.pausedAt ? (now - pauseState.pausedAt) : 0;
    const totalPausedMs = (pauseState?.totalPausedMs || 0) + currentPauseMs;
    const sessionSec = Math.max(0, Math.floor((now - startedAt - totalPausedMs) / 1000));
    return accumulatedSec + sessionSec;
  };

  const getCurrentSessionElapsed = (todo: Todo) => {
    const startedAtISO = freshTimerStarts[todo.id] ?? todo.timer_started_at;
    if (!startedAtISO) return 0;
    const startedAt = new Date(startedAtISO).getTime();
    if (!Number.isFinite(startedAt)) return 0;
    const pauseState = pauseStatesRef.current.get(todo.id);
    const now = Date.now();
    const currentPauseMs = pauseState?.pausedAt ? (now - pauseState.pausedAt) : 0;
    const totalPausedMs = (pauseState?.totalPausedMs || 0) + currentPauseMs;
    return Math.max(0, Math.floor((now - startedAt - totalPausedMs) / 1000));
  };
  getElapsedRef.current = getElapsed;
  getCurrentSessionElapsedRef.current = getCurrentSessionElapsed;

  const savePauseStatesToStorage = useCallback(() => { savePauseStates(); }, []);
  // A pause or resume from the global focus overlay (Index) updates the same
  // store; reflect it here.
  useEffect(() => onPauseChange(() => {
    setPausedTimers(prev => {
      const next = new Set<string>();
      sharedPauseStates.forEach((v, k) => { if (v.pausedAt !== null) next.add(k); });
      return next.size === prev.size && [...next].every(id => prev.has(id)) ? prev : next;
    });
    setPauseStateVersion(v => v + 1);
  }), []);

  const clearPauseState = useCallback((todoId: string) => {
    pauseStatesRef.current.delete(todoId);
    savePauseStatesToStorage();
    setPausedTimers(prev => {
      const next = new Set(prev);
      next.delete(todoId);
      return next;
    });
    setPauseStateVersion(v => v + 1);
  }, [savePauseStatesToStorage]);

  const clearFreshTimerStart = useCallback((todoId: string) => {
    setFreshTimerStarts(prev => {
      if (!prev[todoId]) return prev;
      const next = { ...prev };
      delete next[todoId];
      return next;
    });
  }, []);
  clearFreshTimerStartRef.current = clearFreshTimerStart;
  // The forgotten-timer guard runs in Index (useTimerAutoStop); when it stops a
  // timer, drop this view's local timer UI for it (open overlay, fresh start).
  useEffect(() => {
    const onAutoStopped = (e: Event) => {
      const id = (e as CustomEvent<{ id: string }>).detail?.id;
      if (!id) return;
      setPendingStopIds(prev => new Set([...prev, id]));
      clearFreshTimerStart(id);
      setShowOverlayForId(prev => (prev === id ? null : prev));
    };
    window.addEventListener(TIMER_AUTO_STOPPED_EVENT, onAutoStopped);
    return () => window.removeEventListener(TIMER_AUTO_STOPPED_EVENT, onAutoStopped);
  }, [clearFreshTimerStart]);
  clearPauseStateRef.current = clearPauseState;

  // The floating timer lives WITHIN the timeline column, not the whole viewport
  // (the logged-in layout has a chat panel on the right). Bound dragging/snapping
  // to the timeline frame so "靠边" means the timeline's visible edges, never
  // stranded mid-screen or hidden behind the chat panel.
  const getTimelineBounds = useCallback(() => {
    const r = timelineFrameRef.current?.getBoundingClientRect();
    if (r && r.width > 0) return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    return { left: 0, right: window.innerWidth, top: 0, bottom: window.innerHeight };
  }, []);

  const clampTimerDock = useCallback((x: number, y: number) => {
    const rect = timerDockRef.current?.getBoundingClientRect();
    const width = rect?.width || 220;
    const height = rect?.height || 72;
    const margin = 10;
    const b = getTimelineBounds();
    return {
      x: Math.min(Math.max(b.left + margin, x), Math.max(b.left + margin, b.right - width - margin)),
      y: Math.min(Math.max(b.top + margin, y), Math.max(b.top + margin, b.bottom - height - margin)),
    };
  }, [getTimelineBounds]);

  const handleTimerDockPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const rect = timerDockRef.current?.getBoundingClientRect();
    if (!rect) return;
    timerDockDragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: rect.left,
      startY: rect.top,
      committed: false,
    };
    /* Defer setPointerCapture until committed — immediate capture steals the gesture and blocks FloatingTimer click */
  }, []);

  const handleTimerDockPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const drag = timerDockDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    if (!drag.committed) {
      if (Math.abs(dx) + Math.abs(dy) < TIMER_DOCK_DRAG_COMMIT_PX) return;
      drag.committed = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    }
    const next = clampTimerDock(drag.startX + dx, drag.startY + dy);
    setTimerDockPos(next);
  }, [clampTimerDock]);

  const handleTimerDockPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const drag = timerDockDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const committed = drag.committed;
    timerDockDragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
    if (committed) {
      suppressTimerClickRef.current = true;
      setTimerDockPos((current) => {
        if (!current) return current;
        // iOS-PiP-style: snap to the nearest horizontal edge so the pill never
        // strands awkwardly floating in the middle of the screen.
        const rect = timerDockRef.current?.getBoundingClientRect();
        const width = rect?.width || 220;
        const margin = 10;
        const b = getTimelineBounds();
        const centerX = current.x + width / 2;
        const snappedX = centerX < (b.left + b.right) / 2
          ? b.left + margin
          : Math.max(b.left + margin, b.right - width - margin);
        const snapped = clampTimerDock(snappedX, current.y);
        localStorage.setItem('plan-floating-timer-pos', JSON.stringify(snapped));
        return snapped;
      });
      window.setTimeout(() => {
        suppressTimerClickRef.current = false;
      }, 0);
    }
  }, [clampTimerDock, getTimelineBounds]);

  const handleTimerDockPointerCancel = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const drag = timerDockDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    timerDockDragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
  }, []);

  // After mount/reload, re-snap any saved dock position INTO the timeline's
  // bounds and onto its nearest edge. We retry on a few frames because the
  // timeline frame may not be measured yet on the first frame — without this
  // the bounds fall back to the full viewport and the pill wrongly snaps to the
  // far-left task panel.
  const didSnapOnMountRef = useRef(false);
  useEffect(() => {
    if (didSnapOnMountRef.current) return;
    if (!timerDockPos) return;

    let raf = 0;
    let attempts = 0;
    const trySnap = () => {
      const frame = timelineFrameRef.current?.getBoundingClientRect();
      // Wait until the timeline frame is actually laid out.
      if (!frame || frame.width < 50) {
        if (attempts++ < 30) { raf = requestAnimationFrame(trySnap); }
        return;
      }
      didSnapOnMountRef.current = true;
      setTimerDockPos((current) => {
        if (!current) return current;
        const dockRect = timerDockRef.current?.getBoundingClientRect();
        const width = dockRect?.width || 220;
        const margin = 10;
        // Always re-home to the RIGHT edge of the timeline on load, so a
        // previously dragged/stale position never strands the pill on the left.
        const snappedX = Math.max(frame.left + margin, frame.right - width - margin);
        const snapped = clampTimerDock(snappedX, current.y);
        if (snapped.x === current.x && snapped.y === current.y) return current;
        localStorage.setItem('plan-floating-timer-pos', JSON.stringify(snapped));
        return snapped;
      });
    };
    raf = requestAnimationFrame(trySnap);
    return () => cancelAnimationFrame(raf);
  }, [timerDockPos, clampTimerDock]);

  // Re-clamp a saved dock position back into view on window resize. Without
  // this, a position saved while the window was wider can leave the pills (and
  // their clipped timers) stranded off the right/bottom edge.
  useEffect(() => {
    if (!timerDockPos) return;
    const reclamp = () => {
      setTimerDockPos((current) => {
        if (!current) return current;
        const clamped = clampTimerDock(current.x, current.y);
        if (clamped.x === current.x && clamped.y === current.y) return current;
        return clamped;
      });
    };
    reclamp();
    window.addEventListener('resize', reclamp);
    // Also re-clamp when the dock's own size changes (e.g. a longer task title
    // makes the pill wider), so growth never pushes it off the right edge.
    const dockEl = timerDockRef.current;
    let ro: ResizeObserver | undefined;
    if (dockEl && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => reclamp());
      ro.observe(dockEl);
    }
    return () => {
      window.removeEventListener('resize', reclamp);
      ro?.disconnect();
    };
  }, [timerDockPos, clampTimerDock]);

  const withFreshTimerStart = useCallback((todo: Todo) => {
    const timerStartedAt = freshTimerStarts[todo.id];
    return timerStartedAt ? { ...todo, timer_started_at: timerStartedAt } : todo;
  }, [freshTimerStarts]);
  withFreshTimerStartRef.current = withFreshTimerStart;

  const handlePauseStateChange = useCallback((todoId: string, pauseState: { pausedAt: number | null; totalPausedMs: number }) => {
    if (pauseState.pausedAt === null && pauseState.totalPausedMs === 0) {
      pauseStatesRef.current.delete(todoId);
    } else {
      pauseStatesRef.current.set(todoId, pauseState);
    }
    savePauseStatesToStorage();
    setPausedTimers(prev => {
      const next = new Set(prev);
      if (pauseState.pausedAt !== null) next.add(todoId);
      else next.delete(todoId);
      return next;
    });
    setPauseStateVersion(v => v + 1);
  }, [savePauseStatesToStorage]);

  const [resetPromptTodoId, setResetPromptTodoId] = useState<string | null>(null);

  const handleStartFocus = (todo: Todo) => {
    if (startFocusInFlightRef.current.has(todo.id)) return;
    startFocusInFlightRef.current.add(todo.id);
    try {
      // If already actively timing (started but not ended), check if it's a scheduled task
      if (todo.timer_started_at && !todo.timer_ended_at) {
        // Check if this was a pre-scheduled timer (started time is in the past, more than 30s ago)
        const startedAt = new Date(todo.timer_started_at).getTime();
        const diff = Date.now() - startedAt;
        if (diff > 30000) {
          // Show reset/resume prompt
          setResetPromptTodoId(todo.id);
          return;
        }
        setShowOverlayForId(todo.id);
        return;
      }
      // Start a fresh timer from now, keep plan fields intact
      const startISO = new Date().toISOString();
      clearPauseState(todo.id);
      setFreshTimerStarts(prev => ({ ...prev, [todo.id]: startISO }));
      const hasAnotherActiveTimer =
        activeTimerTodos.some(t => t.id !== todo.id) ||
        (showOverlayForId !== null && showOverlayForId !== todo.id);
      // Sheet layout: starting only lights the row and shows the pill; nothing covers the page.
      if (!hasAnotherActiveTimer && timerOpensOnStart(timerLayout)) {
        setOverlayStep('running');
        setShowOverlayForId(todo.id);
      }
      updateTodo(todo.id, { timer_started_at: startISO, timer_ended_at: null });
      window.dispatchEvent(new Event('eol-timer-started'));
      if (!isDemo) trackEvent('timer_started', { source: 'focus' });
    } finally {
      setTimeout(() => startFocusInFlightRef.current.delete(todo.id), 400);
    }
  };

  const reopenTodoFromDone = useCallback(async (todo: Todo) => {
    if (!todo.is_completed) return todo;
    const reopenProgress = Math.min(99, Math.max(0, todo.progress || 0));
    await updateTodo(todo.id, {
      is_completed: false,
      progress: reopenProgress,
    });

    if (todo.parent_due_id) {
      await supabase
        .from('todos')
        .update({ progress: reopenProgress, is_completed: false })
        .eq('id', todo.parent_due_id);
    }

    return {
      ...todo,
      is_completed: false,
      progress: reopenProgress,
    };
  }, [updateTodo]);

  const handleResetTimer = (todoId: string) => {
    const startISO = new Date().toISOString();
    clearPauseState(todoId);
    setFreshTimerStarts(prev => ({ ...prev, [todoId]: startISO }));
    updateTodo(todoId, { timer_started_at: startISO, timer_ended_at: null, timer_seconds: 0 });
    window.dispatchEvent(new Event('eol-timer-started'));
    if (!isDemo) trackEvent('timer_started', { source: 'reset' });
    setResetPromptTodoId(null);
    setShowOverlayForId(todoId);
  };

  const handleResumeTimer = (todoId: string) => {
    setResetPromptTodoId(null);
    setShowOverlayForId(todoId);
  };




  const handleToggleWithProgress = async (todo: Todo) => {
    const next = todo.is_completed ? 0 : 100;
    const willComplete = !todo.is_completed;
    const previousSnapshot = createTodoDoneUndoSnapshot(todo);
    const updates: Partial<Todo> = { progress: next, is_completed: willComplete };

    if (willComplete && isActivelyRunningTodo(todo)) {
      // Running task completed from the checkbox: record the session (the
      // hook also syncs a due-date parent and clears the pause store entry).
      clearFreshTimerStart(todo.id);
      setPausedTimers(prev => {
        const n = new Set(prev);
        n.delete(todo.id);
        return n;
      });
      setShowOverlayForId(prev => prev === todo.id ? null : prev);
      await stopFocus('complete', withFreshTimerStart(todo), { workingSec: getCurrentSessionElapsed(todo), progress: 100 });
      showDoneUndo({ todo, previous: previousSnapshot });
      return;
    }

    if (willComplete && todo.timer_started_at && !todo.timer_ended_at) {
      updates.timer_ended_at = new Date().toISOString();
      updates.timer_seconds = getElapsed(todo);
      clearFreshTimerStart(todo.id);
      setPausedTimers(prev => {
        const n = new Set(prev);
        n.delete(todo.id);
        return n;
      });
      setShowOverlayForId(prev => prev === todo.id ? null : prev);
    } else if (willComplete && todo.plan_started_at && !todo.timer_started_at) {
      const endedAt = todo.plan_ended_at ?? new Date().toISOString();
      updates.timer_started_at = todo.plan_started_at;
      updates.timer_ended_at = endedAt;
      updates.timer_seconds = Math.max(0, Math.floor(
        (new Date(endedAt).getTime() - new Date(todo.plan_started_at).getTime()) / 1000
      ));
    } else if (willComplete && !todo.timer_started_at && !todo.plan_started_at) {
      Object.assign(updates, getAutoDoneTimerUpdates(todo));
    }

    await updateTodo(todo.id, updates);
    if (todo.parent_due_id) {
      await supabase.from('todos').update({ progress: next, is_completed: next >= 100 }).eq('id', todo.parent_due_id);
    }

    if (willComplete) {
      showDoneUndo({
        todo,
        previous: previousSnapshot,
      });
    }
  };

  const handleAdd = async (startTimer = false) => {
    if (isAddingQuick || !newTitle.trim()) return;
    const typedWhen = quickTask;
    const plainTitle = autocorrectTitle(typedWhen ? typedWhen.title : newTitle.trim(), vocabulary);
    const emoji = selectedEmoji;
    setNewTitle(''); setSelectedEmoji(null); setIsAddingQuick(true);
    setPlusMenuOpen(false); // collapse the time-slot/options menu on submit
    try {
      const title = emoji ? `${emoji} ${plainTitle}` : plainTitle;
      const wasRecurring = recurringUntilDone;
      const whenPlan = typedWhen ? quickTaskPlan(typedWhen, todayStr) : null;
      const newTodo = await addTodo(title, effectiveQuickSegment, undefined, { isRecurring: wasRecurring, ...whenPlan });
      if (newTodo && typedWhen?.date && typedWhen.date !== todayStr) {
        // Filed on another day, so it won't appear in this list: say where it went.
        toast(lang === 'zh'
          ? `已加到 ${describeQuickTaskWhen(typedWhen, todayStr, anchoredToday(isDemo), 'zh')}`
          : `Added to ${describeQuickTaskWhen(typedWhen, todayStr, anchoredToday(isDemo), 'en')}`);
      }
      if (newTodo && reminderConfig.enabled) {
        await addReminder(title, reminderConfig.intervalDays, `Task reminder (${todayStr})`, reminderConfig.type);
      }
      if (wasRecurring) {
        setRecurringUntilDone(false);
        if (newTodo) {
          toast(tLang('plan.repeatDailyOn'));
        }
      }
      if (startTimer && newTodo) {
        const startISO = new Date().toISOString();
        setFreshTimerStarts(prev => ({ ...prev, [newTodo.id]: startISO }));
        await updateTodo(newTodo.id, { timer_started_at: startISO });
        if (!isDemo) trackEvent('timer_started', { source: 'add_and_start' });
        if (activeTimerTodos.length === 0 && showOverlayForId === null && timerOpensOnStart(timerLayout)) {
          setOverlayStep('running');
          setShowOverlayForId(newTodo.id);
        }
      }
    } finally { setIsAddingQuick(false); }
  };

  const acceptSuggestion = (title: string) => {
    setNewTitle(title);
    setSuggestionsDismissed(true);
    requestAnimationFrame(() => {
      const el = taskInputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(title.length, title.length);
    });
  };

  const toggleSegment = (id: string) => {
    setCollapsedSegments(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const [dragTodoId, setDragTodoId] = useState<string | null>(null);

  useEffect(() => {
    const updateTaskInputDock = () => {
      if (dockMeasureBlocked()) return;
      if (!taskColumnRef.current || !showListPane) {
        setTaskInputDock(null);
        return;
      }
      const rect = taskColumnRef.current.getBoundingClientRect();
      if (rect.width < 40) {
        setTaskInputDock(null);
        return;
      }
      setTaskInputDock({
        left: rect.left + 8,
        width: Math.max(240, rect.width - 16),
      });
    };

    updateTaskInputDock();

    const resizeObserver = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => updateTaskInputDock())
      : null;
    if (resizeObserver && taskColumnRef.current) resizeObserver.observe(taskColumnRef.current);

    const unsubscribe = subscribeDockMeasure(updateTaskInputDock);

    return () => {
      resizeObserver?.disconnect();
      unsubscribe();
    };
  }, [showListPane]);

  useEffect(() => {
    const updateRecapDock = () => {
      if (dockMeasureBlocked()) return;
      if (!timelineFrameRef.current || !showTimelinePane) {
        setRecapDock(null);
        return;
      }
      const rect = timelineFrameRef.current.getBoundingClientRect();
      if (rect.width < 40) {
        setRecapDock(null);
        return;
      }
      const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 0;
      setRecapDock({
        right: Math.max(18, viewportWidth - rect.right + 18),
        // Clear home indicator; bottom nav no longer occupies this strip.
        bottom: window.innerWidth < 768
          ? Math.max(22, 16)
          : 22,
      });
    };

    updateRecapDock();

    const resizeObserver = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => updateRecapDock())
      : null;
    if (resizeObserver && timelineFrameRef.current) resizeObserver.observe(timelineFrameRef.current);

    const unsubscribe = subscribeDockMeasure(updateRecapDock);

    return () => {
      resizeObserver?.disconnect();
      unsubscribe();
    };
  }, [showTimelinePane]);

  const handleDragOver = (e: React.DragEvent) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; };
  const applyOrderUpdates = (updates: ReturnType<typeof buildTodoOrderUpdates>) => {
    void (async () => {
      // Keep writes ordered so every optimistic patch sees the result of the
      // previous one. Each patch contains ordering fields only.
      for (const update of updates) await updateTodo(update.id, update.updates);
    })();
  };
  /** Moves a task into a section, at `index` there or at its end. Drag (mouse and touch) and the task menu all land here. */
  const moveTodoToSegment = (todoId: string, segmentId: Todo['time_segment'], index?: number) => {
    if (!mainListTodos.some(todo => todo.id === todoId)) return;
    const inSegment = mainListTodos.filter(todo => !todo.is_completed && todo.time_segment === segmentId).length;
    if (index === undefined) {
      // No drop position (task menu, a drop on the header): append by the saved
      // order, as before, so the importance order is never written back.
      applyOrderUpdates(buildTodoOrderUpdates(mainListTodos, todoId, inSegment, segmentId));
      return;
    }
    // A drop at a spot: index it in the order the user sees, then keep their order.
    applyOrderUpdates(buildTodoOrderUpdates(mainListTodos, todoId, index, segmentId, sectionCompare(segmentId)));
    markSectionManual(segmentId);
  };
  // The whole section (header, its rows and the gap around them) takes a drop and lights up while hovered.
  const handleSegmentDragOver = (e: React.DragEvent<HTMLElement>) => { handleDragOver(e); markDropZone(e.currentTarget); };
  const handleDrop = (segmentId: string, dropIndex?: number) => (e: React.DragEvent) => {
    e.preventDefault();
    markDropZone(null);
    const droppedTodoId = e.dataTransfer.getData('text/plain') || dragTodoId;
    if (!droppedTodoId) return;
    moveTodoToSegment(droppedTodoId, segmentId as Todo['time_segment'], dropIndex);
    setDragTodoId(null);
  };
  // Mouse drags: scroll the list near its edges (Evening up to an off-screen Morning) and clear the highlight on drop.
  useMouseTaskDragAssist(dragTodoId != null, () => taskColumnRef.current?.querySelector('[data-drop-segment],[data-drop-flat]') ?? null);

  // A finger cannot start the rows' HTML5 drag, so touch lifts a row after a hold
  // (useTouchTaskDrag) and lands here; same ordering rules as the drops above.
  useTouchTaskDrag(showListPane, (todoId, target) => {
    if (!mainListTodos.some(todo => todo.id === todoId)) return;
    const open = mainListTodos.filter(todo => !todo.is_completed);
    if (target.segment) {
      moveTodoToSegment(todoId, target.segment as Todo['time_segment'], target.index);
    } else if (target.index === undefined) {
      applyOrderUpdates(buildTodoOrderUpdates(mainListTodos, todoId, open.length));
    } else {
      applyOrderUpdates(buildTodoOrderUpdates(mainListTodos, todoId, target.index, undefined, sectionCompare('all')));
      markSectionManual('all');
    }
  });

  const handleFlatDrop = (dropIndex: number) => (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const droppedTodoId = e.dataTransfer.getData('text/plain') || dragTodoId;
    if (!droppedTodoId || !mainListTodos.some(todo => todo.id === droppedTodoId)) {
      setDragTodoId(null);
      return;
    }
    applyOrderUpdates(buildTodoOrderUpdates(mainListTodos, droppedTodoId, dropIndex, undefined, sectionCompare('all')));
    markSectionManual('all');
    setDragTodoId(null);
  };

  // Handle dropping a todo from the list onto the timeline
  const handleDropOnTimeline = useCallback((todoId: string, startMin: number) => {
    const todo = todos.find(t => t.id === todoId) ?? pastDayOpenTodos.find(t => t.id === todoId);
    if (!todo) return;
    const targetDay = todayStr;
    const startH = Math.floor(startMin / 60);
    const startM = startMin % 60;
    const tag = todo.tags?.[0] || autoClassifyTag(todo.title) || '';
    const smartDur = ['admin','finance','shopping','travel'].includes(tag) ? 15
      : ['life'].includes(tag) ? 20
      : ['social'].includes(tag) ? 30
      : ['health'].includes(tag) ? 45
      : ['study','work','event'].includes(tag) ? 60
      : 30;
    const endMin = startMin + smartDur;
    const endH = Math.floor(endMin / 60);
    const endM = endMin % 60;
    const startISO = new Date(`${targetDay}T${String(startH).padStart(2, '0')}:${String(startM).padStart(2, '0')}:00`).toISOString();
    const endISO = new Date(`${targetDay}T${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}:00`).toISOString();
    // Dropping onto an already-elapsed slot = "I already did this" → log actual + done.
    const now = new Date();
    const todayKey = format(now, 'yyyy-MM-dd');
    const nowMin = now.getHours() * 60 + now.getMinutes();
    if (isElapsedSlot({
      viewingDate: targetDay,
      today: todayKey,
      boundaryMin: startMin,
      nowMin,
      strict: true,
    })) {
      void updateTodo(todoId, timelineDropPatch({
        startISO, endISO, durationSec: smartDur * 60, slotHasPassed: true,
        timerRunning: isActivelyRunningTodo(todo),
      }));
      return;
    }
    // Future / plan slot: only set planned time.
    void updateTodo(todoId, {
      plan_started_at: startISO,
      plan_ended_at: endISO,
    });
  }, [todos, pastDayOpenTodos, todayStr, updateTodo]);

  // Carried-over unfinished tasks from prior days now live directly in the
  // main task list (the user wants them mixed in, not tucked in a separate
  // collapsed section). mergeCarriedTodos collapses same-title copies to a
  // single row so a task left unfinished across several days doesn't show up as
  // two or three "ghosts". See src/lib/carryTodos.ts for the dedupe rules.
  const mainListTodos = useMemo(
    () => mergeCarriedTodos(todos, pastDayOpenTodos),
    [todos, pastDayOpenTodos]
  );

  // Inside each section, deep or work tasks come first and shallow ones last
  // (owner, 2027-01-02), stable on the saved order within each group. Display
  // only: nothing is written back. A section the user dragged a task into
  // keeps their own order from then on (this device, this day).
  const importanceById = useMemo(() => new Map(mainListTodos.map(t => [t.id, todoImportance(
    getPlanWorkType({ entity: 'todo', id: t.id, title: t.title, tags: t.tags }),
    (t.tags?.[0] || autoClassifyTag(t.title))?.toLowerCase(),
  )])), [mainListTodos, getPlanWorkType]);
  const [manualOrderSections, setManualOrderSections] = useState(readManualOrderSections);
  /** The order a section is drawn in; `'all'` is the flat list. */
  const sectionCompare = (section: string) => manualOrderSections.has(manualOrderKey(todayStr, section))
    ? compareTodoListOrder
    : compareTodoImportance(t => importanceById.get(t.id) ?? 1);
  const markSectionManual = (section: string) =>
    setManualOrderSections(markManualOrderSection(manualOrderKey(todayStr, section)));

  // A task left in "Anytime" that already has a planned time belongs to the
  // part of the day that time falls in (Gym planned 18:07 → Evening). A segment
  // the user picked on purpose (or dragged into) is never overridden.
  const listSegmentOf = (t: Todo): Todo['time_segment'] => {
    if ((!t.time_segment || t.time_segment === 'anytime') && t.plan_started_at) {
      const planned = new Date(t.plan_started_at);
      if (!Number.isNaN(planned.getTime())) return getTimeSegmentForHour(planned.getHours());
    }
    return t.time_segment;
  };
  // Re-render once the last just-ticked task's linger runs out, so it moves to Done.
  const [, setLingerTick] = useState(0);
  const lingers = (t: { id: string; is_completed: boolean }) => t.is_completed && lingerLeft(t.id) > 0;
  useEffect(() => {
    const left = Math.max(0, ...todos.filter(t => t.is_completed).map(t => lingerLeft(t.id)));
    if (left <= 0) return;
    const timer = setTimeout(() => {
      setLingerTick(n => n + 1);
      // The ticked task moves into Done: open the group so it is seen arriving, not vanishing.
      setArchiveCollapsed(false);
    }, left + 20);
    return () => clearTimeout(timer);
  }, [todos]);
  const grouped = TIME_SEGMENTS.map(seg => {
    const segTodos = mainListTodos.filter(t => listSegmentOf(t) === seg.id && (!t.is_completed || lingers(t)));
    segTodos.sort(sectionCompare(seg.id));
    return { ...seg, todos: segTodos };
  });

  const archivedTodos = useMemo(() => {
    const done = todos.filter(t => t.is_completed);
    done.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return done;
  }, [todos]);
  // A just-ticked task is still drawing its tick and strike in the open list; it joins Done afterwards.
  const doneTodos = archivedTodos.filter(t => !lingers(t));
  const captureMoments = useMemo(() => {
    return [...dateMoments]
      .filter(moment => moment.tags?.includes(CAPTURE_NOTE_TAG))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [dateMoments]);
  const latestCaptureMoments = captureMoments.slice(0, 3);

  // Record a just-ended STEP timer session as a focus-session moment tagged to
  // the parent todo. This is what makes finished step work persist on the
  // timeline: the moment flows through the existing moments → buildPlanBlocks
  // pipeline and renders as a truthfully-positioned segment, grouped with the
  // parent (and its other step sessions) via `todo-session:<parentId>`.
  const logStepSessionMoment = useCallback(async (
    step: TodoStep,
    session: { startISO: string; endISO: string; seconds: number },
  ) => {
    if (!onAddMoment || session.seconds <= 0) return;
    const parentId = step.parent_due_id;
    const parent = todos.find(t => t.id === parentId)
      ?? (prevDayTodos || []).find(t => t.id === parentId);
    const startMs = new Date(session.startISO).getTime();
    const sessionDate = Number.isFinite(startMs)
      ? format(new Date(startMs), 'yyyy-MM-dd')
      : undefined;
    await onAddMoment({
      ...(sessionDate ? { date: sessionDate } : {}),
      text: step.title,
      emoji: extractLeadingEmoji(step.title) || extractLeadingEmoji(parent?.title || ''),
      photos: [],
      // `focus-session` + `todo-session:<parentId>` make it render and group
      // exactly like the parent's own focus sessions; `step-session` marks its
      // origin for any future step-specific handling. Parent tags carry color.
      tags: ['focus-session', 'step-session', `todo-session:${parentId}`, ...(parent?.tags || [])],
      timer_started_at: session.startISO,
      timer_ended_at: session.endISO,
      timer_seconds: session.seconds,
    });
  }, [onAddMoment, todos, prevDayTodos]);

  // Find a step (and confirm it's currently running) from the parent map.
  const findRunningStep = useCallback((stepId: string): TodoStep | null => {
    for (const steps of Object.values(stepsByParent)) {
      const s = steps.find(x => x.id === stepId);
      if (s) return s.timer_started_at ? s : null;
    }
    return null;
  }, [stepsByParent]);

  // Wrapped step handlers: capture the session window BEFORE the raw call folds
  // elapsed into timer_seconds and clears timer_started_at (which loses "when").
  const stopStepTimer = useCallback(async (stepId: string) => {
    const running = findRunningStep(stepId);
    const session = running ? computeStepSession(running, Date.now()) : null;
    await rawStopStepTimer(stepId);
    if (running && session) await logStepSessionMoment(running, session);
  }, [findRunningStep, rawStopStepTimer, logStepSessionMoment]);

  const toggleStep = useCallback(async (stepId: string, completed: boolean) => {
    // Completing a running step stops its timer too — capture that final session.
    const running = completed ? findRunningStep(stepId) : null;
    const session = running ? computeStepSession(running, Date.now()) : null;
    await rawToggleStep(stepId, completed);
    if (running && session) await logStepSessionMoment(running, session);
  }, [findRunningStep, rawToggleStep, logStepSessionMoment]);

  const getCaptureTypeLabel = useCallback((moment: Moment) => {
    const value = moment.tags?.find(tag => tag !== CAPTURE_NOTE_TAG && !tag.startsWith('mood:'));
    return value ? value.charAt(0).toUpperCase() + value.slice(1) : null;
  }, []);
  const getCaptureMoodLabel = useCallback((moment: Moment) => {
    const value = moment.tags?.find(tag => tag.startsWith('mood:'))?.replace('mood:', '');
    return value ? value.charAt(0).toUpperCase() + value.slice(1) : null;
  }, []);

  // Unscheduled tasks = tasks without a time set on the timeline
  const unscheduledTodos = useMemo(() => todos.filter(t => !t.plan_started_at && !t.is_completed), [todos]);
  const scheduledCount = useMemo(() => todos.filter(t => t.plan_started_at || t.is_completed).length, [todos]);
  const activeTimerIdSet = useMemo(() => new Set(activeTimerTodos.map(t => t.id)), [activeTimerTodos]);
  const getTimerElapsedForId = useCallback((id: string) => {
    const todo = todos.find(t => t.id === id)
      ?? pastDayOpenTodos.find(t => t.id === id)
      ?? (prevDayTodos || []).find(t => t.id === id);
    return todo ? getCurrentSessionElapsedRef.current(todo) : 0;
  }, [todos, pastDayOpenTodos, prevDayTodos]);

  // ── Timeline inputs: reflect a running STEP as an "ongoing" block ────────
  // A task with a running step (but no own timer) should read as in-progress
  // on the timeline, not a dashed plan outline. We synthesize a timer from the
  // step's start so the existing actual/live/running machinery lights it up —
  // no changes needed in buildPlanBlocks or the primitives. These inputs are
  // used ONLY by the timeline; the task list and FloatingTimer keep using the
  // real timer fields, so no phantom floating timer appears for the parent.
  const timelineTodos = useMemo(() => {
    // Viewing the real today: include unfinished tasks from earlier days.
    // A plan slot that still sits on that earlier day is not "scheduled today"
    // — presentCarryOnTimeline clears it on this copy only so the task shows
    // up as open work. The stored date and plan times stay where they were.
    const viewingRealToday = todayStr === format(new Date(), 'yyyy-MM-dd');
    const base = viewingRealToday ? presentCarryOnTimeline(mainListTodos, todayStr) : todos;
    if (runningStepByParent.size === 0) return base;
    return base.map(t => {
      const startedAt = runningStepByParent.get(t.id);
      if (startedAt && !isActivelyRunningTodo(t)) {
        return { ...t, timer_started_at: startedAt, timer_ended_at: null };
      }
      return t;
    });
  }, [todos, mainListTodos, todayStr, runningStepByParent]);
  const timelineActiveTimerIds = useMemo(() => {
    if (runningStepByParent.size === 0) return activeTimerIdSet;
    const set = new Set(activeTimerIdSet);
    for (const pid of runningStepByParent.keys()) set.add(pid);
    return set;
  }, [activeTimerIdSet, runningStepByParent]);
  const getTimelineTimerElapsed = useCallback((id: string) => {
    const startedAt = runningStepByParent.get(id);
    const todo = todos.find(t => t.id === id);
    if (startedAt && todo && !isActivelyRunningTodo(todo)) {
      return Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000));
    }
    return getTimerElapsedForId(id);
  }, [runningStepByParent, todos, getTimerElapsedForId]);
  // A paused timer's block stops at the moment the pause began. The pause store
  // is read on each call (pauseStateVersion re-renders on every change).
  const getTimelineTimerWorkEndMs = useCallback((id: string) => {
    const now = Date.now();
    const todo = todos.find(t => t.id === id);
    if (runningStepByParent.has(id) && todo && !isActivelyRunningTodo(todo)) return now;
    const anyDay = todo ?? pastDayOpenTodos.find(t => t.id === id) ?? (prevDayTodos || []).find(t => t.id === id);
    const startedAtISO = freshTimerStarts[id] ?? anyDay?.timer_started_at;
    const startMs = startedAtISO ? new Date(startedAtISO).getTime() : NaN;
    if (!Number.isFinite(startMs)) return now;
    return workEndMs(pauseStatesRef.current.get(id), startMs, now);
  }, [runningStepByParent, todos, pastDayOpenTodos, prevDayTodos, freshTimerStarts]);

  // Currently-running step timers, surfaced as LIVE step sub-segments on the
  // timeline. A step's durable `step-session` moment is only written when it
  // STOPS, so without this a running step is invisible on the timeline until
  // then — and if the parent already shows a block (its own timer or plan),
  // starting a step looks like nothing happened. We synthesize a transient
  // step-session moment per running step (end = now) so it renders as a live
  // sub-segment inside the parent and grows every tick. Once the step stops,
  // its timer_started_at clears (dropping it here) and the real logged moment
  // takes over — no double render.
  const liveStepSessionMoments = useMemo<Moment[]>(() => {
    void tick; // recompute each second so the live segment grows
    if (runningStepByParent.size === 0) return [];
    const nowISO = new Date().toISOString();
    const out: Moment[] = [];
    for (const [pid, steps] of Object.entries(stepsByParent)) {
      const parent = todos.find(t => t.id === pid);
      if (!parent || parent.is_completed) continue;
      for (const s of steps) {
        if (!s.timer_started_at) continue;
        out.push({
          id: `live-step-${s.id}`,
          date: todayStr,
          text: s.title,
          emoji: extractLeadingEmoji(s.title) || extractLeadingEmoji(parent.title || ''),
          photos: [],
          tags: ['focus-session', 'step-session', `todo-session:${pid}`, ...(parent.tags || [])],
          createdAt: s.timer_started_at,
          timer_started_at: s.timer_started_at,
          timer_ended_at: nowISO,
          timer_seconds: null,
        });
      }
    }
    return out;
  }, [stepsByParent, todos, todayStr, runningStepByParent.size, tick]);

  const timelineMoments = useMemo(
    () => (liveStepSessionMoments.length > 0 ? [...dateMoments, ...liveStepSessionMoments] : dateMoments),
    [dateMoments, liveStepSessionMoments],
  );

  const overlayTodo = showOverlayForId
    ? (todos.find(t => t.id === showOverlayForId)
      ?? pastDayOpenTodos.find(t => t.id === showOverlayForId)
      ?? (prevDayTodos || []).find(t => t.id === showOverlayForId))
    : null;
  // The focus timer's ink: the tag's colour, else the work type's.
  const focusAccentFor = (t: Todo): string | undefined => {
    const inferredTag = t.tags?.[0] || autoClassifyTag(t.title);
    const tagColor = inferredTag ? TAG_CATEGORY_COLORS[inferredTag.toLowerCase()] : null;
    if (tagColor) return tagColor;
    const wt = getPlanWorkType({ entity: 'todo', id: t.id, title: t.title, tags: t.tags });
    return WORK_TYPE_META[wt]?.color || undefined;
  };
  const uploadCapturePhoto = useCallback(async (file: File): Promise<string | null> => {
    if (!user || file.size > MAX_PHOTO_PICK_BYTES) return null;
    const { uploadMomentPhotoObject } = await import('@/lib/momentPhotos');
    const ext = file.type.split('/')[1] || file.name.split('.').pop() || 'jpg';
    return uploadMomentPhotoObject(user.id, file, file.type || `image/${ext}`, ext);
  }, [user]);

  const handleCaptureFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    for (const file of Array.from(files)) {
      const url = await uploadCapturePhoto(file);
      if (url) setCapturePhotos(prev => [...prev, url]);
    }
    if (captureFileInputRef.current) captureFileInputRef.current.value = '';
  }, [uploadCapturePhoto]);

  const addCaptureLinkPreview = useCallback(async (rawUrl: string) => {
    const url = normalizeUrl(rawUrl);
    if (!url) return false;
    const siteFallback = (() => {
      try { return new URL(url).hostname.replace(/^www\./, ''); }
      catch { return url; }
    })();
    let shouldFetch = false;
    setCaptureLinks(prev => {
      if (prev.some(l => l.url === url)) return prev;
      shouldFetch = true;
      return [...prev, { url, siteName: siteFallback, title: siteFallback }];
    });
    if (!shouldFetch) return true;
    setIsResolvingCaptureLink(true);
    try {
      const { data, error } = await supabase.functions.invoke('link-preview', { body: { url } });
      if (error) return true;
      const preview: MomentLinkPreview = {
        url,
        title: typeof data?.title === 'string' ? data.title : siteFallback,
        description: typeof data?.description === 'string' ? data.description : undefined,
        image: typeof data?.image === 'string' ? data.image : undefined,
        siteName: typeof data?.siteName === 'string' ? data.siteName : siteFallback,
      };
      setCaptureLinks(prev => prev.map(l => l.url === url ? { ...l, ...preview } : l));
      return true;
    } catch {
      return true;
    } finally {
      setIsResolvingCaptureLink(false);
    }
  }, []);

  const handleSaveCapture = useCallback(async () => {
    const text = captureDraft.trim();
    if (!text || !onAddMoment || isSavingCapture) return;

    setIsSavingCapture(true);
    const detectedType = autoDetectCaptureType(text);
    try {
      await onAddMoment({
        text,
        photos: capturePhotos,
        links: captureLinks.length > 0 ? captureLinks : undefined,
        emoji: captureMood ? CAPTURE_MOOD_EMOJIS[captureMood] : undefined,
        location: captureLocation ?? undefined,
        tags: [
          CAPTURE_NOTE_TAG,
          ...(detectedType ? [detectedType] : []),
          ...(captureMood ? [`mood:${captureMood}`] : []),
        ],
      });
      setCaptureDraft('');
      setCaptureMood(null);
      setCapturePhotos([]);
      setCaptureLinks([]);
      setCaptureLocation(null);
      setCaptureLocationAutoFilled(false);
      setShowMoodDrawer(false);
      localStorage.removeItem(captureDraftStorageKey);
      setCaptureSheetOpen(false);
    } finally {
      setIsSavingCapture(false);
    }
  }, [captureDraft, captureMood, capturePhotos, captureLinks, captureLocation, captureDraftStorageKey, isSavingCapture, onAddMoment]);

  // "To Notes": a stray thought mid-task goes to the "Later" note, not the todo
  // list (todos carry forward and would clutter it). The user stays on the task.
  const parkTypedThought = useCallback(async () => {
    const text = newTitle.trim();
    setOptionsRowOpen(false);
    if (!text) { taskInputRef.current?.focus(); return; }
    setNewTitle('');
    const authOpts = { userId: user?.id, isDemo };
    try {
      const parked = await parkThought(text, { ...authOpts, lang: lang === 'zh' ? 'zh' : 'en' });
      if (!parked) return;
      showUndoToast({
        description: lang === 'zh' ? '已记到笔记' : 'Saved to Notes',
        undoLabel: lang === 'zh' ? '撤销' : 'Undo',
        onUndo: () => { void unparkThought(parked, authOpts).then(() => setNewTitle(prev => prev || text)); },
      });
    } catch (error) {
      console.error('Failed to save the thought to Notes:', error);
      setNewTitle(prev => prev || text);
      toast.error(lang === 'zh' ? '没记上，再试一次' : "Couldn't save it. Try again.");
    }
  }, [newTitle, user?.id, isDemo, lang]);

  // The Tasks "+" row. A task has no photo or place of its own, so Photo and Place
  // log a Recap moment through the existing capture sheet (it auto-fills the
  // place); Reminder opens the existing options menu (time slot, reminders, repeat).
  // To Notes parks the typed line (above).
  const taskComposerOptions: ComposerOption[] = [
    ...(onAddMoment ? [
      { id: 'photo' as const, label: lang === 'zh' ? '照片' : 'Photo', onSelect: () => { setOptionsRowOpen(false); setCaptureSheetOpen(true); captureFileInputRef.current?.click(); } },
      { id: 'place' as const, label: lang === 'zh' ? '位置' : 'Place', onSelect: () => { setOptionsRowOpen(false); setCaptureSheetOpen(true); } },
    ] : []),
    { id: 'reminder' as const, label: lang === 'zh' ? '提醒' : 'Reminder', active: reminderConfig.enabled || recurringUntilDone, onSelect: () => { setOptionsRowOpen(false); setPlusMenuOpen(true); } },
    { id: 'note' as const, label: lang === 'zh' ? '记到笔记' : 'To Notes', onSelect: () => { void parkTypedThought(); } },
  ];

  const resetPromptTodo = resetPromptTodoId ? (todos.find(t => t.id === resetPromptTodoId) ?? pastDayOpenTodos.find(t => t.id === resetPromptTodoId)) : null;
  const timerDockVisible = !captureSheetOpen && !overlayOpen && !pillCovered && (activeTimerTodos.filter(t => t.id !== showOverlayForId).length > 0 || runningSteps.length > 0);
  // Task list and timeline keep the pill's height free at the bottom (pm-05).
  useTimerPillReserve(timerDockRef, timerDockVisible);

  return (
    <>
      {/* Reset/Resume prompt */}
      {resetPromptTodo && (
        <div className="fixed inset-0 z-[80] bg-background/90 backdrop-blur-sm flex items-center justify-center animate-fade-in" onClick={() => setResetPromptTodoId(null)}>
          <div className="w-[300px] bg-card border border-border rounded-2xl p-6 space-y-4 shadow-xl text-center" onClick={e => e.stopPropagation()}>
            <p className="text-sm font-medium text-foreground">{resetPromptTodo.title}</p>
            <p className="text-xs text-muted-foreground">
              {tLang('plan.timerStartedAt') || 'Timer started at'} {format(new Date(resetPromptTodo.timer_started_at!), 'HH:mm')}
            </p>
            <div className="flex flex-col gap-2 pt-2">
              <button
                onClick={() => handleResumeTimer(resetPromptTodoId!)}
                className="w-full py-2.5 rounded-xl bg-primary/10 text-primary text-sm font-medium hover:bg-primary/20 transition-colors"
              >
                {tLang('plan.resumeTimer') || 'Resume (keep original start)'}
              </button>
              <button
                onClick={() => handleResetTimer(resetPromptTodoId!)}
                className="w-full py-2.5 rounded-xl bg-secondary text-foreground text-sm font-medium hover:bg-secondary/80 transition-colors"
              >
                {tLang('plan.resetTimer') || 'Reset Timer (start from now)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {overlayTodo && (
        <FocusTimerOverlay
          key={overlayTodo.id}
          todo={withFreshTimerStart(overlayTodo)}
          pauseState={pauseStatesRef.current.get(overlayTodo.id)}
          onPauseStateChange={(pauseState) => handlePauseStateChange(overlayTodo.id, pauseState)}
          onMinimize={() => setShowOverlayForId(null)}
          layout={timerLayout}
          initialStep={overlayStep}
          accentColor={focusAccentFor(overlayTodo)}
          onComplete={async (workingSec, progress, note) => {
            const snap = withFreshTimerStart(overlayTodo);
            const previousSnapshot = createTodoDoneUndoSnapshot(snap);
            setPendingStopIds(prev => new Set([...prev, snap.id]));
            clearFreshTimerStart(snap.id);
            setShowOverlayForId(null);
            const r = await stopFocus('complete', snap, { workingSec, progress });
            await saveFocusNote({ note, title: snap.title, todoId: snap.id, existingNote: snap.note, result: r, editMoment: onEditMoment, updateTodo });
            if (r.completed && !r.detached) {
              showDoneUndo({
                todo: snap,
                previous: previousSnapshot,
              });
            }
          }}
          onSaveAndContinue={async (workingSec, progress, note) => {
            const snap = withFreshTimerStart(overlayTodo);
            // Close and remove from active timers immediately
            setPendingStopIds(prev => new Set([...prev, snap.id]));
            clearFreshTimerStart(snap.id);
            setShowOverlayForId(null);
            const r = await stopFocus('save_continue', snap, { workingSec, progress });
            await saveFocusNote({ note, title: snap.title, todoId: snap.id, existingNote: snap.note, result: r, editMoment: onEditMoment, updateTodo });
            if (timerLayout !== 'c' && r.saved && !r.stale) toast(focusSavedText(workingSec, lang, false));
          }}
          onFinishAt={async (workingSec, progress, completed, endedAtISO, note, startedAtISO) => {
            const snap = withFreshTimerStart(overlayTodo);
            const previousSnapshot = createTodoDoneUndoSnapshot(snap);
            setPendingStopIds(prev => new Set([...prev, snap.id]));
            clearFreshTimerStart(snap.id);
            setShowOverlayForId(null);
            const r = await stopFocus('finish_at', snap, { workingSec, progress, completed, endedAtISO, startedAtISO });
            await saveFocusNote({ note, title: snap.title, todoId: snap.id, existingNote: snap.note, result: r, editMoment: onEditMoment, updateTodo });
            if (timerLayout !== 'c' && r.saved && !r.stale && !r.completed) toast(focusSavedText(workingSec, lang, false));
            if (r.completed && !r.detached) {
              showDoneUndo({
                todo: snap,
                previous: previousSnapshot,
              });
            }
          }}
          onCancel={async () => {
            const snap = withFreshTimerStart(overlayTodo);
            clearFreshTimerStart(snap.id);
            setShowOverlayForId(null);
            await stopFocus('cancel', snap, { workingSec: 0 });
          }}
          onUpdateStartTime={async (newStartedAt) => {
            // A just-started timer reads its start from freshTimerStarts first;
            // move that too, or the stop guard would look for the old start.
            setFreshTimerStarts(prev => (prev[overlayTodo.id] ? { ...prev, [overlayTodo.id]: newStartedAt } : prev));
            await updateTodo(overlayTodo.id, { timer_started_at: newStartedAt });
          }}
          onUpdateEndTime={async (newEndedAt) => {
            await updateTodo(overlayTodo.id, { plan_ended_at: newEndedAt });
          }}
        />
      )}
      {timerDockVisible && (
        <div
          ref={timerDockRef}
          // Below sheets and dialogs (z-50), above the page; hidden while one is open.
          className="fixed z-[49] flex cursor-grab touch-none select-none flex-col items-end gap-2 active:cursor-grabbing"
          style={{
            pointerEvents: 'auto',
            ...(timerDockPos && !isMobile
              ? { left: timerDockPos.x, top: timerDockPos.y }
              : singlePane && taskInputDock && showListPane
                // Phone (and a narrow desktop window, where the list is full
                // width): stack the timer ABOVE the composer so they never share
                // the same bottom strip (that was covering the last tasks).
                ? {
                    left: taskInputDock.left,
                    width: taskInputDock.width,
                    bottom: 'calc(max(4.75rem, calc(4.25rem + env(safe-area-inset-bottom))) + var(--today-switcher-h, 0px))',
                    alignItems: 'flex-end',
                  }
                : {
                    right: recapDock ? recapDock.right : 8,
                    bottom: isMobile
                      ? 'calc(max(4.75rem, calc(4.25rem + env(safe-area-inset-bottom))) + var(--today-switcher-h, 0px))'
                      : (recapDock ? recapDock.bottom + 48 : 16),
                  }),
          }}
          onPointerDownCapture={isMobile ? undefined : handleTimerDockPointerDown}
          onPointerMove={isMobile ? undefined : handleTimerDockPointerMove}
          onPointerUp={isMobile ? undefined : handleTimerDockPointerUp}
          onPointerCancel={isMobile ? undefined : handleTimerDockPointerCancel}
          onClickCapture={(e) => {
            if (!suppressTimerClickRef.current) return;
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          {activeTimerTodos.filter(t => t.id !== showOverlayForId).map(t => (
            <FloatingTimer
              key={t.id}
              todo={withFreshTimerStart(t)}
              isPaused={pausedTimers.has(t.id)}
              pauseState={pauseStatesRef.current.get(t.id)}
              onClick={() => { scrollToTask(t.id); setOverlayStep('running'); setShowOverlayForId(t.id); }}
              onTogglePause={() => {
                handlePauseStateChange(t.id, togglePause(pauseStatesRef.current.get(t.id), Date.now()));
              }}
              onFinish={timerLayout === 'c' ? undefined : () => { setOverlayStep('finish'); setShowOverlayForId(t.id); }}
              // No accentColor: the pill takes the timer's one ink (`timerInkFor`), the same as on every other page.
            />
          ))}
          {runningSteps.map(rs => (
            <div key={rs.step.id} data-testid="step-timer-capsule" data-step-id={rs.step.id}>
              <FloatingTimer
                todo={rs.todo}
                isPaused={false}
                ariaLabel={rs.parentTitle ? `${rs.parentTitle} · ${rs.step.title}` : rs.step.title}
                pill
                // Tap = jump to the parent task; stopping stays on the step's own button.
                onClick={() => scrollToTask(rs.parentId)}
              />
            </div>
          ))}
        </div>
      )}

      {/* Main split layout — full-width single pane on mobile.
          Tasks|Timeline switcher lives in MobileNavChrome (top center). */}
      <div
        ref={splitRef}
        className={cn('flex gap-0', isMobile ? 'flex-col' : 'flex-row')}
        style={isMobile ? { minHeight: 'calc(100dvh - 220px)' } : { height: desktopSplitHeight }}
      >
        {/* Task list */}
        <div
          ref={taskColumnRef}
          className={cn(
            'flex min-h-0 flex-col pr-0.5',
            isMobile ? 'w-full border-r-0' : cn('flex-1', !singlePane && 'border-r border-border/20'),
            // Rows lay their meta beside the title only when the column is wide enough (see TodoItem).
            '[container-type:inline-size]',
            !showListPane && 'hidden',
          )}
          style={{ maxHeight: isMobile ? 'calc(100dvh - 220px)' : `calc(${desktopSplitHeight} - var(--plan-composer-room, 3.75rem))` }}
        >
          <div data-today-pane className="recap-paper flex-1 overflow-y-auto min-h-0">
          <div
            className={cn(
              'flex min-h-full flex-col px-2 space-y-1',
              // Phone: composer room. Desktop: the pane already ends above the composer
              // (--plan-composer-room), so only a little air. Both keep the timer pill's height while one shows (pm-05).
              isMobile
                ? 'pb-[max(10rem,var(--timer-pill-reserve,0px))]'
                : 'pb-[max(1.5rem,var(--timer-pill-reserve,0px))]',
            )}
          >
              {/* Upcoming is a page reached from here, not a nav row. With nothing due it is a quiet line, no link. */}
              <PlanUpcomingGlance
                items={upcoming}
                now={upcomingNow ?? new Date()}
                upcomingLabel={tLang('dues.upcoming')}
                onViewDues={onViewDues}
              />
              {/* First-run guide replaces the empty state for new accounts, so a
                  zero-data user never sees two competing onboarding blocks. */}
              {firstRunGuide && (
                <FirstRunChecklist
                  steps={firstRunGuide.steps}
                  lang={lang}
                  onAddTask={() => {
                    if (isMobile) writePlanMobilePane('list');
                    requestAnimationFrame(() => taskInputRef.current?.focus());
                  }}
                  onLogMoment={() => setCaptureSheetOpen(true)}
                  onSeeRecap={() => {
                    firstRunGuide.onDismiss();
                    onSwitchToRecap?.();
                  }}
                  onDismiss={firstRunGuide.onDismiss}
                />
              )}
              {/* Flat list mode */}
              {listMode === 'flat' ? (
                <div
                  className={cn('space-y-0.5 rounded-xl', DROP_OVER_CLS)}
                  data-drop-flat
                  onDragOver={handleDragOver}
                  onDrop={handleFlatDrop(mainListTodos.filter(todo => !todo.is_completed).length)}
                >
                  {[...mainListTodos].filter(t => !t.is_completed || lingers(t)).sort(sectionCompare('all')).map((todo, todoIdx) => (
                    <div
                      key={todo.id}
                      data-drop-index={todoIdx}
                      onDragOver={(event) => { event.preventDefault(); event.stopPropagation(); }}
                      onDrop={handleFlatDrop(todoIdx)}
                    >
                    <TodoItem
                      todo={todo}
                      onToggle={() => toggleComplete(todo.id)}
                      onToggleRecurring={(next) => handleToggleRecurring(todo.id, next)}
                      onDelete={() => deleteTodoWithUndo(todo.id)}
                      onUpdateTitle={(title) => updateTodo(todo.id, { title })}
                      onUpdateTime={(startTime, endTime) => {
                        const span = buildTimerSpanISO(startTime, endTime, { anchorISO: todo.timer_started_at, fallbackDateStr: todayStr });
                        if (!span) return;
                        updateTodo(todo.id, { timer_started_at: span.startISO, timer_ended_at: span.endISO, timer_seconds: span.seconds });
                      }}
                      onFocus={() => handleStartFocus(todo)}
                      isTiming={activeTimerTodos.some(t => t.id === todo.id)}
                      ongoingTaskId={ongoingTaskId}
                      timerElapsed={activeTimerTodos.some(t => t.id === todo.id) ? getElapsed(todo) : 0}
                      isPaused={pausedTimers.has(todo.id)}
                      onDragStart={(e) => {
                        setDragTodoId(todo.id);
                        e.dataTransfer.setData('text/plain', todo.id);
                        e.dataTransfer.setData('text/date', todo.date);
                        e.dataTransfer.effectAllowed = 'move';
                        window.dispatchEvent(new CustomEvent('plan-task-drag-start', {
                          detail: { taskId: todo.id, taskDate: todo.date }
                        }));
                      }}
                      onDragEnd={() => {
                        setDragTodoId(null);
                        window.dispatchEvent(new Event('plan-task-drag-end'));
                      }}
                      onToggleWithProgress={() => handleToggleWithProgress(todo)}
                      onUpdateProgress={(progress) => {
                        updateTodo(todo.id, { progress, is_completed: progress >= 100 });
                        if (todo.parent_due_id) {
                          supabase.from('todos').update({ progress, is_completed: progress >= 100 }).eq('id', todo.parent_due_id);
                        }
                      }}
                      steps={stepsByParent[todo.id] || []}
                      onAddStep={(title, options) => rawAddStep(todo.id, title, options)}
                      onToggleStep={toggleStep}
                      onDeleteStep={rawDeleteStep}
                      onStartStepTimer={rawStartStepTimer}
                      onStopStepTimer={stopStepTimer}
                      onUpdateStepPlanTime={(stepId, startTime, endTime) => {
                        if (!startTime && !endTime) { rawUpdateStepPlanTime(stepId, null, null); return; }
                        const span = buildTimerSpanISO(startTime, endTime, { fallbackDateStr: todayStr });
                        if (!span) return;
                        rawUpdateStepPlanTime(stepId, span.startISO, span.endISO);
                      }}
                      onUpdateStepTitle={rawUpdateStepTitle}
                      onUpdateStepLink={rawUpdateStepLink}
                      carriedFromDate={todo.date !== todayStr ? todo.date : undefined}
                    />
                    </div>
                  ))}
                </div>
              ) : (
                // Anytime / Morning / Afternoon / Evening read as separate groups (owner: gaps were too tight).
                // The gap is padding inside each section, not margin between them, so
                // there is no dead strip between sections where a drop does nothing.
                <div className="flex flex-col">
                {grouped.map((seg) => (
                  <div key={seg.id} data-drop-segment={seg.id}
                    className={cn('rounded-xl py-2 first:pt-0 last:pb-0', DROP_OVER_CLS)}
                    onDragOver={handleSegmentDragOver} onDrop={handleDrop(seg.id)}>
                    {/* Section header — matches reference style */}
                    <div className="flex items-center justify-between px-0.5 py-1">
                      <button
                        onClick={() => toggleSegment(seg.id)}
                        className="flex items-center gap-2 min-w-0"
                      >
                        <DoodlePhaseIcon phase={seg.id} className="text-muted-foreground/80" />
                        <span className="text-headline text-foreground/70">{tLang(`plan.seg.${seg.id}`)}</span>
                        {seg.todos.length > 0 && <span className="text-caption tabular-nums text-muted-foreground/55 font-normal">{seg.todos.length}</span>}
                        {collapsedSegments.has(seg.id)
                          ? <ChevronRight size={14} className="text-muted-foreground/55" />
                          : <ChevronDown size={14} className="text-muted-foreground/55" />}
                      </button>
                      <button
                        type="button"
                        // Don't steal focus: the open input's blur would close it and
                        // this click would then reopen it.
                        onMouseDown={(event) => event.preventDefault()}
                        onPointerDown={(event) => event.preventDefault()}
                        onClick={(event) => {
                          event.stopPropagation();
                          // Closing via + discards the draft; opening starts clean.
                          segmentSubmittedRef.current = addingSegment === seg.id;
                          setCollapsedSegments(prev => {
                            const next = new Set(prev);
                            next.delete(seg.id);
                            return next;
                          });
                          setAddingSegment(addingSegment === seg.id ? null : seg.id);
                          setSegmentNewTitle('');
                        }}
                        title={lang === 'zh' ? `添加到${tLang(`plan.seg.${seg.id}`)}` : `Add to ${seg.label}`}
                        aria-label={lang === 'zh' ? `添加到${tLang(`plan.seg.${seg.id}`)}` : `Add to ${seg.label}`}
                        className="-my-2 -mr-2 flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground/40 transition-colors hover:text-foreground md:my-0 md:mr-0 md:h-7 md:w-7"
                      >
                        <Plus size={14} />
                      </button>
                    </div>

                    {!collapsedSegments.has(seg.id) && (
                      <div>
                        {addingSegment === seg.id && (
                          // Same shape as a task row (empty box + text), so a new
                          // task looks like the next item in the list, not a form field.
                          <div className="mb-0.5 flex min-h-11 items-center gap-3 px-1.5">
                            <DoodleCheckbox round checked={false} size={17} className="m-px" />
                            <input autoFocus value={segmentNewTitle} onChange={e => setSegmentNewTitle(e.target.value)}
                              placeholder={lang === 'zh' ? '新任务' : 'New task'}
                              aria-label={lang === 'zh' ? `添加到${tLang(`plan.seg.${seg.id}`)}` : `Add to ${seg.label}`}
                              enterKeyHint="done"
                              onKeyDown={async e => {
                                if (isEnterSubmit(e) && segmentNewTitle.trim()) {
                                  segmentSubmittedRef.current = true;
                                  const title = segmentNewTitle.trim();
                                  setSegmentNewTitle(''); setAddingSegment(null);
                                  await addTodo(title, seg.id as Todo['time_segment']);
                                }
                                if (e.key === 'Escape') { segmentSubmittedRef.current = true; setSegmentNewTitle(''); setAddingSegment(null); }
                              }}
                              onBlur={async () => {
                                // Tapping away keeps what was typed (like iOS Reminders); empty just closes.
                                if (segmentSubmittedRef.current) { segmentSubmittedRef.current = false; return; }
                                const title = segmentNewTitle.trim();
                                if (title) await addTodo(title, seg.id as Todo['time_segment']);
                                setSegmentNewTitle('');
                                setAddingSegment(null);
                              }}
                              className="min-w-0 flex-1 bg-transparent font-serif text-subhead text-foreground placeholder:text-muted-foreground/50 focus:outline-none" />
                          </div>
                        )}
                        <div className="space-y-0.5">
                        {seg.todos.map((todo, todoIdx) => (
                          <div key={todo.id}
                            data-drop-index={todoIdx}
                            onDrop={(e) => { e.preventDefault(); e.stopPropagation(); handleDrop(seg.id, todoIdx)(e); }}>
                            <TodoItem
                              todo={todo}
                              onToggle={() => toggleComplete(todo.id)}
                              onToggleRecurring={(next) => handleToggleRecurring(todo.id, next)}
                              onDelete={() => deleteTodoWithUndo(todo.id)}
                              onUpdateTitle={(title) => updateTodo(todo.id, { title })}
                              onUpdateTime={(startTime, endTime) => {
                                const span = buildTimerSpanISO(startTime, endTime, { anchorISO: todo.timer_started_at, fallbackDateStr: todayStr });
                                if (!span) return;
                                updateTodo(todo.id, { timer_started_at: span.startISO, timer_ended_at: span.endISO, timer_seconds: span.seconds });
                              }}
                              onFocus={() => handleStartFocus(todo)}
                              isTiming={activeTimerTodos.some(t => t.id === todo.id)}
                              ongoingTaskId={ongoingTaskId}
                              timerElapsed={activeTimerTodos.some(t => t.id === todo.id) ? getElapsed(todo) : 0}
                              isPaused={pausedTimers.has(todo.id)}
                              onDragStart={(e) => {
                                  setDragTodoId(todo.id);
                                  e.dataTransfer.setData('text/plain', todo.id);
                                  e.dataTransfer.setData('text/date', todo.date);
                                  e.dataTransfer.effectAllowed = 'move';
                                  window.dispatchEvent(new CustomEvent('plan-task-drag-start', {
                                    detail: { taskId: todo.id, taskDate: todo.date }
                                  }));
                              }}
                              onDragEnd={() => {
                                setDragTodoId(null);
                                window.dispatchEvent(new Event('plan-task-drag-end'));
                              }}
                              onToggleWithProgress={() => handleToggleWithProgress(todo)}
                              onReopen={() => { void reopenTodoFromDone(todo); }}
                              onUpdateProgress={(progress) => {
                                updateTodo(todo.id, { progress, is_completed: progress >= 100 });
                                if (todo.parent_due_id) {
                                  supabase.from('todos').update({ progress, is_completed: progress >= 100 }).eq('id', todo.parent_due_id);
                                }
                              }}
                              steps={stepsByParent[todo.id] || []}
                              onAddStep={(title, options) => rawAddStep(todo.id, title, options)}
                              onToggleStep={toggleStep}
                              onDeleteStep={rawDeleteStep}
                              onStartStepTimer={rawStartStepTimer}
                              onStopStepTimer={stopStepTimer}
                              onUpdateStepPlanTime={(stepId, startTime, endTime) => {
                                if (!startTime && !endTime) { rawUpdateStepPlanTime(stepId, null, null); return; }
                                const span = buildTimerSpanISO(startTime, endTime, { fallbackDateStr: todayStr });
                                if (!span) return;
                                rawUpdateStepPlanTime(stepId, span.startISO, span.endISO);
                              }}
                              onUpdateStepTitle={rawUpdateStepTitle}
                              onUpdateStepLink={rawUpdateStepLink}
                              carriedFromDate={todo.date !== todayStr ? todo.date : undefined}
                              segment={seg.id}
                              onMoveToSegment={(next) => moveTodoToSegment(todo.id, next)}
                            />
                          </div>
                        ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
                </div>
              )}

              {/* Archive: completed todos */}
              {/* Done fold and the list-layout switch share one row, so the switch never floats on a row of its own. */}
              {doneTodos.length === 0 && (
                <div className="mt-2 flex justify-end px-0.5 py-1">
                  <PlanListModeToggle />
                </div>
              )}
              {doneTodos.length > 0 && (
                <div className="mt-2 pt-2 border-t border-border/20">
                  <div className="flex items-center gap-2 px-0.5 py-1">
                    <button onClick={() => setArchiveCollapsed(v => !v)} className="flex items-center gap-1.5 flex-1 min-w-0">
                      <DoodleTickLong size={14} className="text-muted-foreground/60" />
                      <span className="font-handwriting text-footnote text-muted-foreground">{tLang('plan.done') || 'Done'}</span>
                      <span className="text-caption text-muted-foreground/35">{doneTodos.length}</span>
                      {archiveCollapsed ? <ChevronRight size={11} className="text-muted-foreground/30" /> : <ChevronDown size={11} className="text-muted-foreground/30" />}
                    </button>
                    <PlanListModeToggle />
                  </div>
                  {!archiveCollapsed && (
                    <div>
                      <div className="space-y-0.5">
                        {doneTodos.map(todo => (
                          <DoneTodoRow
                            key={todo.id}
                            todo={todo}
                            onReopen={() => { void reopenTodoFromDone(todo); }}
                            onDelete={() => deleteTodoWithUndo(todo.id)}
                            onDragStart={(e) => {
                              setDragTodoId(todo.id);
                              e.dataTransfer.setData('text/plain', todo.id);
                              e.dataTransfer.setData('text/date', todo.date);
                              e.dataTransfer.effectAllowed = 'move';
                              window.dispatchEvent(new CustomEvent('plan-task-drag-start', { detail: { taskId: todo.id, taskDate: todo.date } }));
                            }}
                            onDragEnd={() => { setDragTodoId(null); window.dispatchEvent(new Event('plan-task-drag-end')); }}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Day footer — a calm two-tier block:
                    1) PlanDrift compact line carries the day's status (the metric)
                    (the list/grouped toggle sits on the Done row above)
                  No border-t separators, no shadowed pills — visual hierarchy
                  comes from typography & opacity alone. */}
              <div className="mt-2 space-y-1">
                <PlanDrift
                  allTodos={todos}
                  completedTodos={todos.filter(t => t.is_completed && !lingers(t))}
                  allMoments={dateMoments}
                  todayDateStr={todayStr}
                  defaultCollapsed
                  rhythmPresetId={timelineRhythmPresetId}
                  rhythmPalette={timelineRhythmPalette}
                />
                {/* Auto plan proposals render here on md+ (portal from the timeline) so they never cover it. */}
                <div id="auto-plan-slot" className="px-3 pt-2 empty:hidden" />
              </div>
              {/* Notes, as one small sticky stuck in the page's empty lower third (no nav row of its own). */}
              {onOpenNotes && <div className="pl-4 pt-3"><PlanStickyNote onOpen={onOpenNotes} /></div>}
    
          </div>
          </div>
          {/* Fixed task input rendered separately so it stays at the current viewport bottom */}
          {!showOverlayForId && !voiceSheetOpen && showListPane && taskInputDock && (
            <div
              ref={isMobile ? undefined : taskComposerDockRef}
              data-testid="plan-task-composer-dock"
              className="today-dock-shift fixed z-[55] pointer-events-none"
              style={{
                left: taskInputDock.left,
                width: taskInputDock.width,
                bottom: isMobile
                  ? 'calc(max(0.75rem, env(safe-area-inset-bottom)) + var(--today-switcher-h, 0px))'
                  : 16,
              }}
            >
              <div className="pointer-events-auto">
              <div className="relative">
                {taskSuggestions.length > 0 && (
                  <div className="absolute bottom-full left-0 mb-1.5 w-full max-w-[320px] bg-card border border-border rounded-xl shadow-xl p-1 z-[70] animate-scale-in">
                    <p className="px-2 pt-1 pb-0.5 text-footnote text-muted-foreground">
                      {lang === 'zh' ? '之前写过' : 'You wrote before'}
                    </p>
                    {taskSuggestions.map(s => (
                      <button
                        key={s.title}
                        onClick={() => acceptSuggestion(s.title)}
                        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-footnote text-foreground text-left hover:bg-secondary transition-colors"
                      >
                        <CornerDownLeft size={13} className="flex-shrink-0 text-muted-foreground/50" />
                        <span className="truncate">{s.title}</span>
                        {s.count > 1 && (
                          <span className="ml-auto flex-shrink-0 text-caption2 text-muted-foreground/50">×{s.count}</span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              <Composer
                fade
                slim
                ruled={!isMobile}
                value={newTitle}
                onChange={(v) => { setNewTitle(v); setSuggestionsDismissed(false); }}
                onSubmit={() => { if (!isAddingQuick) handleAdd(); }}
                canSubmit={!isAddingQuick && !!newTitle.trim()}
                textareaRef={taskInputRef}
                placeholder={tLang('plan.addTask') || 'Add a task...'}
                sendLabel={lang === 'zh' ? '添加任务' : 'Add task'}
                dictation
                dictationLang={lang === 'zh' ? 'zh-CN' : 'en-US'}
                onSortDictation={onOpenVoiceSheet}
                onKeyDown={e => {
                  if (e.key === 'Tab' && taskSuggestions.length > 0 && !e.shiftKey) { e.preventDefault(); acceptSuggestion(taskSuggestions[0].title); return; }
                  if (e.key === 'Escape' && taskSuggestions.length > 0) { e.preventDefault(); setSuggestionsDismissed(true); }
                }}
                onSendLongPress={() => setPlusMenuOpen(true)}
                leading={
                  <ComposerPlusButton
                    open={optionsRowOpen}
                    onClick={() => setOptionsRowOpen(o => !o)}
                    active={reminderConfig.enabled || recurringUntilDone || quickSegmentOverride != null}
                    label={lang === 'zh' ? '添加' : 'Add'}
                  />
                }
                expand={quickTask ? (
                  <p data-testid="task-when-chip" className="flex items-center gap-1.5 text-footnote text-muted-foreground">
                    <Clock size={13} className="shrink-0" aria-hidden />
                    <span className="font-handwriting text-foreground">
                      {describeQuickTaskWhen(quickTask, todayStr, anchoredToday(isDemo), lang === 'zh' ? 'zh' : 'en')}
                    </span>
                  </p>
                ) : undefined}
                above={
                  <>
                  {optionsRowOpen && (
                    <ComposerOptionRow
                      label={lang === 'zh' ? '添加到这个任务' : 'Add to this task'}
                      options={taskComposerOptions}
                    />
                  )}
                  <ComposerPlusMenu
                    hideTrigger
                    open={plusMenuOpen}
                    onOpenChange={setPlusMenuOpen}
                    active={reminderConfig.enabled || recurringUntilDone || quickSegmentOverride != null}
                    label={lang === 'zh' ? '更多选项' : 'More options'}
                    width="w-[280px]"
                  >
                    <div className="p-2.5 font-normal" onClick={e => e.stopPropagation()}>
                        <p className="px-1 pb-1.5 text-footnote font-medium text-muted-foreground">
                          {tLang('plan.timeSlot') || 'Time slot'}
                        </p>
                        <div className="grid grid-cols-2 gap-1.5">
                          {TIME_SEGMENTS.map(seg => {
                            const isSelected = effectiveQuickSegment === seg.id;
                            return (
                              <button
                                key={seg.id}
                                onClick={() => setQuickSegmentOverride(seg.id)}
                                aria-pressed={isSelected}
                                className={cn(
                                  "flex items-center gap-2 rounded-xl border px-2.5 py-2 text-footnote transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-1 focus-visible:ring-offset-card",
                                  isSelected
                                    ? "border-primary/40 bg-primary/10 text-primary font-medium"
                                    : "border-border/60 bg-transparent text-foreground hover:bg-secondary"
                                )}
                              >
                                <seg.Icon size={15} strokeWidth={1.9} className="flex-shrink-0" />
                                <span className="truncate">{tLang(`plan.seg.${seg.id}`) || seg.label}</span>
                              </button>
                            );
                          })}
                        </div>
                        <div className="border-t border-border/40 my-2.5" />
                        {reminders.length > 0 && (
                          <div className="mb-1.5 max-h-36 space-y-1 overflow-y-auto px-1">
                            <p className="px-1 text-footnote font-medium text-muted-foreground">
                              {lang === 'zh' ? '已有提醒' : 'Your reminders'}
                            </p>
                            {reminders.map(r => (
                              <div key={r.id} className="flex items-center gap-2 px-1 py-1">
                                <span className={cn("min-w-0 flex-1 truncate text-footnote", r.is_active ? "text-foreground" : "text-muted-foreground/55 line-through")}>
                                  {r.title}
                                </span>
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={r.is_active}
                                  aria-label={r.is_active ? (lang === 'zh' ? '关闭提醒' : 'Disable reminder') : (lang === 'zh' ? '打开提醒' : 'Enable reminder')}
                                  onClick={() => { void toggleReminder(r.id); }}
                                  className={cn('relative h-5 w-9 shrink-0 rounded-full transition-colors', r.is_active ? 'bg-primary' : 'bg-muted')}
                                >
                                  <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform', r.is_active ? 'translate-x-[18px]' : 'translate-x-0.5')} />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                        <button onClick={() => setReminderConfig(prev => ({ ...prev, enabled: !prev.enabled }))}
                          className={cn("w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-footnote transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-1 focus-visible:ring-offset-card",
                            reminderConfig.enabled ? "bg-primary/10 text-primary font-medium" : "hover:bg-secondary text-foreground"
                          )}>
                          <Bell size={15} className={reminderConfig.enabled ? "text-primary" : "text-muted-foreground"} />
                          <span>{tLang('plan.setReminder') || 'Set Reminder'}</span>
                          {reminderConfig.enabled && <Check size={14} className="ml-auto flex-shrink-0" />}
                        </button>
                        {reminderConfig.enabled && (
                          <div className="px-2.5 pt-1.5 pb-1 space-y-1.5">
                            <div className="flex gap-1.5">
                              <button onClick={() => setReminderConfig(prev => ({ ...prev, type: 'browser' }))} className={cn("flex-1 px-2.5 py-1.5 rounded-lg text-footnote transition-colors", reminderConfig.type === 'browser' ? "bg-primary/10 text-primary font-medium" : "bg-secondary text-foreground hover:bg-secondary/80")}>{tLang('plan.reminder.web')}</button>
                              <button onClick={() => setReminderConfig(prev => ({ ...prev, type: 'email' }))} className={cn("flex-1 px-2.5 py-1.5 rounded-lg text-footnote transition-colors", reminderConfig.type === 'email' ? "bg-primary/10 text-primary font-medium" : "bg-secondary text-foreground hover:bg-secondary/80")}>{tLang('plan.reminder.email')}</button>
                            </div>
                            <div className="flex gap-1.5">
                              {[1, 3, 7, 30].map(d => (
                                <button key={d} onClick={() => setReminderConfig(prev => ({ ...prev, intervalDays: d }))} className={cn("flex-1 px-2 py-1.5 rounded-lg text-footnote transition-colors", reminderConfig.intervalDays === d ? "bg-primary/10 text-primary font-medium" : "bg-secondary text-foreground hover:bg-secondary/80")}>{lang === 'zh' ? `${d}天` : `${d}d`}</button>
                              ))}
                            </div>
                          </div>
                        )}
                        <button onClick={() => { setRecurringUntilDone(prev => !prev); }}
                          className={cn("w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-footnote transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-1 focus-visible:ring-offset-card",
                            recurringUntilDone ? "bg-primary/10 text-primary font-medium" : "hover:bg-secondary text-foreground"
                          )}>
                          <Repeat size={15} className={recurringUntilDone ? "text-primary" : "text-muted-foreground"} />
                          <span>{tLang('plan.repeatDaily') || 'Repeat daily'}</span>
                          {recurringUntilDone && <Check size={14} className="ml-auto flex-shrink-0" />}
                        </button>
                    </div>
                  </ComposerPlusMenu>
                  </>
                }
              />
              </div>
              </div>
            </div>
          )}
        </div>

        {/* Timeline — full width on mobile when selected */}
          <div
            className={cn(
              'flex min-w-0 flex-col pl-0',
              isMobile ? 'w-full' : 'flex-1',
              !showTimelinePane && 'hidden',
            )}
            style={isMobile ? { minHeight: 'calc(100dvh - 220px)' } : undefined}
          >
          <div
            ref={timelineFrameRef}
            data-today-pane
            // Phone: a slimmer inner gutter so the timeline uses the width (the
            // hour labels then line up with the task list's 18px page edge).
            className={cn('relative flex-1 min-h-0 rounded-3xl glass-thin py-4', isMobile ? 'px-1.5' : 'px-2.5')}
          >
            <PlanTimelineView
              todos={timelineTodos}
              moments={timelineMoments}
              importedEvents={dateImportedEvents}
              onUpdateGoogleEvent={onUpdateGoogleEvent}
              onDeleteGoogleEvent={onDeleteGoogleEvent}
              prevDayTodos={prevDayTodos}
              prevDayMoments={prevDayMoments}
              date={todayStr}
              rhythmPresetId={timelineRhythmPresetId}
              onUpdateTodo={updateTodo}
              onAddTodo={(title, seg, options) => addTodo(title, seg as Todo['time_segment'], undefined, options)}
              onDropTodo={handleDropOnTimeline}
              onUnscheduleTodo={(id) => updateTodo(id, { plan_started_at: null, plan_ended_at: null })}
              onDeleteTodo={deleteTodoWithUndo}
              onRenameTodo={(id, title) => updateTodo(id, { title })}
              onStartTimer={(id) => {
                const todo = todos.find(t => t.id === id);
                if (todo) handleStartFocus(todo);
              }}
              onUpdateMoment={onEditMoment}
              onDeleteMoment={onDeleteMoment}
              activeTimerIds={timelineActiveTimerIds}
              getTimerElapsed={getTimelineTimerElapsed}
              getTimerWorkEndMs={getTimelineTimerWorkEndMs}
            />
          </div>
        </div>
      </div>


      <input ref={captureFileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleCaptureFileChange} />
      <Sheet open={captureSheetOpen} onOpenChange={setCaptureSheetOpen}>
        <SheetContent
          // Phone: bottom sheet so Plan chrome (z-130) never peeks through a
          // half-width right panel. Desktop keeps the right drawer.
          // z-200 matches AppSideSheet — above Plan chrome / demo banner,
          // below the nav drawer (z-210+).
          side={isMobile ? 'bottom' : 'right'}
          expandable={false}
          overlayClassName="!z-[190]"
          className={cn(
            '!z-[200] border-border/70 bg-background/95 p-0 shadow-[0_24px_70px_hsl(var(--foreground)/0.14)] backdrop-blur-xl',
            isMobile
              ? 'inset-x-0 max-h-[min(92dvh,920px)] overflow-y-auto rounded-t-[28px] pb-[max(1rem,env(safe-area-inset-bottom))]'
              : 'w-full sm:max-w-md',
          )}
        >
          <SheetHeader className="border-b border-border/60 px-5 pb-3 pt-[max(1rem,env(safe-area-inset-top))] sm:pt-4">
            <SheetTitle className="text-subhead font-semibold">
              {lang === 'zh' ? '记录此刻' : 'Log a moment'}
            </SheetTitle>
          </SheetHeader>

          <div className="flex flex-col gap-4 px-5 py-5">
            {/* Hero composer — textarea is the focal point. Photos / links
                ride above it as a dismissible preview row, mood + send live
                in the toolbar below. No more 5-chip header crowding. */}
            <div className="flex flex-col rounded-[20px] border border-border/60 bg-[hsl(var(--surface-soft))] shadow-[inset_0_1px_0_hsl(var(--surface-contrast)/0.35)] transition-shadow focus-within:border-primary/40 focus-within:shadow-[0_0_0_3px_hsl(var(--primary)/0.08)]">
              {/* Context strip: photos + links, only when present */}
              {(capturePhotos.length > 0 || captureLinks.length > 0 || isResolvingCaptureLink) && (
                <div className="space-y-2 border-b border-border/40 px-3.5 pb-3 pt-3.5">
                  {capturePhotos.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {capturePhotos.map((url, i) => (
                        <div
                          key={i}
                          className="group/photo relative h-[72px] w-[72px] flex-shrink-0 overflow-hidden rounded-xl ring-1 ring-border/45 animate-in fade-in slide-in-from-bottom-1 duration-200"
                        >
                          <StorageImage src={url} alt="" className="h-full w-full object-cover" />
                          <button
                            type="button"
                            onClick={() => setCapturePhotos(prev => prev.filter((_, idx) => idx !== i))}
                            aria-label={lang === 'zh' ? '移除照片' : 'Remove photo'}
                            className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/65 text-white opacity-0 transition-opacity hover:bg-black/85 group-hover/photo:opacity-100 focus:opacity-100"
                          >
                            <X size={11} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  {captureLinks.map((link, index) => (
                    <LinkPreviewCard
                      key={`${link.url}-${index}`}
                      preview={link}
                      compact
                      onRemove={() => setCaptureLinks(prev => prev.filter((_, i) => i !== index))}
                    />
                  ))}
                  {isResolvingCaptureLink && (
                    <div className="flex items-center gap-2 rounded-xl bg-[hsl(var(--surface-contrast))]/70 px-3 py-2 text-footnote text-muted-foreground">
                      <Loader2 size={13} className="animate-spin" />
                      <span>{lang === 'zh' ? '正在解析链接…' : 'Loading link preview…'}</span>
                    </div>
                  )}
                </div>
              )}

              {/* The hero: bigger min-height, larger text, calmer placeholder */}
              <Textarea
                value={captureDraft}
                onChange={(e) => setCaptureDraft(e.target.value)}
                onKeyDown={(e) => {
                  // Enter submits, Shift+Enter inserts a newline, and IME
                  // composition (Chinese/Japanese pinyin candidate selection)
                  // never triggers submit — the Enter there is "pick this
                  // candidate", not "send".
                  if (e.key !== 'Enter' || e.shiftKey) return;
                  const native = e.nativeEvent as KeyboardEvent;
                  if (isImeComposing(native)) return;
                  if (isTouchComposer()) return; // phone: Enter = new line, like every composer
                  e.preventDefault();
                  void handleSaveCapture();
                }}
                onPaste={(e) => {
                  const imageItem = Array.from(e.clipboardData.items).find(item => item.type.startsWith('image/'));
                  if (imageItem) {
                    e.preventDefault();
                    const file = imageItem.getAsFile();
                    if (!file) return;
                    const localUrl = URL.createObjectURL(file);
                    setCapturePhotos(prev => [...prev, localUrl]);
                    void uploadCapturePhoto(file).then(url => {
                      if (url) {
                        setCapturePhotos(prev => prev.map(p => p === localUrl ? url : p));
                        URL.revokeObjectURL(localUrl);
                      } else {
                        setCapturePhotos(prev => prev.filter(p => p !== localUrl));
                      }
                    });
                    return;
                  }
                  const pastedText = e.clipboardData.getData('text/plain');
                  const pastedUrl = extractFirstUrl(pastedText);
                  if (pastedUrl && isStandaloneUrl(pastedUrl)) {
                    e.preventDefault();
                    void addCaptureLinkPreview(pastedUrl);
                  }
                }}
                placeholder={lang === 'zh' ? '刚刚做了什么？' : 'What just happened?'}
                className="min-h-[168px] resize-none border-0 bg-transparent px-4 py-3.5 font-serif text-subhead leading-[1.6] placeholder:text-muted-foreground/45 focus-visible:ring-0"
              />

              {/* Bottom toolbar: attach actions (left) + send (right).
                  All touch targets are 36px to clear mobile minima with
                  comfortable spacing. */}
              <div className="flex items-center gap-1 border-t border-border/40 px-2 py-2.5">
                <button
                  type="button"
                  onClick={() => captureFileInputRef.current?.click()}
                  className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-[hsl(var(--surface-soft-hover))] hover:text-foreground"
                  title={lang === 'zh' ? '添加照片' : 'Add photo'}
                  aria-label={lang === 'zh' ? '添加照片' : 'Add photo'}
                >
                  <Camera size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => setShowCaptureLocationPopover(v => !v)}
                  aria-label={lang === 'zh' ? '选择地点' : 'Choose location'}
                  className={cn(
                    "inline-flex h-9 min-w-0 max-w-[38%] items-center gap-1 rounded-full border px-2.5 text-footnote font-medium transition-colors",
                    captureLocation && !captureLocationAutoFilled
                      ? "border-primary/40 bg-primary/10 text-primary"
                      : captureLocation && captureLocationAutoFilled
                        ? "border-dashed border-primary/40 bg-primary/5 text-primary/85"
                        : "border-border/55 bg-transparent text-muted-foreground hover:border-border hover:text-foreground"
                  )}
                >
                  <MapPin size={13} className="flex-shrink-0" />
                  <span className="min-w-0 truncate">
                    {captureLocation
                      ? (displayPlaceName(captureLocation.name, lang).text.split(',')[0]?.trim() || captureLocation.name)
                      : (lang === 'zh' ? '地点' : 'Location')}
                  </span>
                </button>
                {showCaptureLocationPopover && (
                  <LocationPopover
                    presentation="sheet"
                    onSelect={(loc) => {
                      setCaptureLocation(loc);
                      setCaptureLocationAutoFilled(false);
                      setShowCaptureLocationPopover(false);
                    }}
                    onClose={() => setShowCaptureLocationPopover(false)}
                  />
                )}
                {captureLocation && (
                  <button
                    type="button"
                    onClick={() => {
                      setCaptureLocation(null);
                      setCaptureLocationAutoFilled(false);
                      try { sessionStorage.setItem('capture-geo-denied', '1'); } catch { /* private mode */ }
                    }}
                    aria-label={lang === 'zh' ? '清除地点' : 'Clear location'}
                    className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground/55 transition-colors hover:bg-destructive/8 hover:text-destructive"
                  >
                    <X size={13} />
                  </button>
                )}

                {/* Mood: collapsed by default as a quiet trigger; when one is
                    picked the trigger shows the chosen emoji+label, when not
                    picked it reads "How are you feeling?". Tapping opens an
                    inline drawer with all 5 options. */}
                <button
                  type="button"
                  onClick={() => setShowMoodDrawer(v => !v)}
                  aria-expanded={showMoodDrawer}
                  className={cn(
                    "inline-flex h-9 flex-shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-footnote font-medium transition-colors",
                    captureMood
                      ? "border-primary/40 bg-primary/10 text-primary"
                      : "border-border/55 bg-transparent text-muted-foreground hover:border-border hover:text-foreground"
                  )}
                >
                  <span className="text-subhead leading-none">
                    {captureMood ? CAPTURE_MOOD_EMOJIS[captureMood] : '🙂'}
                  </span>
                  <span>
                    {captureMood
                      ? captureMood.charAt(0).toUpperCase() + captureMood.slice(1)
                      : (lang === 'zh' ? '心情' : 'Mood')}
                  </span>
                </button>

                <Button
                  onClick={handleSaveCapture}
                  disabled={!captureDraft.trim() || isSavingCapture}
                  size="icon"
                  title={lang === 'zh' ? '保存(回车)' : 'Save (Enter)'}
                  aria-label={lang === 'zh' ? '保存 moment' : 'Save moment'}
                  className="ml-auto h-10 w-10 rounded-full shadow-[0_4px_14px_hsl(var(--primary)/0.25)] transition-transform hover:scale-[1.04] active:scale-[0.96] disabled:scale-100 disabled:shadow-none"
                >
                  {isSavingCapture ? <Loader2 size={15} className="animate-spin" /> : <ArrowUp size={17} />}
                </Button>
              </div>

              {/* Mood drawer — only appears when expanded. Animates in/out. */}
              {showMoodDrawer && (
                <div className="flex flex-wrap items-center gap-1.5 border-t border-border/40 px-3 py-2.5 animate-in fade-in slide-in-from-top-1 duration-200">
                  {CAPTURE_MOODS.map((mood) => (
                    <button
                      key={mood}
                      type="button"
                      onClick={() => {
                        setCaptureMood((c) => c === mood ? null : mood);
                        // Close drawer after a pick — keeps the toolbar tidy.
                        if (captureMood !== mood) setShowMoodDrawer(false);
                      }}
                      className={cn(
                        "inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-footnote font-medium transition-colors",
                        captureMood === mood
                          ? "border-primary/45 bg-primary/12 text-primary"
                          : "border-border/45 bg-[hsl(var(--surface-contrast))]/40 text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <span className="text-footnote leading-none">{CAPTURE_MOOD_EMOJIS[mood]}</span>
                      <span>{mood.charAt(0).toUpperCase() + mood.slice(1)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Keyboard shortcut hint — desktop only; phone has the send button. */}
            {!isMobile && (
              <p className="px-1 text-center text-caption text-muted-foreground/45">
                {lang === 'zh' ? (
                  <>
                    <kbd className="rounded border border-border/50 bg-[hsl(var(--surface-soft))] px-1 py-px font-mono text-caption2">Enter</kbd> 保存 ·{' '}
                    <kbd className="rounded border border-border/50 bg-[hsl(var(--surface-soft))] px-1 py-px font-mono text-caption2">Shift</kbd>+<kbd className="rounded border border-border/50 bg-[hsl(var(--surface-soft))] px-1 py-px font-mono text-caption2">Enter</kbd> 换行
                  </>
                ) : (
                  <>
                    <kbd className="rounded border border-border/50 bg-[hsl(var(--surface-soft))] px-1 py-px font-mono text-caption2">Enter</kbd> to save ·{' '}
                    <kbd className="rounded border border-border/50 bg-[hsl(var(--surface-soft))] px-1 py-px font-mono text-caption2">Shift</kbd>+<kbd className="rounded border border-border/50 bg-[hsl(var(--surface-soft))] px-1 py-px font-mono text-caption2">Enter</kbd> for newline
                  </>
                )}
              </p>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
