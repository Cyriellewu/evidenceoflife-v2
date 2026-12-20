import { useState, useEffect, useRef, useCallback, type ReactNode } from 'react';
import { Slider } from '@/components/ui/slider';
import { Pause, Play, Square, X, Check, Timer, ChevronLeft, ChevronRight, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Todo } from '@/hooks/useTodos';
import { autoClassifyTag, TAG_CATEGORY_COLORS } from '@/lib/autoTag';
import { useLanguage } from '@/hooks/useLanguage';
import { buildTimerSpanISO } from '@/components/views/today/todayHelpers';
import { LONG_BREAK_MINUTES, resolveEditedStart, shiftEditedStart, suggestForgottenEnd, togglePause } from '@/lib/focusTimer';
import { DoodleWobbleDefs } from '@/components/DoodleCircle';
import { DoodleTree } from '@/components/DoodleTree';
import { wobblyArc } from '@/lib/timeRing';
import { formatElapsedShort, getTimerLayout, journalTimerRequested, type TimerLayout } from '@/lib/timerLayout';
import { FocusJournalPage, TimerBubbleFinish, TimerJournalBubble } from '@/components/FocusTimerJournal';
import { chipLabel, defaultTaskDone, finishLine, focusGrowth, formatOvertime, formatTarget, getForestVariant, plannedMinutes, targetChoices } from '@/lib/focusTarget';
import { moveFocusTargetStart, useFocusTarget } from '@/lib/focusTargetStore';
import { useIsMobile } from '@/hooks/use-mobile';
import { useBackToCloseWhileMounted } from '@/hooks/useBackToClose';

export interface PauseState {
  pausedAt: number | null;
  totalPausedMs: number;
}

// ── Tree growth system ──

const TREE_STAGES = [
  { maxPct: 20, emoji: '🌱', label: 'Seed', labelZh: '种子' },
  { maxPct: 50, emoji: '🌿', label: 'Sprout', labelZh: '嫩芽' },
  { maxPct: 80, emoji: '🌳', label: 'Tree', labelZh: '小树' },
  { maxPct: 101, emoji: '🌲', label: 'Big Tree', labelZh: '大树' },
];

const FOCUS_RING_SEED = 5;
const COMPACT_RING_PATH = wobblyArc(-90, 270, FOCUS_RING_SEED);

function colorWithAlpha(color: string, alpha: number): string {
  if (/^#[0-9A-Fa-f]{6}$/.test(color)) {
    return `${color}${Math.round(alpha * 255).toString(16).padStart(2, '0')}`;
  }
  return `color-mix(in srgb, ${color} ${Math.round(alpha * 100)}%, transparent)`;
}

function getTimerColor(tag: string): string {
  return TAG_CATEGORY_COLORS[tag.toLowerCase()] || '#6F7EF7';
}

function getActivityTag(todo: Todo): string {
  if (todo.tags?.length) return todo.tags[0];
  return autoClassifyTag(todo.title) || 'study';
}

function getStartedAtMs(startedAtISO: string | null | undefined, fallback: number): number {
  if (!startedAtISO) return fallback;
  const parsed = new Date(startedAtISO).getTime();
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** A gentle buzz once, the moment a session reaches its target (never on mount). */
function useTargetReachedTick(reached: boolean) {
  const prev = useRef(reached);
  useEffect(() => {
    if (reached && !prev.current) {
      try { navigator.vibrate?.(12); } catch { /* unsupported */ }
    }
    prev.current = reached;
  }, [reached]);
}

/**
 * "About how long?": one tap on a chip sets the session's target; "open" means
 * none. Used on the pill right after a start and in the running sheet.
 */
function TargetChips({ todo, target, onPick, zh, trailing, label }: {
  todo: Pick<Todo, 'plan_started_at' | 'plan_ended_at'>;
  target: number | null;
  onPick: (min: number | null) => void;
  zh: boolean;
  trailing?: ReactNode;
  label?: ReactNode;
}) {
  const chip = (key: string, text: string, selected: boolean, value: number | null, aria: string) => (
    <button
      key={key}
      type="button"
      aria-pressed={selected}
      aria-label={aria}
      onClick={(e) => { e.stopPropagation(); onPick(value); }}
      onPointerDown={(e) => e.stopPropagation()}
      className="flex h-11 min-w-[40px] items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className={cn(
        'rounded-full px-2 py-1 text-footnote tabular-nums transition-colors',
        selected ? 'bg-primary/15 font-semibold text-primary' : 'bg-foreground/5 text-foreground/80',
      )}>{text}</span>
    </button>
  );
  return (
    <div data-testid="focus-target-chips" role="group" aria-label={zh ? '大约多久' : 'About how long'} className="flex flex-wrap items-center gap-0.5">
      {label}
      {targetChoices(todo).map(m => chip(String(m), chipLabel(m, zh), target === m, m, zh ? `大约 ${m} 分钟` : `About ${m} minutes`))}
      {chip('open', zh ? '不限' : 'open', target == null, null, zh ? '不设时长' : 'No set length')}
      {trailing}
    </div>
  );
}

// The end time the user typed survives minimising: PlanView / Index unmount the
// overlay on "tap outside", which used to throw the edit away, so a re-opened
// stop panel silently fell back to "now". Keyed per running session.
interface EndDraft { input: string; edited: boolean; dayOffset: number | null }
const endDrafts = new Map<string, EndDraft>();
const endDraftKey = (todo: Pick<Todo, 'id' | 'timer_started_at'>) => `${todo.id}|${todo.timer_started_at ?? ''}`;

// Default session = 25 min (Pomodoro)
const DEFAULT_SESSION_SEC = 25 * 60;

// ── Focus Timer Overlay ──

interface FocusTimerOverlayProps {
  todo: Todo;
  onMinimize: () => void;
  /** `note`: the optional one line typed in the finish step (ring and sheet layouts). */
  onComplete: (elapsed: number, progress?: number, note?: string) => void;
  onSaveAndContinue: (elapsed: number, progress?: number, note?: string) => void;
  /** `startedAtISO`: only when the person corrected the session's start by hand. */
  onFinishAt?: (elapsed: number, progress: number, completed: boolean, endedAtISO: string, note?: string, startedAtISO?: string) => void;
  onCancel: () => void;
  pauseState?: PauseState;
  onPauseStateChange?: (pauseState: PauseState) => void;
  /** Saves a corrected start of the running session ("I really began at 2"). */
  onUpdateStartTime?: (newStartedAt: string) => void | Promise<unknown>;
  onUpdateEndTime?: (newEndedAt: string) => void;
  previewMode?: boolean;
  previewElapsedSec?: number;
  accentColor?: string;
  /** a = ring, b = sheet, c = classic; defaults to `?timerLayout=` or the default. */
  layout?: TimerLayout;
  /** Open straight on "What did you do?" (the pill's Finish button). */
  initialStep?: 'running' | 'finish';
}

export function FocusTimerOverlay({
  todo,
  onMinimize,
  onComplete,
  onSaveAndContinue,
  onFinishAt,
  onCancel,
  pauseState: externalPauseState,
  onPauseStateChange,
  onUpdateStartTime,
  onUpdateEndTime,
  previewMode = false,
  previewElapsedSec = 0,
  accentColor,
  layout: layoutProp,
  initialStep = 'running',
}: FocusTimerOverlayProps) {
  const { lang, t } = useLanguage();
  // Back minimizes the timer to its pill (it keeps running), like tapping outside.
  useBackToCloseWhileMounted(onMinimize, !previewMode);
  const isPhone = useIsMobile();
  const layout = layoutProp ?? getTimerLayout();
  // Ring / sheet: the finish step ("What did you do?" + Save) replaces the running view.
  const [finishing, setFinishing] = useState(initialStep === 'finish');
  const [note, setNote] = useState('');
  // "Task is done": null until the person taps it; until then it follows defaultTaskDone.
  const [markDoneChoice, setMarkDoneChoice] = useState<boolean | null>(null);
  // The start typed on the finish screen (HH:mm); null = untouched, shows the session's start.
  const [startInput, setStartInput] = useState<string | null>(null);
  const [discardArmed, setDiscardArmed] = useState(false);
  const noteRef = useRef('');
  noteRef.current = layout === 'c' ? '' : note.trim();
  // The note is passed only when there is one, so the classic callbacks keep their exact arguments.
  const noteArgs = (): [] | [string] => (noteRef.current ? [noteRef.current] : []);
  const [localPauseState, setLocalPauseState] = useState<PauseState>(externalPauseState ?? { pausedAt: null, totalPausedMs: 0 });
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showStopConfirm, setShowStopConfirm] = useState(false);
  const [stageAnimating, setStageAnimating] = useState(false);
  const [editingStart, setEditingStart] = useState(false);
  const [startTimeInput, setStartTimeInput] = useState('');
  const initialDraft = endDrafts.get(endDraftKey(todo));
  const [forgottenEndInput, setForgottenEndInput] = useState(initialDraft?.edited ? initialDraft.input : '');
  // True once the user typed an end time themselves (in the "Ends at" row or the
  // forgotten-timer card). The end buttons then close the session at THAT time
  // instead of "now"; an auto-seeded suggestion alone never counts.
  const [endEditedByUser, setEndEditedByUser] = useState(!!initialDraft?.edited);
  // Which calendar day the forgotten-timer end lands on, expressed as "days
  // ago" (0 = today, 1 = yesterday …). null = follow the default (the day the
  // session started). Lets the user correct the end day when the auto-derived
  // one is wrong, instead of being locked to the session-start day.
  const [endDayOffset, setEndDayOffset] = useState<number | null>(initialDraft?.edited ? initialDraft.dayOffset : null);
  // A start the person corrected ("I only started the timer at 4 but began at 2").
  // Shown at once; a running edit is also saved through onUpdateStartTime, one
  // made on "What did you do?" travels with the stop itself (onFinishAt).
  const [startOverrideISO, setStartOverrideISO] = useState<string | null>(null);
  const [startEditorOpen, setStartEditorOpen] = useState(false);
  const savedStartRef = useRef<string | null>(null);
  // "About how long?" for this session; follows a corrected start once it is saved.
  const { target, chosen: targetChosen, setTarget } = useFocusTarget({ ...todo, timer_started_at: savedStartRef.current ?? todo.timer_started_at });
  const [targetEditorOpen, setTargetEditorOpen] = useState(false);
  const startWriteRef = useRef<Promise<unknown> | null>(null);
  // Starts this overlay wrote itself (chip taps land one after another).
  const writtenStartsRef = useRef<Set<number>>(new Set());
  const pauseState = externalPauseState ?? localPauseState;
  const isPaused = pauseState.pausedAt !== null;
  const mountTimeRef = useRef(Date.now());
  const fallbackStartedAtRef = useRef(Date.now());

  const tag = getActivityTag(todo);
  const treeColor = accentColor || getTimerColor(tag);

  useEffect(() => {
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const now = Date.now();
    fallbackStartedAtRef.current = now;
    mountTimeRef.current = now;
    setNowMs(now);
    // This overlay instance can be reused when the user switches between
    // concurrent timers. Never carry one timer's local Rest state into the
    // next timer when that timer has no persisted pause state of its own.
    setLocalPauseState(externalPauseState ?? { pausedAt: null, totalPausedMs: 0 });
  }, [todo.id]);

  useEffect(() => {
    if (!externalPauseState) return;
    setLocalPauseState(externalPauseState);
  }, [externalPauseState?.pausedAt, externalPauseState?.totalPausedMs]);

  const updatePauseState = useCallback((next: PauseState) => {
    setLocalPauseState(next);
    onPauseStateChange?.(next);
  }, [onPauseStateChange]);

  // accumulatedSec = total time logged across PREVIOUS focus sessions on this task.
  // It is intentionally NOT folded into the session timer — each focus session is
  // a discrete pomodoro cycle. The accumulated total shows up only as quiet context.
  const accumulatedSec = previewMode ? 0 : Math.max(0, todo.timer_seconds || 0);
  const startedAt = previewMode
    ? fallbackStartedAtRef.current
    : getStartedAtMs(startOverrideISO ?? todo.timer_started_at, fallbackStartedAtRef.current);
  const now = nowMs;
  const rawElapsed = previewMode ? 0 : now - startedAt;
  const currentPauseMs = isPaused ? (now - pauseState.pausedAt!) : 0;
  const totalPaused = pauseState.totalPausedMs + currentPauseMs;
  const workingMs = Math.max(0, rawElapsed - totalPaused);
  // Only cap during the first 2s for freshly started timers (prevents DB round-trip flash).
  // For ongoing timers being resumed, skip the cap so elapsed shows correctly immediately.
  const mountElapsed = now - mountTimeRef.current;
  const cappedWorkingMs = (mountElapsed < 2000 && rawElapsed < 10000) ? Math.min(workingMs, mountElapsed + 500) : workingMs;
  // sessionDisplaySec = current focus session only (resets on each new "Focus" press).
  // sessionWorkingSec = same value, just without the mount-cap, used for DB writes.
  const sessionDisplaySec = previewMode ? previewElapsedSec : Math.floor(cappedWorkingMs / 1000);
  const sessionWorkingSec = previewMode ? previewElapsedSec : Math.floor(workingMs / 1000);
  const restSec = isPaused ? Math.floor(currentPauseMs / 1000) : 0;
  const startedDate = Number.isFinite(startedAt) ? new Date(startedAt) : null;
  const crossedDay = startedDate ? startedDate.toDateString() !== new Date().toDateString() : false;
  const looksForgotten = !previewMode && !isPaused && (sessionWorkingSec >= 4 * 3600 || crossedDay);
  // Same day → "now" (never shortens real work); overnight → plan end or start + 25m.
  const suggestedEndDate = startedDate
    ? suggestForgottenEnd({ startedAt, now, planEndedAtISO: todo.plan_ended_at, defaultSessionSec: DEFAULT_SESSION_SEC })
    : null;
  const suggestedEndLabel = suggestedEndDate
    ? `${String(suggestedEndDate.getHours()).padStart(2, '0')}:${String(suggestedEndDate.getMinutes()).padStart(2, '0')}`
    : null;
  // How many calendar days behind "today" the session start sits. We use this
  // (not raw elapsed hours) so the UI can label the suggested end time with
  // "Yesterday" / "N days ago" instead of an ambiguous bare HH:mm.
  const startedDaysAgo = (() => {
    if (!startedDate) return 0;
    const start = new Date(startedDate.getFullYear(), startedDate.getMonth(), startedDate.getDate()).getTime();
    const today = new Date();
    const todayKey = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    return Math.max(0, Math.round((todayKey - start) / 86400000));
  })();
  const dayOffsetLabel = (() => {
    if (startedDaysAgo <= 0) return null;
    if (lang === 'zh') return startedDaysAgo === 1 ? '昨天' : `${startedDaysAgo} 天前`;
    return startedDaysAgo === 1 ? 'Yesterday' : `${startedDaysAgo} days ago`;
  })();
  // Human label for an arbitrary "days ago" offset — drives the editable end-day
  // stepper (0 = today, 1 = yesterday, N = N days ago).
  const dayLabelForOffset = (offset: number) => {
    if (offset <= 0) return lang === 'zh' ? '今天' : 'Today';
    if (lang === 'zh') return offset === 1 ? '昨天' : `${offset} 天前`;
    return offset === 1 ? 'Yesterday' : `${offset} days ago`;
  };
  // The effective end day: user override when set, else the session-start day.
  // Clamped to [0, startedDaysAgo] so the end can never be earlier than the day
  // the timer started nor later than today.
  const effectiveEndDayOffset = Math.min(
    startedDaysAgo,
    Math.max(0, endDayOffset ?? startedDaysAgo)
  );
  const suggestedEndElapsedSec = suggestedEndDate && Number.isFinite(startedAt)
    ? Math.max(60, Math.floor((suggestedEndDate.getTime() - startedAt - totalPaused) / 1000))
    : DEFAULT_SESSION_SEC;

  // Progress + tree growth tied to the CURRENT session only, toward its target
  // ("about how long?", default the task's planned length or 25 min). Each new
  // "Focus" press starts a fresh seed; running over is fine, ending early keeps
  // the stage reached.
  const growth = focusGrowth(sessionDisplaySec, target);
  const progressPct = growth.pct;
  const currentStage = growth.stage;
  useTargetReachedTick(!previewMode && !isPaused && growth.reached);
  const prevStageRef = useRef(currentStage);

  // Detect stage change for animation
  useEffect(() => {
    if (currentStage !== prevStageRef.current) {
      prevStageRef.current = currentStage;
      setStageAnimating(true);
      const t = setTimeout(() => setStageAnimating(false), 500);
      return () => clearTimeout(t);
    }
  }, [currentStage]);

  const pad = (n: number) => String(n).padStart(2, '0');
  // Big timer display = current focus session, never the lifetime sum.
  const hrs = Math.floor(sessionDisplaySec / 3600);
  const mins = Math.floor((sessionDisplaySec % 3600) / 60);
  const secs = sessionDisplaySec % 60;

  // Quiet "previously" indicator — shows the total time already logged on this
  // task across earlier Continue Later sessions. Only appears when relevant.
  const accumulatedLabel = (() => {
    if (accumulatedSec < 30) return null;
    const aH = Math.floor(accumulatedSec / 3600);
    const aM = Math.floor((accumulatedSec % 3600) / 60);
    if (aH > 0) return aM > 0 ? `${aH}h ${aM}m` : `${aH}h`;
    return `${aM}m`;
  })();

  // Progress ring: a hand-drawn loop (same wobble as the sleep ring) that the
  // marker stroke fills via pathLength, so any shape fills evenly 0..100.
  const ringPath = wobblyArc(-90, 270, FOCUS_RING_SEED);
  const ringOffset = 100 - Math.round(progressPct * 10) / 10;

  const handlePauseResume = useCallback(() => {
    updatePauseState(togglePause(pauseState, Date.now()));
  }, [pauseState, updatePauseState]);

  // Slider: when continuing a task that already has partial progress, seed from
  // that value so "Record / Complete" reflects where you left off — defaulting
  // to 100% made continue sessions look like progress was wiped. Fresh tasks
  // still default to 100% (untouched) so one-tap Complete stays frictionless.
  const seedCompletion = (progress: number | null | undefined) => {
    const p = Math.max(0, Math.min(100, progress || 0));
    if (p > 0 && p < 100) return { value: p, touched: true as const };
    return { value: 100, touched: false as const };
  };
  const [completionProgress, setCompletionProgress] = useState(() => seedCompletion(todo.progress).value);
  const [progressTouched, setProgressTouched] = useState(() => seedCompletion(todo.progress).touched);

  useEffect(() => {
    const seeded = seedCompletion(todo.progress);
    setCompletionProgress(seeded.value);
    setProgressTouched(seeded.touched);
    const draft = endDrafts.get(endDraftKey(todo));
    setForgottenEndInput(draft?.edited ? draft.input : '');
    setEndEditedByUser(!!draft?.edited);
    setEndDayOffset(draft?.edited ? draft.dayOffset : null);
    setShowStopConfirm(false);
    setFinishing(initialStep === 'finish');
    setNote('');
    setMarkDoneChoice(null);
    setStartInput(null);
    setDiscardArmed(false);
    setStartOverrideISO(null);
    setStartEditorOpen(false);
    savedStartRef.current = null;
    startWriteRef.current = null;
    writtenStartsRef.current = new Set();
  }, [todo.id]);

  // The session was restarted elsewhere (another tab, the connector): a start
  // corrected for the old session no longer applies. An earlier chip's own
  // write landing late is not a restart.
  const prevTodoStartRef = useRef(todo.timer_started_at);
  useEffect(() => {
    const prev = prevTodoStartRef.current;
    prevTodoStartRef.current = todo.timer_started_at;
    if (prev === todo.timer_started_at || !startOverrideISO) return;
    const same = (a: string | null | undefined, b: string | null | undefined) =>
      !!a && !!b && new Date(a).getTime() === new Date(b).getTime();
    const ownWrite = !!todo.timer_started_at && writtenStartsRef.current.has(new Date(todo.timer_started_at).getTime());
    if (!same(todo.timer_started_at, startOverrideISO) && !ownWrite) {
      setStartOverrideISO(null);
      savedStartRef.current = null;
    }
  }, [todo.timer_started_at, startOverrideISO]);

  // "Don't save" asks twice; the armed state lapses on its own.
  useEffect(() => {
    if (!discardArmed) return;
    const id = setTimeout(() => setDiscardArmed(false), 3000);
    return () => clearTimeout(id);
  }, [discardArmed]);

  // Mirror the typed end into the draft store (cleared the moment a stop is sent).
  useEffect(() => {
    const key = endDraftKey(todo);
    if (endEditedByUser && forgottenEndInput) {
      endDrafts.set(key, { input: forgottenEndInput, edited: true, dayOffset: endDayOffset });
    } else {
      endDrafts.delete(key);
    }
  }, [todo.id, todo.timer_started_at, endEditedByUser, forgottenEndInput, endDayOffset]);

  // Seed the forgotten-timer editor with the suggested HH:mm whenever the
  // suggestion is available and the user hasn't typed their own value yet.
  // Re-seeds when the suggestion changes (e.g. plan window updated) but never
  // clobbers a value the user is currently editing.
  useEffect(() => {
    // Same-day suggestion is the live clock: leave the input empty so the
    // button always means "now" instead of freezing the time it first showed.
    if (!suggestedEndLabel || !crossedDay) return;
    setForgottenEndInput((prev) => (prev ? prev : suggestedEndLabel));
  }, [suggestedEndLabel, crossedDay]);

  // Partial slider (< 100%) → primary becomes "Record" and saves progress without
  // completing. At 100% (default), "Complete" still means fully done.
  const isRecordingPartial = progressTouched && completionProgress < 100;

  // The end time typed into either editor, as a real Date, or null when it is
  // empty / not a valid HH:mm / not after the start / in the future. It is
  // anchored to the day chosen in the stepper (0 = today, 1 = yesterday …); an
  // end that isn't after the start rolls forward one day (overnight), and one
  // that then lands in the future is rejected rather than saved.
  const parsedTypedEnd: Date | null = (() => {
    if (!startedDate) return null;
    const hm = /^(\d{1,2}):(\d{2})$/.exec(forgottenEndInput.trim());
    if (!hm) return null;
    const hours = Number(hm[1]);
    const minutes = Number(hm[2]);
    if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
    const end = new Date(now);
    end.setDate(end.getDate() - effectiveEndDayOffset);
    end.setHours(hours, minutes, 0, 0);
    if (end.getTime() <= startedAt) end.setDate(end.getDate() + 1);
    if (end.getTime() <= startedAt || end.getTime() > now + 60_000) return null;
    return end;
  })();
  const hasTypedEnd = endEditedByUser && forgottenEndInput.trim() !== '';
  // The user typed something that cannot be used: block the End buttons instead
  // of quietly saving "now".
  const endInvalid = hasTypedEnd && !parsedTypedEnd;
  const typedElapsedSec = parsedTypedEnd
    ? Math.max(60, Math.floor((parsedTypedEnd.getTime() - startedAt - totalPaused) / 1000))
    : null;

  const clearEndDraft = useCallback(() => { endDrafts.delete(endDraftKey(todo)); }, [todo.id, todo.timer_started_at]);

  const handleComplete = useCallback(() => {
    clearEndDraft();
    onComplete(sessionWorkingSec, 100, ...noteArgs());
  }, [onComplete, sessionWorkingSec, clearEndDraft]);

  // 阶段性结束 / Record：保存本段计入历史、结束本轮计时器，任务仍开放。进度封顶 99%
  // （与「完成任务」区分开）。若用户没动滑块，保留任务原有进度，避免凭空抬到 99%。
  const handleContinueLater = useCallback(() => {
    const nextProgress = progressTouched
      ? Math.min(99, completionProgress)
      : Math.max(0, Math.min(99, todo.progress || 0));
    clearEndDraft();
    onSaveAndContinue(sessionWorkingSec, nextProgress, ...noteArgs());
  }, [completionProgress, progressTouched, todo.progress, onSaveAndContinue, sessionWorkingSec, clearEndDraft]);

  const handlePrimaryEndAction = useCallback(() => {
    if (isRecordingPartial) handleContinueLater();
    else handleComplete();
  }, [isRecordingPartial, handleContinueLater, handleComplete]);

  const handleFinishAtSuggestion = useCallback((completed: boolean) => {
    if (!onFinishAt || !startedDate) return;
    // The typed end wins; an empty input falls back to the auto-suggestion. A
    // typed-but-unusable value never reaches here (End buttons are disabled).
    const chosenEndDate = parsedTypedEnd ?? (forgottenEndInput.trim() ? null : suggestedEndDate);
    if (!chosenEndDate) return;

    const chosenElapsedSec = Math.max(
      60,
      Math.floor((chosenEndDate.getTime() - startedAt - totalPaused) / 1000)
    );

    // When NOT completing (e.g. closing a forgotten timer), never fabricate a
    // 100%-but-unfinished state from the default slider — that muddies the
    // resume gating. Keep the task's existing progress unless the user dragged
    // the slider, and cap at 99% to stay distinct from "complete".
    const nextProgress = completed
      ? 100
      : progressTouched
        ? Math.min(99, completionProgress)
        : Math.max(0, Math.min(99, todo.progress || 0));
    clearEndDraft();
    if (startOverrideISO) {
      onFinishAt(chosenElapsedSec, nextProgress, completed, chosenEndDate.toISOString(), noteRef.current || undefined, startOverrideISO);
    } else {
      onFinishAt(chosenElapsedSec, nextProgress, completed, chosenEndDate.toISOString(), ...noteArgs());
    }
  }, [
    startOverrideISO,
    completionProgress,
    progressTouched,
    todo.progress,
    onFinishAt,
    suggestedEndDate,
    forgottenEndInput,
    parsedTypedEnd,
    startedDate,
    startedAt,
    totalPaused,
    clearEndDraft,
  ]);

  // The End buttons in the stop panel: with a user-typed end time they close the
  // session at that time (onFinishAt); otherwise they keep meaning "now".
  const hasEditedEnd = hasTypedEnd && !!onFinishAt;
  const handleEndPrimary = useCallback(() => {
    if (endInvalid) return;
    if (hasEditedEnd) handleFinishAtSuggestion(!isRecordingPartial);
    else handlePrimaryEndAction();
  }, [endInvalid, hasEditedEnd, isRecordingPartial, handleFinishAtSuggestion, handlePrimaryEndAction]);
  const handleEndPhase = useCallback(() => {
    if (endInvalid) return;
    if (hasEditedEnd) handleFinishAtSuggestion(false);
    else handleContinueLater();
  }, [endInvalid, hasEditedEnd, handleFinishAtSuggestion, handleContinueLater]);

  // Checking the editable "Ends at HH:mm" must actually STOP the timer at that
  // time — not merely tweak plan_ended_at while the clock keeps running. It
  // ends the session at the typed moment (logging it via onFinishAt).
  const handleStopAtEndTime = useCallback((hm: string) => {
    const trimmed = hm.trim();
    if (!trimmed || !startedDate) return;
    const anchorISO = todo.timer_started_at
      ?? (Number.isFinite(startedAt) ? new Date(startedAt).toISOString() : null);
    if (!anchorISO) return;
    const startHM = `${String(startedDate.getHours()).padStart(2, '0')}:${String(startedDate.getMinutes()).padStart(2, '0')}`;
    const fallbackDateStr = `${startedDate.getFullYear()}-${String(startedDate.getMonth() + 1).padStart(2, '0')}-${String(startedDate.getDate()).padStart(2, '0')}`;
    const span = buildTimerSpanISO(startHM, trimmed, { anchorISO, fallbackDateStr });
    if (!span) return;
    const endDate = new Date(span.endISO);
    const elapsedSec = Math.max(60, Math.floor((endDate.getTime() - startedAt - totalPaused) / 1000));
    if (onFinishAt) {
      const nextProgress = progressTouched
        ? Math.min(99, completionProgress)
        : Math.max(0, Math.min(99, todo.progress || 0));
      clearEndDraft();
      onFinishAt(elapsedSec, nextProgress, false, endDate.toISOString());
    } else if (onUpdateEndTime) {
      onUpdateEndTime(endDate.toISOString());
    }
  }, [
    todo.timer_started_at,
    todo.progress,
    startedAt,
    startedDate,
    totalPaused,
    onFinishAt,
    onUpdateEndTime,
    completionProgress,
    progressTouched,
    clearEndDraft,
  ]);

  // Discarding a session just closes it: no withered tree, no guilt screen.
  const handleCancel = useCallback(() => {
    clearEndDraft();
    onCancel();
  }, [onCancel, clearEndDraft]);

  const stageInfo = TREE_STAGES[currentStage];

  // Worked-so-far label for quiet context on the rest screen.
  const workedLabel = (() => {
    const wH = Math.floor(sessionDisplaySec / 3600);
    const wM = Math.floor((sessionDisplaySec % 3600) / 60);
    if (wH > 0) return wM > 0 ? `${wH}h ${wM}m` : `${wH}h`;
    return `${wM}m`;
  })();

  // ── Dedicated REST screen ──
  // When paused, the focus chrome (ring, tree, stop/complete flow) is the wrong
  // mental model — the user is taking a breather, not finishing. Render a calm,
  // breathing rest card instead: big break time, one obvious Resume action.
  if (isPaused && !previewMode && layout === 'c') {
    return (
      <div
        className="fixed inset-0 z-[80] cursor-pointer overflow-hidden animate-fade-in backdrop-blur-md"
        style={{ backgroundColor: 'hsl(var(--overlay-backdrop))' }}
        onClick={() => onMinimize()}
      >
        <div className="absolute inset-0 pointer-events-none">
          <div
            className="absolute left-1/2 top-1/2 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl"
            style={{ backgroundColor: colorWithAlpha(treeColor, 0.06) }}
          />
        </div>

        <div className="relative z-10 flex min-h-full items-center justify-center px-4 py-6 sm:px-6 sm:py-8">
          <div
            className="w-full max-w-[360px] rounded-[32px] border border-border/60 bg-[hsl(var(--surface-contrast)/0.97)] px-6 py-8 shadow-[0_18px_54px_hsl(var(--foreground)/0.15)] backdrop-blur-xl sm:max-w-[376px]"
            onClick={e => e.stopPropagation()}
          >
            {/* Eyebrow */}
            <div className="flex items-center justify-center gap-2">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60" style={{ backgroundColor: treeColor }} />
                <span className="relative inline-flex h-2 w-2 rounded-full" style={{ backgroundColor: treeColor }} />
              </span>
              <span className="text-footnote font-medium text-muted-foreground/70">
                {lang === 'zh' ? '休息中' : 'On a break'}
              </span>
            </div>

            {/* Breathing circle with the rest time at its heart */}
            <div className="mt-7 flex justify-center">
              <div className="relative flex h-[180px] w-[180px] items-center justify-center">
                {/* breathing rings */}
                <span
                  className="absolute inset-0 rounded-full border"
                  style={{ borderColor: colorWithAlpha(treeColor, 0.18), animation: 'breathe 4s ease-in-out infinite' }}
                />
                <span
                  className="absolute inset-[14px] rounded-full border"
                  style={{ borderColor: colorWithAlpha(treeColor, 0.12), animation: 'breathe 4s ease-in-out infinite 0.4s' }}
                />
                <div
                  className="absolute inset-[26px] rounded-full"
                  style={{ background: `radial-gradient(circle at 50% 45%, ${colorWithAlpha(treeColor, 0.14)}, transparent 70%)` }}
                />
                <div className="relative z-10 flex flex-col items-center">
                  <span className="text-[40px] font-light leading-none tabular-nums text-foreground/90">
                    {restSec >= 3600
                      ? `${Math.floor(restSec / 3600)}:${pad(Math.floor((restSec % 3600) / 60))}:${pad(restSec % 60)}`
                      : `${pad(Math.floor(restSec / 60))}:${pad(restSec % 60)}`}
                  </span>
                  <span className="mt-2 text-footnote text-muted-foreground/60">
                    {lang === 'zh'
                      ? `超过 ${LONG_BREAK_MINUTES} 分钟会自动结束`
                      : `Ends on its own after ${LONG_BREAK_MINUTES} min`}
                  </span>
                </div>
              </div>
            </div>

            {/* Task context — quiet, the break is the focus now */}
            <div className="mt-6 text-center">
              <p className="text-footnote font-medium leading-snug text-foreground/80">
                {todo.title}
              </p>
              <p className="mt-1.5 text-caption tabular-nums text-muted-foreground/45">
                {lang === 'zh' ? `本次已专注 ${workedLabel}` : `${workedLabel} focused so far`}
                {accumulatedLabel && (lang === 'zh' ? ` · 累计 ${accumulatedLabel}` : ` · ${accumulatedLabel} total`)}
              </p>
            </div>

            {/* Resume — the one obvious action */}
            <button
              onClick={handlePauseResume}
              className="mt-7 flex h-14 w-full items-center justify-center gap-2.5 rounded-full text-subhead font-semibold text-white/95 transition-all hover:brightness-[0.97] active:brightness-[0.93]"
              style={{
                backgroundColor: treeColor,
                boxShadow: `0 6px 20px ${colorWithAlpha(treeColor, 0.32)}`,
              }}
            >
              <Play size={18} className="fill-current" />
              {lang === 'zh' ? '继续专注' : 'Resume focus'}
            </button>

            {/* Secondary actions — calm, low-emphasis */}
            <div className="mt-3 flex items-center justify-center gap-5">
              <button
                onClick={() => onMinimize()}
                className="text-footnote font-medium text-muted-foreground/55 transition-colors hover:text-foreground/75"
              >
                {lang === 'zh' ? '收起' : 'Minimize'}
              </button>
              <span className="h-3 w-px bg-border/60" />
              <button
                onClick={handleCancel}
                className="text-footnote font-medium text-destructive/55 transition-colors hover:text-destructive/80"
              >
                {lang === 'zh' ? '放弃本次' : 'Discard'}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }


  const dayStepper = startedDaysAgo > 0 ? (
    <span className="inline-flex min-w-0 flex-1 items-center justify-between gap-0.5 rounded-full bg-secondary px-1 py-0.5 sm:flex-none sm:justify-center sm:px-1 sm:py-[1px]">
      <button
        type="button"
        onClick={() => setEndDayOffset(Math.min(startedDaysAgo, effectiveEndDayOffset + 1))}
        disabled={effectiveEndDayOffset >= startedDaysAgo}
        className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground disabled:opacity-30 disabled:hover:text-muted-foreground sm:h-5 sm:w-5"
        aria-label={lang === 'zh' ? '往前一天' : 'Earlier day'}
      >
        <ChevronLeft size={14} />
      </button>
      <span className="min-w-0 flex-1 truncate px-1 text-center text-caption font-semibold text-muted-foreground sm:min-w-[46px] sm:flex-none sm:text-caption">
        {dayLabelForOffset(effectiveEndDayOffset)}
      </span>
      <button
        type="button"
        onClick={() => setEndDayOffset(Math.max(0, effectiveEndDayOffset - 1))}
        disabled={effectiveEndDayOffset <= 0}
        className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground disabled:opacity-30 disabled:hover:text-muted-foreground sm:h-5 sm:w-5"
        aria-label={lang === 'zh' ? '往后一天' : 'Later day'}
      >
        <ChevronRight size={14} />
      </button>
    </span>
  ) : null;
  const nowHM = `${pad(new Date(now).getHours())}:${pad(new Date(now).getMinutes())}`;
  const resetEndToNow = () => {
    setEndEditedByUser(false);
    setForgottenEndInput(crossedDay && suggestedEndLabel ? suggestedEndLabel : '');
    setEndDayOffset(null);
    setEditingStart(false);
  };
  const startEndEdit = () => {
    setForgottenEndInput(forgottenEndInput || (crossedDay && suggestedEndLabel ? suggestedEndLabel : nowHM));
    if (!crossedDay) setEndDayOffset(0);
    setEndEditedByUser(true);
  };

  // ── Correcting the start ("I only started the timer at 4 but began at 2") ──
  const hmOf = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const originalStartMs = getStartedAtMs(todo.timer_started_at, startedAt);
  const startedDayOffset = (() => {
    if (!startedDate) return 0;
    const s0 = new Date(startedDate.getFullYear(), startedDate.getMonth(), startedDate.getDate()).getTime();
    const n = new Date(now);
    return Math.max(0, Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime() - s0) / 86400000));
  })();
  const startLabel = startedDate
    ? `${startedDayOffset > 0 ? `${dayLabelForOffset(startedDayOffset)} ` : ''}${hmOf(startedDate)}`
    : '';
  // One tap on "Started 16:00" opens a row of chips (−1 h, −15, −5, +5 min);
  // a chip that would break the bounds is disabled rather than explained.
  const START_STEPS = [-60, -15, -5, 5] as const;
  const shiftStart = (deltaMin: number, endMs: number | null) => shiftEditedStart({
    startMs: startedAt,
    deltaMin,
    originalStartMs,
    now,
    pausedMs: totalPaused,
    endMs,
  });
  const closeStartEditor = () => setStartEditorOpen(false);
  // Writes go out one after another, so the last chip tapped is the start saved.
  const saveStart = (iso: string) => {
    if (!onUpdateStartTime || savedStartRef.current === iso) return;
    moveFocusTargetStart(todo.id, savedStartRef.current ?? todo.timer_started_at, iso);
    savedStartRef.current = iso;
    writtenStartsRef.current.add(new Date(iso).getTime());
    const prev = startWriteRef.current ?? Promise.resolve();
    startWriteRef.current = prev.then(() => onUpdateStartTime(iso)).catch(() => {});
  };
  // Running: each chip moves the start at once and saves it to the task.
  // "What did you do?": the start travels with the stop itself (onFinishAt).
  const applyStartShift = (deltaMin: number, endMs: number | null, persist: boolean) => {
    const r = shiftStart(deltaMin, endMs);
    if (!r.ok) return;
    const iso = new Date(r.startMs).toISOString();
    setStartOverrideISO(iso);
    if (persist) saveStart(iso);
  };
  // A running start edit may still be on its way: stop only once it has landed,
  // or the guarded stop would not find the session it expects.
  const afterStartWrite = (fn: () => void) => {
    const pending = startWriteRef.current;
    if (pending) void pending.then(fn);
    else fn();
  };

  // ── Ring (a) and sheet (b) layouts ──
  // The running view holds only the task, the elapsed time, Pause and Finish.
  // Finish turns the same card into the one finish screen: start and end as
  // time fields you can type into right there, the live duration, "What did
  // you do?", "Task is done" and Save. No "change" link, no second step.
  const renderCoreLayout = () => {
    const zh = lang === 'zh';
    // Phones get the small sheet; `?timer=page` keeps the full journal page to compare.
    const journal = isPhone && !previewMode && journalTimerRequested();
    const isSheet = layout === 'b' && !journal;
    const clockFor = (sec: number) => {
      const h = Math.floor(sec / 3600);
      const m = Math.floor((sec % 3600) / 60);
      const s2 = sec % 60;
      return h > 0 ? `${h}:${pad(m)}:${pad(s2)}` : `${pad(m)}:${pad(s2)}`;
    };
    const clock = clockFor(sessionDisplaySec);
    const shownSec = typedElapsedSec ?? sessionDisplaySec;
    const canEditEnd = !!onFinishAt && !previewMode;
    // An overnight timer closes at the suggested end unless the user picks another.
    const usesSuggestedEnd = crossedDay && canEditEnd && !!suggestedEndDate;
    const coarse = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)')?.matches;
    const canEditStartFinish = !!onFinishAt && !previewMode && !!todo.timer_started_at;

    // The start typed on the finish screen, checked against the chosen end.
    const startCheck = startInput != null && canEditStartFinish
      ? resolveEditedStart({ hm: startInput, originalStartMs, now, pausedMs: totalPaused, endMs: parsedTypedEnd ? parsedTypedEnd.getTime() : null })
      : null;
    const startInvalid = !!startCheck && !startCheck.ok;
    const endEmpty = canEditEnd && endEditedByUser && forgottenEndInput.trim() === '';
    const timesBlocked = endInvalid || startInvalid || endEmpty;
    const onStartInput = (value: string) => {
      setStartInput(value);
      const r = resolveEditedStart({ hm: value, originalStartMs, now, pausedMs: totalPaused, endMs: parsedTypedEnd ? parsedTypedEnd.getTime() : null });
      if (r.ok) setStartOverrideISO(new Date(r.startMs).toISOString());
    };
    const onEndInput = (value: string) => {
      if (!endEditedByUser && !crossedDay) setEndDayOffset(0);
      setForgottenEndInput(value);
      setEndEditedByUser(true);
    };
    const endValue = endEditedByUser
      ? forgottenEndInput
      : (crossedDay && suggestedEndLabel ? (forgottenEndInput || suggestedEndLabel) : nowHM);
    const startValue = startInput ?? (startedDate ? hmOf(startedDate) : '');
    // Untouched, "Task is done" follows the rule in defaultTaskDone (and the live duration).
    const markDone = markDoneChoice ?? defaultTaskDone({
      elapsedSec: shownSec,
      chosenTargetMin: targetChosen ? target : undefined,
      plannedMin: plannedMinutes(todo),
    });

    const save = () => {
      if (timesBlocked || previewMode) return;
      afterStartWrite(() => {
        if (hasEditedEnd || usesSuggestedEnd || (startOverrideISO && onFinishAt)) handleFinishAtSuggestion(markDone);
        else if (markDone) handleComplete();
        else handleContinueLater();
      });
    };
    const keepGoing = () => {
      setFinishing(false);
      setDiscardArmed(false);
      closeStartEditor();
      if (startOverrideISO) saveStart(startOverrideISO);
    };
    const canEditStartRunning = !!onUpdateStartTime && !previewMode && !!todo.timer_started_at;
    const stepLabel = (d: number) => {
      const sign = d < 0 ? '−' : '+';
      const abs = Math.abs(d);
      if (abs >= 60) return `${sign}${abs / 60}${zh ? '小时' : 'h'}`;
      return `${sign}${abs}${zh ? '分' : 'm'}`;
    };
    // The chips under "Started 16:00": tap to move the start, then Done (or Reset).
    const startChips = (endMs: number | null, persist: boolean, trailing: ReactNode) => (
      <div
        data-testid="focus-start-chips"
        role="group"
        aria-label={zh ? '调整开始时间' : 'Move the start'}
        className={cn('flex flex-wrap items-center gap-1', !isSheet && !finishing && 'justify-center')}
      >
        {START_STEPS.map(d => {
          const ok = shiftStart(d, endMs).ok;
          return (
            <button
              key={d}
              type="button"
              disabled={!ok}
              onClick={() => applyStartShift(d, endMs, persist)}
              aria-label={zh ? `开始时间${d < 0 ? '提前' : '推后'} ${Math.abs(d)} 分钟` : `Start ${Math.abs(d)} min ${d < 0 ? 'earlier' : 'later'}`}
              className="flex h-11 min-w-[44px] items-center justify-center px-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-35"
            >
              <span className="rounded-full bg-foreground/5 px-2.5 py-1 text-footnote tabular-nums text-foreground/80">{stepLabel(d)}</span>
            </button>
          );
        })}
        {trailing}
      </div>
    );
    // A quiet "Started 15:30 ›" under the title; tapping it opens the chips.
    const startLine = canEditStartRunning ? (
      <div className={cn('flex', !isSheet && 'justify-center')}>
        <button
          type="button"
          data-testid="focus-start-line"
          aria-expanded={startEditorOpen}
          onClick={() => setStartEditorOpen(v => !v)}
          aria-label={zh ? `开始于 ${startLabel}，修改开始时间` : `Started ${startLabel}, change the start time`}
          className={cn(
            'flex h-11 items-center gap-0.5 rounded-full font-handwriting text-footnote tabular-nums text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            isSheet ? '-ml-1 px-1' : 'px-3',
          )}
        >
          <span>{zh ? `开始于 ${startLabel}` : `Started ${startLabel}`}</span>
          <ChevronRight size={14} aria-hidden className={cn('transition-transform motion-reduce:transition-none', startEditorOpen && 'rotate-90')} />
        </button>
      </div>
    ) : null;
    const doneButton = (
      <button
        type="button"
        onClick={closeStartEditor}
        className="flex h-11 min-w-[44px] items-center justify-center rounded-full px-2 text-footnote font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {zh ? '好' : 'Done'}
      </button>
    );
    const runningStartChips = canEditStartRunning && startEditorOpen && !finishing
      ? startChips(null, true, doneButton)
      : null;

    // ── "About how long?" (learned from Forest: set the length, watch it grow toward it) ──
    const forest = getForestVariant();
    const canEditTarget = !previewMode && !!todo.timer_started_at;
    // a / b: on the "Started 10:00" line ("about 30m"); c: beside the clock instead of "focused" ("of ~30m").
    const targetWords = (() => {
      if (target == null) return zh ? '不限时长' : 'open';
      const over = growth.overSec >= 60 ? ` · ${formatOvertime(growth.overSec, zh)}` : '';
      if (growth.reached) {
        // Over: the full ring and tree already say "grown"; beside "Started 10:00" only "+12m" fits one line.
        if (forest === 'c') return `${formatTarget(target, zh)}${over}`;
        return over ? formatOvertime(growth.overSec, zh) : `${formatTarget(target, zh)} ${zh ? '长成了' : 'grown'}`;
      }
      if (forest === 'c') return zh ? `/ ${formatTarget(target, zh)}` : `of ${formatTarget(target)}`;
      return zh ? formatTarget(target, zh) : `about ${chipLabel(target)}`;
    })();
    const targetLabel = canEditTarget ? (
      <button
        type="button"
        data-testid="focus-target-line"
        aria-expanded={targetEditorOpen}
        onClick={() => setTargetEditorOpen(v => !v)}
        aria-label={zh
          ? `${targetWords}${target != null && growth.overSec >= 60 ? `（目标${formatTarget(target, zh)}）` : ''}，修改大约时长`
          : `${targetWords}${target != null && growth.overSec >= 60 ? ` past ${formatTarget(target)}` : ''}, change about how long`}
        className="-mx-1 flex h-11 items-center gap-0.5 rounded-full px-1 font-handwriting text-footnote tabular-nums text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span>{targetWords}</span>
        <ChevronRight size={12} aria-hidden className={cn('transition-transform motion-reduce:transition-none', targetEditorOpen && 'rotate-90')} />
      </button>
    ) : null;
    const runningTargetChips = canEditTarget && targetEditorOpen && !finishing ? (
      <TargetChips
        todo={todo}
        target={target}
        zh={zh}
        onPick={(m) => setTarget(m)}
        trailing={(
          <button
            type="button"
            onClick={() => setTargetEditorOpen(false)}
            className="flex h-11 min-w-[44px] items-center justify-center rounded-full px-2 text-footnote font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {zh ? '好' : 'Done'}
          </button>
        )}
      />
    ) : null;
    // b: the tree grows inside a faint pencil outline of the full tree it is heading for.
    const ghostTree = (size: number) => (
      <span data-testid="focus-ghost-tree" className="relative flex flex-shrink-0 items-center justify-center" style={{ width: size, height: size }}>
        <DoodleTree stage={3} color="currentColor" size={size} wobble={false} className="absolute inset-0 text-muted-foreground opacity-25" />
        <DoodleTree stage={currentStage} bonus={growth.bonus} color={isPaused ? 'currentColor' : treeColor} size={size} muted={isPaused} wobble={false} className={cn('relative', stageAnimating && 'animate-scale-in motion-reduce:animate-none')} />
      </span>
    );
    // Finish: the tree stays at the stage it reached, with one kind, honest line.
    const finishGrowth = focusGrowth(shownSec, target);
    const finishWords = finishLine(shownSec, target, zh);
    const discard = () => {
      if (previewMode) return;
      if (!discardArmed) { setDiscardArmed(true); return; }
      clearEndDraft();
      onCancel();
    };
    const openFinish = () => { setFinishing(true); setDiscardArmed(false); setStartInput(null); closeStartEditor(); };

    const pausedLine = isPaused
      ? (zh
        ? `休息中 · ${formatElapsedShort(restSec, lang)} · 超过 ${LONG_BREAK_MINUTES} 分钟会自动结束`
        : `On a break · ${formatElapsedShort(restSec, lang)} · ends on its own after ${LONG_BREAK_MINUTES} min`)
      : null;
    const forgottenLine = !isPaused && looksForgotten && canEditEnd
      ? (zh
        ? (dayOffsetLabel ? `可能从${dayOffsetLabel}起忘了结束？` : '可能忘记结束了？')
        : (dayOffsetLabel ? `Left running since ${dayOffsetLabel.toLowerCase()}?` : 'Left running?'))
      : null;

    const ringStroke = isPaused ? 'hsl(var(--muted-foreground))' : treeColor;
    const miniRing = (size: number) => (
      <span className="relative flex flex-shrink-0 items-center justify-center" style={{ width: size, height: size }}>
        <svg viewBox="40 40 184 184" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
          <path d={COMPACT_RING_PATH} fill="none" stroke="hsl(var(--focus-track))" strokeWidth={12} strokeLinecap="round" strokeLinejoin="round" />
          <path
            data-testid="focus-ring-progress"
            data-progress={Math.round(progressPct)}
            d={COMPACT_RING_PATH}
            pathLength={100}
            fill="none"
            stroke={ringStroke}
            strokeWidth={12}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={100}
            strokeDashoffset={ringOffset}
            className="transition-[stroke-dashoffset] duration-1000 ease-out motion-reduce:transition-none"
          />
        </svg>
        <DoodleTree stage={currentStage} bonus={growth.bonus} color={isPaused ? 'currentColor' : treeColor} size={Math.round(size * 0.55)} muted={isPaused} wobble={false} />
      </span>
    );

    const minimizeButton = (
      <button
        type="button"
        onClick={() => onMinimize()}
        aria-label={zh ? '收起' : 'Minimize'}
        className="-mr-2 flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronDown size={18} />
      </button>
    );

    const runningActions = (
      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={handlePauseResume}
          className="flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full text-footnote font-medium text-foreground/75 transition-colors hover:bg-foreground/5 hover:text-foreground"
        >
          {isPaused ? <Play size={15} /> : <Pause size={15} />}
          <span>{isPaused ? (zh ? '继续' : 'Resume') : (zh ? '暂停' : 'Pause')}</span>
        </button>
        <button
          type="button"
          data-testid="focus-finish"
          onClick={openFinish}
          className="flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full bg-primary text-footnote font-semibold text-primary-foreground transition-[filter] hover:brightness-105"
        >
          <Square size={12} className="fill-current" />
          <span>{zh ? '结束' : 'Finish'}</span>
        </button>
      </div>
    );

    const quietLine = (pausedLine || forgottenLine) && (
      <p className={cn('mt-1 font-handwriting text-footnote text-muted-foreground', !isSheet && 'text-center')}>
        {pausedLine || forgottenLine}
      </p>
    );

    const timeField = 'h-11 min-w-0 appearance-none rounded-none border-0 border-b border-foreground/20 bg-transparent px-0.5 font-serif text-body tabular-nums text-foreground outline-none focus:border-primary focus:ring-0 aria-[invalid=true]:border-destructive [&::-webkit-calendar-picker-indicator]:opacity-40';
    const timeError = (() => {
      if (startCheck && 'reason' in startCheck) {
        if (startCheck.reason === 'too-early') {
          const hm = hmOf(new Date(startCheck.earliestMs));
          return zh ? `开始时间最早 ${hm}。` : `Start can't be earlier than ${hm}.`;
        }
        if (startCheck.reason === 'after-end') return zh ? '开始时间要早于结束时间。' : 'Start must be before the end.';
        return zh ? '请填写开始时间。' : 'Enter a start time.';
      }
      if (endEmpty) return zh ? '请填写结束时间。' : 'Enter an end time.';
      if (endInvalid) return zh ? '结束时间需晚于开始时间，且不能是未来。' : 'End must be after the start and not in the future.';
      return null;
    })();

    const finishStep = (
      <div data-testid="focus-finish-step">
        <p className="font-serif text-footnote font-semibold leading-snug text-foreground/85 break-words">
          {todo.title}
          <span data-testid="focus-finish-duration" className="font-normal tabular-nums text-muted-foreground"> · {formatElapsedShort(shownSec, lang)}</span>
        </p>
        {/* Start and end are typed right here; the duration follows them live. */}
        <div data-testid="focus-finish-times" className="mt-0.5 flex flex-wrap items-center gap-x-2">
          {canEditStartFinish ? (
            <>
              {startedDayOffset > 0 && <span className="text-footnote text-muted-foreground">{dayLabelForOffset(startedDayOffset)}</span>}
              <input
                type="time"
                data-testid="focus-start-time"
                aria-label={zh ? '开始时间' : 'Start time'}
                aria-invalid={startInvalid}
                value={startValue}
                onChange={e => onStartInput(e.target.value)}
                className={timeField}
              />
            </>
          ) : (
            <span className="font-serif text-body tabular-nums text-foreground/85">{startLabel}</span>
          )}
          <span aria-hidden className="text-footnote text-muted-foreground">–</span>
          {canEditEnd ? (
            <>
              {dayStepper}
              <input
                type="time"
                data-testid="focus-end-time"
                aria-label={zh ? '结束时间' : 'End time'}
                aria-invalid={endInvalid || endEmpty}
                value={endValue}
                onChange={e => onEndInput(e.target.value)}
                className={timeField}
              />
              {endEditedByUser && (
                <button
                  type="button"
                  onClick={resetEndToNow}
                  className="flex h-11 items-center px-1.5 text-footnote font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  {crossedDay ? (zh ? '还原' : 'Reset') : (zh ? '现在' : 'Now')}
                </button>
              )}
            </>
          ) : (
            <span className="font-serif text-body text-foreground/85">{zh ? '现在' : 'now'}</span>
          )}
        </div>
        {timeError && (
          <p role="alert" className="text-caption leading-snug text-destructive">{timeError}</p>
        )}
        {finishWords && (
          <p data-testid="focus-finish-growth" data-stage={finishGrowth.stage} className="mt-1 flex items-center gap-1.5 font-handwriting text-footnote leading-snug text-muted-foreground">
            <DoodleTree stage={finishGrowth.stage} bonus={finishGrowth.bonus} color={treeColor} size={22} wobble={false} />
            <span>{finishWords}</span>
          </p>
        )}
        <label htmlFor={`focus-note-${todo.id}`} className="mt-2 block font-handwriting text-title3 font-normal text-foreground">
          {zh ? '做了什么？' : 'What did you do?'}
        </label>
        <input
          id={`focus-note-${todo.id}`}
          value={note}
          onChange={e => setNote(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); save(); }
          }}
          autoFocus={!coarse}
          maxLength={200}
          placeholder={zh ? '一句话，可不填' : 'One line, optional'}
          className="mt-1 h-11 w-full appearance-none rounded-none border-0 border-b border-foreground/20 bg-transparent px-0 font-serif text-body text-foreground outline-none placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none focus:ring-0"
        />
        <button
          type="button"
          role="checkbox"
          aria-checked={markDone}
          onClick={() => setMarkDoneChoice(!markDone)}
          className="-ml-1 mt-1 flex h-11 items-center gap-2 px-1 text-footnote text-foreground/80"
        >
          <span
            className={cn(
              'flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full border transition-colors',
              markDone ? 'border-primary bg-primary text-primary-foreground' : 'border-foreground/35',
            )}
          >
            {markDone && <Check size={12} strokeWidth={2.6} />}
          </span>
          {zh ? '任务完成了' : 'Task is done'}
        </button>
        <div className="mt-1 flex items-center gap-1">
          <button
            type="button"
            onClick={discard}
            className={cn(
              'flex h-11 items-center rounded-full px-2 text-footnote transition-colors',
              discardArmed ? 'font-medium text-destructive' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {discardArmed ? (zh ? '再点一次放弃' : 'Tap again to discard') : (zh ? '不保存' : "Don't save")}
          </button>
          <button
            type="button"
            onClick={keepGoing}
            className="ml-auto flex h-11 items-center rounded-full px-3 text-footnote text-muted-foreground transition-colors hover:text-foreground"
          >
            {zh ? '继续计时' : 'Keep going'}
          </button>
          <button
            type="button"
            data-testid="focus-save"
            onClick={save}
            disabled={timesBlocked}
            className="flex h-11 min-w-[112px] items-center justify-center gap-1.5 rounded-full bg-primary px-5 text-footnote font-semibold text-primary-foreground transition-[filter] hover:brightness-105 disabled:opacity-40"
          >
            <Check size={15} strokeWidth={2.4} />
            {zh ? '保存' : 'Save'}
          </button>
        </div>
      </div>
    );

    if (journal && !finishing) {
      return (
        <FocusJournalPage
          title={todo.title}
          tag={tag}
          color={treeColor}
          clock={clock}
          progressPct={progressPct}
          stage={currentStage}
          isPaused={isPaused}
          quietLine={pausedLine || forgottenLine}
          startSlot={<div className="flex flex-col items-center">{startLine}{runningStartChips}</div>}
          zh={zh}
          onPauseResume={handlePauseResume}
          onFinish={openFinish}
          onMinimize={() => onMinimize()}
        />
      );
    }

    if (isSheet) {
      return (
        <div className="fixed inset-0 z-[80]" data-testid="focus-backdrop" onClick={() => onMinimize()}>
          <DoodleWobbleDefs />
          <section
            role="dialog"
            aria-label={todo.title}
            data-testid="focus-panel"
            data-layout="b"
            data-step={finishing ? 'finish' : 'running'}
            onClick={e => e.stopPropagation()}
            className="absolute inset-x-3 bottom-[calc(max(4.75rem,calc(4.25rem+env(safe-area-inset-bottom)))+var(--today-switcher-h,0px))] mx-auto max-h-[calc(100dvh-7rem)] max-w-[420px] overflow-y-auto overscroll-contain rounded-2xl bg-[hsl(var(--surface-contrast))] px-4 pb-2 pt-3 shadow-[0_10px_36px_hsl(var(--foreground)/0.18)] animate-in fade-in-0 slide-in-from-bottom-3 duration-200 motion-reduce:animate-none md:bottom-6 md:left-auto md:right-6 md:mx-0 md:w-[380px]"
          >
            {finishing ? finishStep : (
              <>
                <div className="flex items-start gap-3" data-forest={forest}>
                  <span className={cn('mt-0.5', isPaused && 'text-muted-foreground')}>{forest === 'b' ? ghostTree(44) : miniRing(44)}</span>
                  <div className="min-w-0 flex-1">
                    <h2 className="font-serif text-subhead font-semibold leading-snug text-foreground break-words">{todo.title}</h2>
                    <p className="flex flex-wrap items-baseline gap-x-2">
                      <span data-testid="focus-clock" className={cn('font-serif text-title2 font-normal tabular-nums', isPaused ? 'text-muted-foreground' : 'text-foreground/85')}>{clock}</span>
                      {forest === 'c' && targetLabel
                        ? targetLabel
                        : <span className="font-handwriting text-footnote text-muted-foreground">{zh ? '已专注' : 'focused'}</span>}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-1.5">
                      {startLine}
                      {forest !== 'c' && targetLabel}
                    </div>
                  </div>
                  {minimizeButton}
                </div>
                {runningTargetChips}
                {runningStartChips}
                {quietLine}
                {runningActions}
              </>
            )}
          </section>
        </div>
      );
    }

    return (
      <div
        className="fixed inset-0 z-[80] overflow-hidden animate-fade-in backdrop-blur-md motion-reduce:animate-none"
        style={{ backgroundColor: 'hsl(var(--overlay-backdrop))' }}
        data-testid="focus-backdrop"
        onClick={() => onMinimize()}
      >
        <DoodleWobbleDefs />
        <div className="relative z-10 flex min-h-full items-center justify-center px-4 py-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <section
            role="dialog"
            aria-label={todo.title}
            data-testid="focus-panel"
            data-layout="a"
            data-step={finishing ? 'finish' : 'running'}
            onClick={e => e.stopPropagation()}
            className="max-h-[calc(100dvh-1.5rem)] w-full max-w-[360px] overflow-y-auto overscroll-contain rounded-2xl bg-[hsl(var(--surface-contrast))] px-5 pb-3 pt-2 shadow-[0_18px_54px_hsl(var(--foreground)/0.15)]"
          >
            {finishing ? (
              <div className="pt-2">
                <div className="mb-2 flex justify-center">{miniRing(40)}</div>
                {finishStep}
              </div>
            ) : (
              <>
                <div className="flex justify-end">{minimizeButton}</div>
                <h2 className="mx-auto max-w-[300px] text-center font-serif text-body font-semibold leading-snug text-foreground break-words">
                  {todo.title}
                </h2>
                {startLine}
                {runningStartChips}
                <div className="mt-3 flex justify-center">
                  <div data-testid="focus-ring" className="relative flex h-[208px] w-[208px] items-center justify-center">
                    <svg viewBox="40 40 184 184" className="absolute inset-0 h-full w-full" aria-hidden>
                      <path d={ringPath} fill="none" stroke="hsl(var(--focus-track))" strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" />
                      <path
                        data-testid="focus-ring-progress"
                        data-progress={Math.round(progressPct)}
                        d={ringPath}
                        pathLength={100}
                        fill="none"
                        stroke={ringStroke}
                        strokeWidth={7}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeDasharray={100}
                        strokeDashoffset={ringOffset}
                        className="transition-[stroke-dashoffset] duration-1000 ease-out motion-reduce:transition-none"
                        style={{ opacity: 0.9 }}
                      />
                    </svg>
                    <div className="relative z-10 flex flex-col items-center">
                      <span className={cn('flex h-12 w-12 items-center justify-center', stageAnimating && 'animate-scale-in motion-reduce:animate-none')}>
                        <DoodleTree stage={currentStage} color={treeColor} size={48} muted={isPaused} />
                      </span>
                      <span data-testid="focus-clock" className={cn('mt-1 font-serif text-title1 font-normal tabular-nums', isPaused ? 'text-muted-foreground' : 'text-foreground/85')}>
                        {clock}
                      </span>
                    </div>
                  </div>
                </div>
                {quietLine}
                {runningActions}
              </>
            )}
          </section>
        </div>
      </div>
    );
  };

  if (layout !== 'c') {
    return renderCoreLayout();
  }

  return (
    <div
      className="fixed inset-0 z-[80] cursor-pointer overflow-hidden animate-fade-in backdrop-blur-md"
      style={{ backgroundColor: 'hsl(var(--overlay-backdrop))' }}
      onClick={() => onMinimize()}
    >
      <DoodleWobbleDefs />

      <div className="relative z-10 flex min-h-full items-center justify-center px-3 py-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-8">
        <div
          className="max-h-[calc(100dvh-1.5rem)] w-full max-w-[min(100%,360px)] overflow-y-auto overscroll-contain rounded-[28px] border border-border/70 bg-[hsl(var(--surface-contrast)/0.98)] px-3.5 py-3.5 shadow-[0_18px_54px_hsl(var(--foreground)/0.13)] backdrop-blur-xl sm:max-h-[calc(100vh-3rem)] sm:max-w-[376px] sm:rounded-[32px] sm:px-5 sm:py-4"
          onClick={e => e.stopPropagation()}
        >
          {/* Corner row: what this is (tag) on the left, minimise on the right. */}
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex min-w-0 max-w-[220px] items-center gap-1.5 rounded-full bg-[hsl(var(--surface-soft))] px-2.5 py-1 text-caption font-medium capitalize text-[hsl(var(--text-soft))] shadow-[inset_0_0_0_1px_hsl(var(--border)/0.7)]">
              <span className="inline-block h-2 w-2 flex-shrink-0 rounded-full" style={{ backgroundColor: treeColor }} />
              <span className="truncate">{tag}</span>
            </span>
            <button
              type="button"
              onClick={() => onMinimize()}
              aria-label={lang === 'zh' ? '收起' : 'Minimize'}
              className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground/70 transition-colors hover:bg-[hsl(var(--surface-soft))] hover:text-foreground"
            >
              <ChevronDown size={18} />
            </button>
          </div>

          <h2 className="mx-auto mt-1.5 max-w-[300px] text-center text-balance text-body font-semibold leading-snug tracking-[-0.02em] text-foreground break-words sm:max-w-[320px] sm:text-[20px] sm:leading-[1.2] sm:tracking-[-0.03em]">
            {todo.title}
          </h2>

          {/* Compact chrome once the end/progress panel is open — the big ring
              ate the whole phone viewport and hid Complete / Back actions. */}
          {showStopConfirm ? (
            <div className="mt-3 flex items-center justify-center gap-2 rounded-2xl border border-border/45 bg-[hsl(var(--surface-soft))] px-3 py-2">
              <DoodleTree stage={currentStage} color={treeColor} size={26} />
              <span className="text-body font-light tabular-nums tracking-[0.02em] text-foreground/80">
                {typedElapsedSec !== null
                  ? `${pad(Math.floor(typedElapsedSec / 3600))}:${pad(Math.floor((typedElapsedSec % 3600) / 60))}:${pad(typedElapsedSec % 60)}`
                  : `${pad(hrs)}:${pad(mins)}:${pad(secs)}`}
              </span>
              <span className="text-caption2 text-muted-foreground/55">· {Math.round(progressPct)}%</span>
            </div>
          ) : (
          <div className="mt-3 flex justify-center">
            <div data-testid="focus-ring" className="relative flex h-[208px] w-[208px] items-center justify-center sm:h-[224px] sm:w-[224px]">
              <svg viewBox="40 40 184 184" className="absolute inset-0 h-full w-full">
                <path d={ringPath} fill="none" stroke="hsl(var(--focus-track))" strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" />
                <path
                  data-testid="focus-ring-progress"
                  data-progress={Math.round(progressPct)}
                  d={ringPath}
                  pathLength={100}
                  fill="none"
                  stroke={treeColor}
                  strokeWidth={7}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray={100}
                  strokeDashoffset={ringOffset}
                  className="transition-[stroke-dashoffset] duration-1000 ease-out motion-reduce:transition-none"
                  style={{ opacity: 0.9 }}
                />
              </svg>

              <div className="relative z-10 flex flex-col items-center">
                <span
                  className={cn(
                    "flex h-[52px] w-[52px] items-center justify-center transition-transform duration-500",
                    stageAnimating && "animate-scale-in motion-reduce:animate-none",
                  )}
                >
                  <DoodleTree stage={currentStage} color={treeColor} size={52} muted={isPaused} />
                </span>
                <span className="mt-1.5 text-[28px] font-light leading-none tabular-nums tracking-[0.02em] text-foreground/80">
                  {pad(hrs)}:{pad(mins)}:{pad(secs)}
                </span>
                <div data-testid="focus-ring-caption" className="mt-2 flex items-center justify-center gap-1.5 whitespace-nowrap text-caption2 text-[hsl(var(--text-soft))]">
                  <span>{isPaused ? (lang === 'zh' ? '已暂停' : 'Paused') : (lang === 'zh' ? stageInfo.labelZh : stageInfo.label)}</span>
                  <span>·</span>
                  <span title={lang === 'zh' ? '本轮专注' : 'This session'}>{Math.round(progressPct)}%</span>
                </div>
              </div>
            </div>
          </div>
          )}

          {/* Quiet context under the ring: earlier focus time and overall task progress. */}
          {!showStopConfirm && (accumulatedLabel || ((todo.progress || 0) > 0 && (todo.progress || 0) < 100)) && (
            <div data-testid="focus-task-line" className="mt-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-center text-caption2 text-muted-foreground/60">
              {accumulatedLabel && (
                <span className="tabular-nums">
                  {lang === 'zh' ? `之前累计 ${accumulatedLabel}` : `Previously ${accumulatedLabel}`}
                </span>
              )}
              {accumulatedLabel && (todo.progress || 0) > 0 && (todo.progress || 0) < 100 && <span>·</span>}
              {(todo.progress || 0) > 0 && (todo.progress || 0) < 100 && (
                <span className="font-medium" title={lang === 'zh' ? '任务总进度' : 'Task progress'}>
                  {lang === 'zh' ? '任务' : 'Task'} {Math.round(todo.progress || 0)}%
                </span>
              )}
            </div>
          )}

          {/* Adjustable end time */}
          {!showStopConfirm && !previewMode && (onUpdateEndTime || onUpdateStartTime) && todo.timer_started_at && (
            <div className="mt-3 flex justify-center" onClick={e => e.stopPropagation()}>
              {(() => {
                const endTime = todo.plan_ended_at
                  ? new Date(todo.plan_ended_at)
                  : null;
                const planEndDisplay = endTime
                  ? `${String(endTime.getHours()).padStart(2,'0')}:${String(endTime.getMinutes()).padStart(2,'0')}`
                  : null;
                // A typed-but-unconfirmed end stays visible here (and wins over the
                // planned end) so the edit is never invisible.
                const endDisplay = hasTypedEnd ? forgottenEndInput : planEndDisplay;
                return editingStart ? (
                  <div className="flex items-center gap-2">
                    <span className="text-caption text-muted-foreground/55">{lang === 'zh' ? '结束于' : 'Ends at'}</span>
                    <input
                      type="time"
                      autoFocus
                      defaultValue={endDisplay ?? (() => {
                        const d = new Date(todo.timer_started_at as string);
                        return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
                      })()}
                      onChange={e => {
                        setStartTimeInput(e.target.value);
                        // Share the draft with the End buttons so an edit that was not
                        // confirmed with the tiny check still decides when the session ends.
                        setForgottenEndInput(e.target.value);
                        setEndEditedByUser(!!e.target.value);
                      }}
                      onKeyDown={e => {
                        // Enter keeps the typed time as the pending end and closes the editor.
                        if (e.key === 'Enter') { e.preventDefault(); setEditingStart(false); }
                      }}
                      className="tabular-nums text-footnote bg-[hsl(var(--surface-soft))] border border-border rounded-lg px-2 py-1 focus:outline-none focus:ring-1 focus:ring-primary/40"
                    />
                    <button
                      className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/12 text-primary hover:bg-primary/20"
                      onClick={() => {
                        // Confirming the end time STOPS the timer at that moment
                        // (ends + records the session), rather than silently
                        // editing plan_ended_at while the clock keeps ticking.
                        handleStopAtEndTime(startTimeInput || endDisplay || '');
                        setEditingStart(false);
                      }}
                    >
                      <Check size={11} />
                    </button>
                    <button
                      className="flex h-6 w-6 items-center justify-center rounded-full bg-muted/60 text-muted-foreground hover:bg-muted"
                      onClick={() => resetEndToNow()}
                      aria-label={lang === 'zh' ? '放弃修改' : 'Discard edit'}
                    >
                      <X size={11} />
                    </button>
                  </div>
                ) : (
                  <button
                    className="flex items-center gap-1.5 text-caption text-muted-foreground/45 hover:text-muted-foreground/70 transition-colors"
                    onClick={() => setEditingStart(true)}
                  >
                    <Timer size={11} />
                    <span>{lang === 'zh' ? '结束于' : 'Ends at'} {endDisplay ?? '--:--'}</span>
                  </button>
                );
              })()}
            </div>
          )}

          {!showStopConfirm && looksForgotten && suggestedEndLabel && onFinishAt && (
            <div className="mt-3 rounded-2xl border border-border/55 bg-[hsl(var(--surface-soft))] px-3 py-2.5 text-left sm:mt-4 sm:px-3.5 sm:py-3">
              <p className="flex items-start gap-2 text-footnote font-semibold leading-snug tracking-[-0.01em] text-foreground/85">
                <span aria-hidden className="mt-1.5 inline-block h-1.5 w-1.5 flex-shrink-0 rounded-full bg-destructive/70" />
                <span className="min-w-0">
                  {lang === 'zh'
                    ? dayOffsetLabel
                      ? `可能从${dayOffsetLabel}起忘了结束`
                      : '可能忘记结束了'
                    : dayOffsetLabel
                      ? `Left running since ${dayOffsetLabel.toLowerCase()}`
                      : 'Maybe left running'}
                </span>
              </p>
              {/* Phone: stack label / day / time so nothing clips in one row. */}
              <div
                className="mt-2 flex flex-col gap-2 sm:mt-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2"
                onClick={e => e.stopPropagation()}
              >
                <span className="text-caption text-muted-foreground">{lang === 'zh' ? '结束于' : 'End at'}</span>
                <div className="flex min-w-0 items-center gap-2">
                  {dayStepper}
                  <input
                    type="time"
                    value={forgottenEndInput}
                    onChange={e => { setForgottenEndInput(e.target.value); setEndEditedByUser(!!e.target.value); }}
                    className="h-8 min-w-0 flex-[0.9] rounded-lg border border-border/55 bg-[hsl(var(--surface-contrast))] px-2 py-0.5 text-footnote tabular-nums text-foreground focus:outline-none focus:ring-1 focus:ring-primary/40 sm:h-auto sm:flex-none sm:text-footnote"
                  />
                </div>
              </div>
              <p className="mt-1.5 text-caption leading-5 text-muted-foreground/65">
                {lang === 'zh' ? '也可以继续计时。' : 'Or keep it running.'}
              </p>
              <div className="mt-2">
                <button
                  onClick={() => handleFinishAtSuggestion(true)}
                  disabled={endInvalid}
                  className="flex h-10 w-full flex-col items-center justify-center rounded-full bg-primary px-3 text-primary-foreground transition-colors hover:brightness-105 disabled:opacity-40 sm:h-8 sm:flex-row sm:gap-1.5"
                >
                  <span className="text-footnote font-semibold leading-none sm:text-caption">
                    {lang === 'zh' ? '完成于' : 'Complete'}
                  </span>
                  <span className="mt-0.5 max-w-full truncate text-caption font-medium tabular-nums leading-none opacity-90 sm:mt-0">
                    {startedDaysAgo > 0 ? `${dayLabelForOffset(effectiveEndDayOffset)} ` : ''}
                    {forgottenEndInput || suggestedEndLabel}
                  </span>
                </button>
              </div>
            </div>
          )}

          <div className="mt-3 sm:mt-4" onClick={e => e.stopPropagation()}>
            {!showStopConfirm ? (
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <button
                    onClick={handlePauseResume}
                    className="flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full border border-border bg-[hsl(var(--surface-contrast))] text-foreground/72 transition-colors hover:bg-[hsl(var(--surface-soft-hover))]"
                  >
                    {isPaused ? <Play size={16} /> : <Pause size={16} />}
                    <span className="text-footnote font-medium">{isPaused ? (lang === 'zh' ? '继续' : 'Resume') : (lang === 'zh' ? '暂停' : 'Pause')}</span>
                  </button>
                  <button
                    onClick={() => setShowStopConfirm(true)}
                    className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full text-white shadow-[0_4px_14px_hsl(var(--foreground)/0.12)] transition-[filter] hover:brightness-[1.06]"
                    style={{ backgroundColor: treeColor }}
                    title="Stop"
                  >
                    <Square size={16} className="fill-current" />
                  </button>
                  <button
                    onClick={handleCancel}
                    className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full border border-destructive/18 bg-[hsl(var(--surface-contrast))] text-destructive/72 transition-colors hover:bg-destructive/8"
                    title="Cancel timer"
                    aria-label={lang === 'zh' ? '取消' : 'Cancel'}
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-[22px] border border-border/60 bg-[hsl(var(--surface-soft)/0.72)] p-2.5 shadow-[inset_0_1px_0_hsl(var(--surface-contrast)/0.5)] sm:rounded-[24px] sm:p-3">
                {/* Back affordance — a mis-tapped stop must never trap the user
                    in the end panel. This returns to the live timer untouched. */}
                <button
                  type="button"
                  onClick={() => setShowStopConfirm(false)}
                  className="mb-2 flex items-center gap-1 rounded-full px-1.5 py-1 text-caption font-medium text-muted-foreground/60 transition-colors hover:text-foreground/80"
                >
                  <ChevronLeft size={14} />
                  <span>{lang === 'zh' ? '返回计时' : 'Back to timer'}</span>
                </button>
                {/* Where the session ends. Untouched = now; editing it here (not only
                    on the clock face) makes the typed time visibly what End saves. */}
                {!previewMode && (
                  <div data-testid="stop-end-row" className="mb-2 rounded-[18px] border border-border/60 bg-[hsl(var(--surface-contrast)/0.78)] px-3.5 py-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                      <span className="text-caption text-[hsl(var(--text-soft))]">{lang === 'zh' ? '结束于' : 'Ends at'}</span>
                      {endEditedByUser ? (
                        <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
                          {dayStepper}
                          <input
                            type="time"
                            aria-label={lang === 'zh' ? '结束时间' : 'End time'}
                            value={forgottenEndInput}
                            onChange={e => { setForgottenEndInput(e.target.value); setEndEditedByUser(!!e.target.value); }}
                            className="h-8 min-w-0 rounded-lg border border-border/55 bg-[hsl(var(--surface-contrast))] px-2 py-0.5 text-footnote tabular-nums text-foreground focus:outline-none focus:ring-1 focus:ring-primary/40"
                          />
                          <button
                            type="button"
                            onClick={resetEndToNow}
                            className="flex-shrink-0 rounded-full px-2 py-1 text-caption font-medium text-muted-foreground transition-colors hover:text-foreground"
                          >
                            {lang === 'zh' ? '现在' : 'Now'}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={startEndEdit}
                          className="flex items-center gap-1.5 rounded-full px-2 py-1 text-caption font-medium text-foreground/75 transition-colors hover:text-foreground"
                        >
                          <Timer size={12} />
                          <span className="tabular-nums">{lang === 'zh' ? '现在' : 'Now'} {nowHM}</span>
                          <span className="text-muted-foreground/60">{lang === 'zh' ? '修改' : 'Edit'}</span>
                        </button>
                      )}
                    </div>
                    {endInvalid && (
                      <p role="alert" className="mt-1.5 text-caption leading-snug text-destructive">
                        {lang === 'zh' ? '结束时间需晚于开始时间，且不能是未来。' : 'End must be after the start and not in the future.'}
                      </p>
                    )}
                  </div>
                )}
                <div className="rounded-[18px] border border-border/60 bg-[hsl(var(--surface-contrast)/0.78)] px-3.5 py-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-caption text-[hsl(var(--text-soft))]">
                      {lang === 'zh' ? '完成进度' : 'Progress'}
                    </span>
                    <span className={cn(
                      'text-caption tabular-nums transition-colors',
                      progressTouched ? 'text-foreground/80' : 'text-muted-foreground/40',
                    )}>
                      {completionProgress}%
                    </span>
                  </div>
                  <Slider
                    value={[completionProgress]}
                    onValueChange={([v]) => { setCompletionProgress(v); setProgressTouched(true); }}
                    max={100}
                    step={5}
                    style={{ ['--slider-range' as string]: treeColor }}
                    className={cn('mt-2 w-full transition-opacity', progressTouched ? 'opacity-100' : 'opacity-45')}
                  />
                </div>
                <p className="mt-2 px-0.5 text-center text-caption2 leading-relaxed text-muted-foreground/50">
                  {isRecordingPartial ? t('focus.recordProgressHint') : t('focus.endPhaseHint')}
                </p>
                <div className={cn('mt-2.5 gap-2', isRecordingPartial ? 'flex' : 'grid grid-cols-2')}>
                  {!isRecordingPartial && (
                    <button
                      type="button"
                      onClick={handleEndPhase}
                      disabled={endInvalid}
                      className="flex h-11 w-full disabled:opacity-40 items-center justify-center rounded-full border border-border/55 bg-[hsl(var(--surface-contrast)/0.85)] px-3 text-footnote font-medium tracking-[-0.005em] text-foreground/70 transition-colors hover:bg-[hsl(var(--surface-contrast))] hover:text-foreground/85"
                    >
                      {t('focus.endPhase')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleEndPrimary}
                    disabled={endInvalid}
                    className="group flex h-11 w-full disabled:opacity-40 items-center justify-center gap-1.5 rounded-full px-3 text-footnote font-medium tracking-[-0.005em] text-white/95 transition-all hover:brightness-[0.96] active:brightness-[0.92]"
                    // Soften the raw treeColor: blend ~22% with the warm card
                    // surface so it sits as a CALM affirmative button, not a
                    // saturated CTA shouting at the user. Keeps the tag-color
                    // identity for consistency with the timer ring.
                    style={{
                      backgroundColor: `color-mix(in srgb, ${treeColor} 78%, hsl(var(--card)) 22%)`,
                      boxShadow: `0 2px 10px color-mix(in srgb, ${treeColor} 30%, transparent)`,
                    }}
                  >
                    {isRecordingPartial ? (
                      <span className="text-caption tabular-nums opacity-90">{completionProgress}%</span>
                    ) : (
                      <Check size={14} strokeWidth={2.2} className="opacity-90" />
                    )}
                    {isRecordingPartial ? t('focus.recordProgress') : t('focus.completeTask')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── Floating mini timer widget ── */

interface FloatingTimerProps {
  todo: Todo;
  isPaused: boolean;
  pauseState?: PauseState;
  onClick: () => void;
  onTogglePause?: () => void;
  /** Ring / sheet layouts: the trailing button opens "What did you do?" + Save instead of pausing. */
  onFinish?: () => void;
  accentColor?: string;
  /** Override the accessible name (a step capsule reads "task · step"). */
  ariaLabel?: string;
  /** Keep the pill on a phone even under `?timer=page` (step capsules). */
  pill?: boolean;
}

// One pill on every page. `?timer=page` swaps in the round journal bubble on a
// phone (it opens the journal page). Both show elapsed time with a unit
// ("12m"), not a bare "07:04" that reads as a clock.
export function FloatingTimer({ todo, isPaused, pauseState, onClick, onTogglePause, onFinish, accentColor, ariaLabel, pill }: FloatingTimerProps) {
  const { lang } = useLanguage();
  const isPhone = useIsMobile();
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const i = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(i);
  }, []);

  const tag = getActivityTag(todo);
  const treeColor = accentColor || getTimerColor(tag);

  const mountTimeRef2 = useRef(Date.now());
  const fallbackStartedAtRef = useRef(Date.now());
  useEffect(() => {
    const now = Date.now();
    fallbackStartedAtRef.current = now;
    mountTimeRef2.current = now;
    setNowMs(now);
  }, [todo.id]);

  const startedAt = getStartedAtMs(todo.timer_started_at, fallbackStartedAtRef.current);
  const now = nowMs;
  const rawElapsed = now - startedAt;
  const currentPauseMs = isPaused && pauseState?.pausedAt ? (now - pauseState.pausedAt) : 0;
  const totalPaused = (pauseState?.totalPausedMs || 0) + currentPauseMs;
  const rawWorkingMs = Math.max(0, rawElapsed - totalPaused);
  const mountElapsed2 = now - mountTimeRef2.current;
  // Floating widget shows the CURRENT session only — same semantics as the
  // full overlay. Lifetime/accumulated time is intentionally not shown here;
  // it would defeat the pomodoro rhythm and balloon to absurd values.
  const sessionSec = (mountElapsed2 < 2000 && rawWorkingMs < 10000)
    ? Math.max(0, Math.floor(Math.min(rawWorkingMs, mountElapsed2 + 500) / 1000))
    : Math.max(0, Math.floor(rawWorkingMs / 1000));
  const { target, chosen, setTarget } = useFocusTarget(todo);
  const growth = focusGrowth(sessionSec, target);
  const progressPct = growth.pct;
  useTargetReachedTick(!isPaused && growth.reached);
  // "About how long?" right after a start: a row of chips above the pill for the
  // first half minute. Never blocks: ignoring it keeps the default target.
  const [stripDismissed, setStripDismissed] = useState(false);
  const showStartStrip = !!onFinish && !pill && !isPaused && !chosen && !stripDismissed && !!todo.timer_started_at && sessionSec < 30;
  const restSec = Math.floor(currentPauseMs / 1000);
  const restLabel = lang === 'zh' ? '休息' : 'break';
  const restClock = formatElapsedShort(restSec, lang);
  const sessionClock = formatElapsedShort(sessionSec, lang);

  if (isPhone && !pill && journalTimerRequested()) {
    const bubble = (
      <div
        role="button"
        tabIndex={0}
        data-floating-timer="true"
        data-testid="floating-timer"
        data-bubble="journal"
        aria-label={`${ariaLabel ?? todo.title} · ${isPaused ? `${restLabel} ${restClock}` : sessionClock}`}
        onClick={e => { e.stopPropagation(); onClick(); }}
        onPointerDown={e => { e.stopPropagation(); }}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } }}
        className="cursor-pointer select-none animate-in fade-in-0 zoom-in-95 duration-300 motion-reduce:animate-none"
      >
        <DoodleWobbleDefs />
        <TimerJournalBubble
          color={treeColor}
          stage={growth.stage}
          progressPct={progressPct}
          isPaused={isPaused}
          label={isPaused ? restClock : sessionClock}
        />
      </div>
    );
    if (!onFinish) return bubble;
    // A small Finish beside the bubble keeps "end + save" at two taps, as the old pill did.
    return (
      <div data-testid="floating-timer-group" className="flex items-center gap-2">
        <TimerBubbleFinish title={ariaLabel ?? todo.title} zh={lang === 'zh'} onFinish={onFinish} />
        {bubble}
      </div>
    );
  }

  const pillEl = (
    <div
      role="button"
      tabIndex={0}
      data-floating-timer="true"
      data-testid="floating-timer"
      aria-label={`${ariaLabel ?? todo.title} · ${isPaused ? `${restLabel} ${restClock}` : sessionClock}`}
      title={ariaLabel}
      onClick={e => { e.stopPropagation(); onClick(); }}
      onPointerDown={e => { e.stopPropagation(); }}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } }}
      className={cn(
        "flex h-11 w-max max-w-[min(340px,calc(100vw-32px))] items-center gap-1.5 pl-2.5 rounded-2xl border shadow-[0_6px_18px_hsl(var(--foreground)/0.1)] transition-colors text-left cursor-pointer select-none overflow-hidden animate-in slide-in-from-bottom-2 fade-in-0 duration-300 motion-reduce:animate-none",
        onFinish || onTogglePause ? "pr-0" : "pr-2.5",
        isPaused && "bg-[hsl(var(--surface-soft))] border-border text-muted-foreground"
      )}
      // Same 12% tint as before, laid over the page colour so text under the pill never shows through (pm-05).
      style={!isPaused ? {
        background: `linear-gradient(${colorWithAlpha(treeColor, 0.12)}, ${colorWithAlpha(treeColor, 0.12)}), hsl(var(--background))`,
        borderColor: colorWithAlpha(treeColor, 0.45),
        color: treeColor,
      } : undefined}
    >
      <span
        className={cn(
          "h-1.5 w-1.5 flex-shrink-0 rounded-full",
          isPaused ? "bg-muted-foreground/55" : "animate-pulse motion-reduce:animate-none"
        )}
        style={
          isPaused
            ? { animation: 'breathe 3s ease-in-out infinite' }
            : { backgroundColor: treeColor }
        }
        aria-hidden
      />
      <DoodleWobbleDefs />
      <DoodleTree stage={growth.stage} bonus={growth.bonus} color={isPaused ? 'currentColor' : treeColor} size={24} muted={isPaused} wobble={false} />
      <span
        className={cn(
          "min-w-0 flex-shrink truncate text-caption font-medium leading-none",
          isPaused ? "max-w-[120px]" : "max-w-[170px]"
        )}
      >
        {todo.title}
      </span>
      <span
        className={cn(
          "flex-shrink-0 rounded-md tabular-nums leading-none",
          isPaused
            ? "flex items-center gap-1 px-1.5 py-1 text-caption font-semibold"
            : "px-1.5 py-1 text-footnote font-semibold"
        )}
        style={!isPaused ? { backgroundColor: colorWithAlpha(treeColor, 0.16) } : undefined}
      >
        {isPaused ? (
          <>
            <span className="text-caption2 font-medium opacity-70">
              {restLabel}
            </span>
            <span>{restClock}</span>
          </>
        ) : (
          sessionClock
        )}
      </span>
      {onFinish ? (
        <button
          type="button"
          data-block-action="true"
          data-testid="floating-timer-finish"
          aria-label={lang === 'zh' ? '结束并保存' : 'Finish'}
          title={lang === 'zh' ? '结束并保存' : 'Finish'}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onFinish();
          }}
          onPointerDown={(e) => e.stopPropagation()}
          className="flex h-11 w-11 flex-shrink-0 items-center justify-center"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-xl border border-border/50 bg-[hsl(var(--surface-contrast)/0.85)] text-foreground/70 transition-colors hover:bg-[hsl(var(--surface-soft-hover))] hover:text-foreground">
            <Square size={11} className="fill-current" />
          </span>
        </button>
      ) : onTogglePause && (
        <button
          type="button"
          data-block-action="true"
          aria-label={isPaused ? (lang === 'zh' ? '继续' : 'Resume') : (lang === 'zh' ? '暂停' : 'Pause')}
          title={isPaused ? (lang === 'zh' ? '继续' : 'Resume') : (lang === 'zh' ? '暂停' : 'Pause')}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onTogglePause();
          }}
          onPointerDown={(e) => e.stopPropagation()}
          className="flex h-11 w-11 flex-shrink-0 items-center justify-center"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-xl border border-border/50 bg-[hsl(var(--surface-contrast)/0.85)] text-foreground/70 transition-colors hover:bg-[hsl(var(--surface-soft-hover))] hover:text-foreground">
            {isPaused ? <Play size={13} className="fill-current" /> : <Pause size={13} />}
          </span>
        </button>
      )}
    </div>
  );
  if (!showStartStrip) return pillEl;
  const zh = lang === 'zh';
  return (
    <div className="flex flex-col items-end gap-1.5">
      <div
        data-testid="focus-start-strip"
        className="max-w-[min(340px,calc(100vw-32px))] rounded-2xl bg-[hsl(var(--surface-contrast))] px-2 pt-1.5 shadow-[0_6px_18px_hsl(var(--foreground)/0.1)] animate-in fade-in-0 slide-in-from-bottom-1 duration-300 motion-reduce:animate-none"
      >
        <p className="px-1 font-handwriting text-footnote leading-none text-muted-foreground">{zh ? '大约多久？' : 'About how long?'}</p>
        <TargetChips
          todo={todo}
          target={target}
          zh={zh}
          onPick={(m) => { setTarget(m); setStripDismissed(true); }}
        />
      </div>
      {pillEl}
    </div>
  );
}
