import { dockMeasureBlocked, subscribeDockMeasure } from '@/lib/dockMeasure';
import { Composer, ComposerIconButton } from '@/components/composer/Composer';
import { DayRouteCard } from '@/components/views/DayRouteSheet';
import { useAuth } from '@/hooks/useAuth';
import { trackEvent } from '@/lib/analytics';
import { useMemo, useState, useRef, useCallback, useEffect, ChangeEvent } from 'react';
import { autoClassifyTag, TAG_CATEGORY_ICONS } from '@/lib/autoTag';
import { buildRecapSummary } from '@/lib/recapSummary';
import { addDays, format, isToday, parseISO, startOfWeek, subDays } from 'date-fns';
import { useDateLocale } from '@/hooks/useDateLocale';
import { classifyMood } from '@/lib/moodClassifier';
import { MapPin, Image, Camera, Send, X, Smile, Pencil, Trash2, Sparkles, Check, Timer, Pause, Play, Square, Mic, Clock, ArrowUp, ChevronUp, ChevronLeft, ChevronRight, Eye, EyeOff, Loader2, Plus } from 'lucide-react';
import { InputPlusMenu, detectAutoTags } from '@/components/InputPlusMenu';
import { useReminders } from '@/hooks/useReminders';
import { Button } from '@/components/ui/button';
import { Moment, MomentLinkPreview, TodayMode } from '@/types';
import { Todo } from '@/hooks/useTodos';
import { ImportedEvent } from '@/hooks/useImportedEvents';
import { cn, isImeComposing, isImeEnter } from '@/lib/utils';
import { normalizeUrl, extractFirstUrl } from '@/lib/linkUtils';
import { validatePhotoFile, canAddMorePhotos } from '@/lib/photoValidation';
import { LocationPopover } from '@/components/LocationPopover';
import { PlaceChipPicker, buildPlaceOptions } from '@/components/PlaceChipPicker';
import type { CityWithPlaces } from '@/hooks/usePlaces';
import { EmojiGrid } from '@/components/today/EmojiGrid';
import { LinkPreviewCard } from '@/components/LinkPreviewCard';

import { displayPlaceName } from '@/lib/geoPlaceName';
import { supabase } from '@/integrations/supabase/client';
// MiniTimeline removed from recap sidebar
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import monetPainting from '@/assets/monet-impression-sunrise.jpg';
import dailyPainting from '@/assets/daily-painting.jpg';
import { getDailyArtwork } from '@/lib/dailyArtwork';
import { WeekDateBar } from '@/components/WeekDateBar';
import { DoodleArrow, DoodleNode, DoodleUnderline, DoodleWavyLine } from '@/components/DoodleCircle';
import { useLanguage } from '@/hooks/useLanguage';
import { useIsMobile } from '@/hooks/use-mobile';
import { mergedWallClockFocusMinutes } from '@/lib/mergedWallClockMinutes';
import { getMomentDisplayTags } from '@/lib/momentTags';
import { useCustomOptions } from '@/hooks/useCustomOptions';
import { useIsDarkMode } from '@/hooks/useIsDarkMode';
import { getActivityAccentColor, getActivityTagIcon } from '@/lib/activityColors';
import { useWorkTypes } from '@/hooks/useWorkTypes';
import { WORK_TYPE_META } from '@/lib/workType';
import { buildTodayWorkTypeBreakdown } from '@/lib/todayTimeBreakdown';
import { toast } from 'sonner';

import {
  DETAIL_SEPARATOR,
  uniquePhotoList,
  moveIsoToDateKeepingLocalTime,
  buildTimerSpanISO,
  getImportedEventEffectiveStart,
  getImportedEventEffectiveEnd,
  parseSubtitleDetail,
  shouldSummarize,
  lightlyPolishRecapText,
  buildLocalSummary,
  isStandaloneUrl,
  buildLocalLifeReplay,
  buildRecapClosing,
  buildYesterdayNudge,
} from './today/todayHelpers';
import {
  MomentTimerSummary,
  ImportedEventTimeEditor,
  LifeReplay,
  RecapDoneMark,
} from './today/TodayRecapParts';
import { OnThisDayCard } from './today/OnThisDayCard';
import { TodayModeToggle } from '@/components/TodayModeToggle';
import { MemoryHorizonsCard } from './today/MemoryHorizonsCard';
import { PlanDrift } from '@/components/today/PlanDrift';
import { StorageImage } from "@/components/StorageImage";
import { InlineMomentEdit } from "@/components/views/today/InlineMomentEdit";
import { SortablePhotoStrip } from "@/components/composer/SortablePhotoStrip";
import { DayDistributionChart } from "@/components/views/today/DayDistributionChart";
import { bucketDayDistribution, type DistributionItem } from "@/components/views/today/dayDistribution";

type TimeBreakdownRange = 'today' | 'week' | 'month';

/** Mobile Recap type grid: 34px time + 12px axis, then the content column. */
const STREAM_TIME_RAIL = 'w-[34px] flex-shrink-0 sm:w-14';
const STREAM_TIME_RAIL_PAD = 'pt-1 text-right pr-0.5 sm:pt-[3px] sm:pr-3';
/** Interactive Recap copy never drops below the 12px mobile readability floor. */
// One way to reach notes on every item: an existing note is always shown
// under it (tap to edit); an item without one gets this quiet "Add note",
// shown on hover with a mouse and always on touch screens.
const RECAP_ADD_NOTE_CLASS = 'ml-auto flex items-center gap-1 text-footnote font-normal leading-5 text-muted-foreground/60 transition-[color,opacity] hover:text-foreground opacity-0 group-hover/card:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100';

type MomentEditUpdates = Partial<Omit<Moment, 'location'>> & {
  location?: Moment['location'] | null;
};

interface TodayViewProps {
  selectedDate: Date;
  onSelectedDateChange: (date: Date) => void;
  recordedDates?: Set<string>;
  getMomentsForDate: (date: string) => Moment[];
  onAddMoment: (data: {
    text?: string;
    emoji?: string;
    photos: string[];
    links?: MomentLinkPreview[];
    tags?: string[];
    location?: { name: string; lat: number; lng: number; category: 'restaurant' | 'coffee' | 'grocery' | 'park' | 'museum' | 'other' };
    isSpecial?: boolean;
  }) => Promise<Moment | undefined> | void;
  onEditMoment?: (id: string, data: MomentEditUpdates) => void;
  onDeleteMoment?: (id: string) => void;
  onFocusLocationOnMap?: (location: { name: string; lat: number; lng: number }) => void;
  /** Saved places already loaded by the app shell; feeds the inline place picker. */
  savedPlaces?: CityWithPlaces[];
  todayMode?: TodayMode;
  onTodayModeChange?: (mode: TodayMode) => void;
  todosDone?: number;
  todosTotal?: number;
  completedTodos?: Todo[];
  allTodos?: Todo[];
  allMoments?: Moment[];
  // Full moment history across all dates (for On This Day / Life Replay).
  historyMoments?: Moment[];
  importedEvents?: ImportedEvent[];
  onUpdateTodo?: (id: string, updates: Partial<Todo>) => void;
  onUpdateImportedEvent?: (id: string, updates: Partial<ImportedEvent>) => void;
  wakeHour?: number;
  wakeMinute?: number;
  bedtimeHour?: number;
  bedtimeMinute?: number;
  homepageImageUrl?: string;
  onOpenVoiceSheet?: (seedText?: string) => void;
  voiceSheetOpen?: boolean;
}

// Default emojis - will be overridden by useCustomOptions

// Default values - will be overridden by props
// The demo is pinned to 2026-04-08 (Index.tsx demoFixedDate).
const DEMO_TODAY = new Date('2026-04-08T12:00:00');
const DEFAULT_BEDTIME_HOUR = 23;
const DEFAULT_BEDTIME_MINUTE = 30;
const DEFAULT_WAKE_HOUR = 8;
const DEFAULT_WAKE_MINUTE = 0;

export function TodayView({ selectedDate, onSelectedDateChange, recordedDates, getMomentsForDate, onAddMoment, onEditMoment, onDeleteMoment, onFocusLocationOnMap, savedPlaces, todayMode, onTodayModeChange, todosDone, todosTotal, completedTodos, allTodos, allMoments, historyMoments, importedEvents = [], onUpdateTodo, onUpdateImportedEvent, wakeHour: propWakeHour, wakeMinute: propWakeMinute, bedtimeHour: propBedtimeHour, bedtimeMinute: propBedtimeMinute, homepageImageUrl, onOpenVoiceSheet, voiceSheetOpen }: TodayViewProps) {
  const { formatDate } = useDateLocale();
  const { t, lang } = useLanguage();
  const isMobile = useIsMobile();
  const isDarkMode = useIsDarkMode();
  const { getWorkType } = useWorkTypes();
  const { isDemo } = useAuth();
  const { defaultRecapTags, customRecapTags, allEmojis, orderedRecapTags } = useCustomOptions();
  const emojis = allEmojis;
  const quickTags = orderedRecapTags.map(key => {
    const def = defaultRecapTags.find(d => d.key === key);
    return { key, label: def ? t(key) : key };
  });
  const WAKE_HOUR = propWakeHour ?? DEFAULT_WAKE_HOUR;
  const WAKE_MINUTE = propWakeMinute ?? DEFAULT_WAKE_MINUTE;
  const BEDTIME_HOUR = propBedtimeHour ?? DEFAULT_BEDTIME_HOUR;
  const BEDTIME_MINUTE = propBedtimeMinute ?? DEFAULT_BEDTIME_MINUTE;
  const [text, setText] = useState('');
  const [selectedEmoji, setSelectedEmoji] = useState<string | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState<{ name: string; lat: number; lng: number; category: 'restaurant' | 'coffee' | 'grocery' | 'park' | 'museum' | 'other' } | null>(null);
  const [selectedPhotos, setSelectedPhotos] = useState<string[]>([]);
  const [selectedLinks, setSelectedLinks] = useState<MomentLinkPreview[]>([]);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [showTimeInput, setShowTimeInput] = useState(false);
  const [inputStartTime, setInputStartTime] = useState(() => format(new Date(), 'HH:mm'));
  const [inputEndTime, setInputEndTime] = useState(() => format(new Date(), 'HH:mm'));
  const [locationOpen, setLocationOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResolvingLink, setIsResolvingLink] = useState(false);
  // Inline timeline insertion state
  const [inlineInsertTime, setInlineInsertTime] = useState<string | null>(null);
  const [inlineInsertText, setInlineInsertText] = useState('');
  const [inlineInsertSubmitting, setInlineInsertSubmitting] = useState(false);
  const inlineInsertRef = useRef<HTMLInputElement>(null);
  // Photos attached to the inline "Fill in" composer: data URLs, same shape as the main composer's selectedPhotos.
  const [inlineInsertPhotos, setInlineInsertPhotos] = useState<string[]>([]);
  const inlineInsertFileRef = useRef<HTMLInputElement>(null);
  const [reminderConfig, setReminderConfig] = useState<{ enabled: boolean; intervalDays: number }>({ enabled: false, intervalDays: 30 });
  const { addReminder } = useReminders();

  // Auto-detect tags from text
  // The place counts too: "pho" at "999 Pho", or anything logged at a restaurant.
  const autoDetectedTags = useMemo(() => {
    const fromPlace = selectedLocation?.category === 'restaurant' ? ['🍳 Dine']
      : selectedLocation?.category === 'coffee' ? ['☕ Coffee']
      : selectedLocation?.category === 'grocery' ? ['🛒 Shop']
      : [];
    return [...new Set([...detectAutoTags(`${text} ${selectedLocation?.name ?? ''}`), ...fromPlace])];
  }, [text, selectedLocation]);
  const allFinalTags = useMemo(() => [...new Set([...selectedTags, ...autoDetectedTags])], [selectedTags, autoDetectedTags]);




  // Photo lightbox state
  // Recap summary line: the categories beyond the biggest one are behind a tap.
  const [statsOpen, setStatsOpen] = useState(false);
  const [lightboxPhotos, setLightboxPhotos] = useState<{ photos: string[]; index: number } | null>(null);

  // Moment timer state
  const [timerMomentId, setTimerMomentId] = useState<string | null>(null);
  const [timerTargetType, setTimerTargetType] = useState<'moment' | 'imported'>('moment');
  const [timerMomentTitle, setTimerMomentTitle] = useState('');
  const [momentTimerElapsed, setMomentTimerElapsed] = useState(0);
  const [momentTimerStartedAt, setMomentTimerStartedAt] = useState<string | null>(null);
  const [momentTimerPaused, setMomentTimerPaused] = useState(false);
  const [momentPauseElapsed, setMomentPauseElapsed] = useState(0);
  const [showMomentTimerOverlay, setShowMomentTimerOverlay] = useState(false);
  const [showMomentTimerSummary, setShowMomentTimerSummary] = useState(false);
  const [originalTimerSnapshot, setOriginalTimerSnapshot] = useState<{ startedAt: string | null; endedAt: string | null; seconds: number | null } | null>(null);

  // Moment timer tick
  useEffect(() => {
    if (!timerMomentId || momentTimerPaused) return;
    const interval = setInterval(() => setMomentTimerElapsed(prev => prev + 1), 1000);
    return () => clearInterval(interval);
  }, [timerMomentId, momentTimerPaused]);

  // Pause duration tick
  useEffect(() => {
    if (!timerMomentId || !momentTimerPaused) return;
    const interval = setInterval(() => setMomentPauseElapsed(prev => prev + 1), 1000);
    return () => clearInterval(interval);
  }, [timerMomentId, momentTimerPaused]);

  const startMomentTimer = (moment: Moment) => {
    const startISO = new Date().toISOString();
    setTimerMomentId(moment.id);
    setTimerTargetType('moment');
    setTimerMomentTitle(moment.text || moment.emoji || 'Moment');
    setMomentTimerElapsed(0);
    setMomentPauseElapsed(0);
    setMomentTimerStartedAt(startISO);
    setMomentTimerPaused(false);
    setShowMomentTimerOverlay(true);
    // Save original timer values so we can restore on cancel
    setOriginalTimerSnapshot({
      startedAt: moment.timer_started_at || null,
      endedAt: moment.timer_ended_at || null,
      seconds: moment.timer_seconds ?? null,
    });
    // Persist timer start immediately
    if (onEditMoment) {
      // timer_seconds 0 marks "running" (a time-pinned note has null); see isMomentTimerRunning.
      onEditMoment(moment.id, { timer_started_at: startISO, timer_ended_at: null, timer_seconds: 0 } as Partial<Moment>);
    }
    if (!isDemo) trackEvent('timer_started', { source: 'moment' });
  };

  const startImportedEventTimer = (event: ImportedEvent) => {
    const startISO = new Date().toISOString();
    setTimerMomentId(event.id);
    setTimerTargetType('imported');
    setTimerMomentTitle(event.title || 'Calendar event');
    setMomentTimerElapsed(0);
    setMomentPauseElapsed(0);
    setMomentTimerStartedAt(startISO);
    setMomentTimerPaused(false);
    setShowMomentTimerOverlay(true);
    setOriginalTimerSnapshot({
      startedAt: event.timer_started_at || null,
      endedAt: event.timer_ended_at || null,
      seconds: event.timer_seconds ?? null,
    });
    onUpdateImportedEvent?.(event.id, { timer_started_at: startISO, timer_ended_at: null, timer_seconds: 0 });
    if (!isDemo) trackEvent('timer_started', { source: 'calendar_event' });
  };

  const handleMomentTimerStop = () => {
    setShowMomentTimerOverlay(false);
    setShowMomentTimerSummary(true);
  };

  const handleMomentTimerCancel = () => {
    // Restore original timer values
    if (timerMomentId) {
      const restore = {
        timer_started_at: originalTimerSnapshot?.startedAt ?? null,
        timer_ended_at: originalTimerSnapshot?.endedAt ?? null,
        timer_seconds: originalTimerSnapshot?.seconds ?? null,
      };
      if (timerTargetType === 'moment') onEditMoment?.(timerMomentId, restore as Partial<Moment>);
      else onUpdateImportedEvent?.(timerMomentId, restore as Partial<ImportedEvent>);
    }
    setTimerMomentId(null);
    setShowMomentTimerOverlay(false);
    setShowMomentTimerSummary(false);
    setOriginalTimerSnapshot(null);
  };

  const handleMomentTimerConfirm = (data: { startTime: string; endTime: string }) => {
    if (timerMomentId) {
      const span = buildTimerSpanISO(data.startTime, data.endTime, {
        anchorISO: momentTimerStartedAt ?? originalTimerSnapshot?.startedAt,
        fallbackDateStr: format(selectedDate, 'yyyy-MM-dd'),
      });
      if (!span) return;
      const updates = { timer_started_at: span.startISO, timer_ended_at: span.endISO, timer_seconds: span.seconds };
      if (timerTargetType === 'moment') onEditMoment?.(timerMomentId, updates as Partial<Moment>);
      else onUpdateImportedEvent?.(timerMomentId, updates as Partial<ImportedEvent>);
    }
    setTimerMomentId(null);
    setShowMomentTimerSummary(false);
    setOriginalTimerSnapshot(null);
  };
  
  // Edit state
  const [editingMoment, setEditingMoment] = useState<string | null>(null);
  const [editingTodoId, setEditingTodoId] = useState<string | null>(null);
  const [editingTodoTitle, setEditingTodoTitle] = useState('');
  const [editingImportedEventId, setEditingImportedEventId] = useState<string | null>(null);
  const [editingImportedEventTitle, setEditingImportedEventTitle] = useState('');
  const [expandedStreamIds, setExpandedStreamIds] = useState<Set<string>>(new Set());
  const toggleStreamExpand = (id: string) => setExpandedStreamIds(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const [editText, setEditText] = useState('');
  // The editor is one text box like the composer: first line = title, the rest = note.
  const [editBody, setEditBody] = useState('');
  const editTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const setEditBodyText = useCallback((v: string) => {
    setEditBody(v);
    const nl = v.indexOf('\n');
    setEditText(nl === -1 ? v : v.slice(0, nl));
    setEditDetailText(nl === -1 ? '' : v.slice(nl + 1));
  }, []);
  const [editDetailText, setEditDetailText] = useState<string | null>(null);
  const [editEmoji, setEditEmoji] = useState<string | null>(null);
  const [editLocation, setEditLocation] = useState<{ name: string; lat: number; lng: number; category: 'restaurant' | 'coffee' | 'grocery' | 'park' | 'museum' | 'other' } | null>(null);
  const [editPhotos, setEditPhotos] = useState<string[]>([]);
  const [editTags, setEditTags] = useState<string[]>([]);
  // Time is edited inside the same card and saved with the same Save button
  // (it used to have its own ✓/✗ — two saves in one card). null = no time row.
  const [editTimeStart, setEditTimeStart] = useState<string | null>(null);
  const [editTimeEnd, setEditTimeEnd] = useState('');
  const editMomentRef = useRef<Moment | null>(null);
  // Which field the one moment editor opens on: title (tap title / pencil) or notes ("Add note" / tap note).
  const [editFocus, setEditFocus] = useState<'title' | 'notes'>('title');
  const [editLocationOpen, setEditLocationOpen] = useState(false);
  // Recap (read) card: which moment is searching for a brand-new place.
  const [placeSearchMomentId, setPlaceSearchMomentId] = useState<string | null>(null);
  // Recap card: a title or note being typed in place (no full edit card).
  const [inlineEdit, setInlineEdit] = useState<{ id: string; field: 'title' | 'note' } | null>(null);
  const closeInlineEdit = (viaKeyboard: boolean) => {
    const prev = inlineEdit;
    setInlineEdit(null);
    if (!prev || !viaKeyboard) return; // a click elsewhere keeps focus where the user put it
    requestAnimationFrame(() => {
      const root = recapContentRef.current ?? document;
      const target = root.querySelector<HTMLElement>(`[data-inline-return="${prev.id}:${prev.field}"]`)
        ?? root.querySelector<HTMLElement>(`[data-inline-return="${prev.id}:title"]`);
      target?.focus();
    });
  };
  const placeOptions = useMemo(
    () => buildPlaceOptions(savedPlaces, historyMoments ?? allMoments),
    [savedPlaces, historyMoments, allMoments],
  );
  const [editEmojiOpen, setEditEmojiOpen] = useState(false);
  const editFileInputRef = useRef<HTMLInputElement>(null);
  
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const editRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recapContentRef = useRef<HTMLDivElement>(null);
  const recapRightColRef = useRef<HTMLDivElement>(null);
  const [recapMenuOpen, setRecapMenuOpen] = useState(false);
  const [recapInputDock, setRecapInputDock] = useState<{ left: number; width: number } | null>(null);
  const dailyArtwork = useMemo(() => getDailyArtwork(selectedDate), [selectedDate]);
  const [headerImageSrc, setHeaderImageSrc] = useState(homepageImageUrl || dailyArtwork.imageUrl);
  const [timeBreakdownRange, setTimeBreakdownRange] = useState<TimeBreakdownRange>('today');
  
  
  const today = selectedDate;
  const selectedDateStr = format(today, 'yyyy-MM-dd');
  const todayMoments = getMomentsForDate(format(today, 'yyyy-MM-dd'));
  // The demo is pinned to 2026-04-08 (Index.tsx demoFixedDate), so treat that as "today" there.
  const isSelectedToday = isDemo ? selectedDateStr === '2026-04-08' : isToday(selectedDate);

  // Recap composer: as soon as you start a moment for today, attach where you
  // are (snapping to a place you've logged within 60 m so names stay
  // consistent). Tap the chip to change it, × to drop it; once dropped it stays
  // off for this draft.
  const autoLocDismissedRef = useRef(false);
  const autoLocBusyRef = useRef(false);
  const [locationAutoFilled, setLocationAutoFilled] = useState(false);
  const composing = Boolean(text.trim() || selectedPhotos.length > 0);
  useEffect(() => {
    if (!composing || !isSelectedToday || selectedLocation || autoLocDismissedRef.current || autoLocBusyRef.current) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    try { if (sessionStorage.getItem('capture-geo-denied') === '1') return; } catch { /* private mode */ }
    autoLocBusyRef.current = true;
    let cancelled = false;
    void (async () => {
      try {
        const [{ getGeoPosition, classifyGeoError }, { reversePlace }, { autoFillCapturePlace }] = await Promise.all([
          import('@/lib/geolocation'), import('@/lib/geoClient'), import('@/lib/capturePlace'),
        ]);
        let here: { lat: number; lng: number };
        try {
          here = await getGeoPosition({ force: false, allowCache: true });
        } catch (err) {
          if (classifyGeoError(err) === 'permission') {
            try { sessionStorage.setItem('capture-geo-denied', '1'); } catch { /* ignore */ }
          }
          return;
        }
        let place: Awaited<ReturnType<typeof reversePlace>> | null = null;
        try {
          place = await reversePlace({ lat: here.lat, lng: here.lng, lang });
        } catch {
          place = null;
        }
        const known = (historyMoments ?? [])
          .filter(m => m.location && Number.isFinite(m.location.lat) && Number.isFinite(m.location.lng))
          .map(m => ({ name: m.location!.name, lat: m.location!.lat, lng: m.location!.lng, category: m.location!.category }));
        // No real name from reverse geocoding: leave the place empty (a known place in range may still match).
        const chosen = autoFillCapturePlace(here, known, place);
        if (cancelled || !chosen || autoLocDismissedRef.current) return;
        setSelectedLocation(prev => prev ?? chosen);
        setLocationAutoFilled(true);
      } finally {
        autoLocBusyRef.current = false;
      }
    })();
    return () => { cancelled = true; };
  }, [composing, isSelectedToday, selectedLocation, historyMoments, lang]);

  // A new draft starts fresh: allow auto-location again after a send/clear.
  useEffect(() => {
    if (!composing && !selectedLocation) {
      autoLocDismissedRef.current = false;
      setLocationAutoFilled(false);
    }
  }, [composing, selectedLocation]);
  const hasYesterdayMoments = getMomentsForDate(format(subDays(today, 1), 'yyyy-MM-dd')).length > 0;

  useEffect(() => {
    setHeaderImageSrc(homepageImageUrl || dailyArtwork.imageUrl);
  }, [dailyArtwork.imageUrl, homepageImageUrl]);

  // Sort moments by effective start time (timer_started_at or createdAt), chronologically
  const sortedMoments = useMemo(() => {
    return [...todayMoments].sort((a, b) => {
      const aTime = a.timer_started_at ? new Date(a.timer_started_at).getTime() : new Date(a.createdAt).getTime();
      const bTime = b.timer_started_at ? new Date(b.timer_started_at).getTime() : new Date(b.createdAt).getTime();
      return aTime - bTime;
    });
  }, [todayMoments]);

  // Calculate non-overlapping time coverage percentage
  const timeRecordedPct = useMemo(() => {
    const wakeMin = WAKE_HOUR * 60 + WAKE_MINUTE;
    const bedMin = BEDTIME_HOUR * 60 + BEDTIME_MINUTE;
    const totalDayMin = bedMin - wakeMin;
    if (totalDayMin <= 0) return 0;

    // Collect all time intervals from todos and moments
    const intervals: [number, number][] = [];
    
    // From moments
    todayMoments.forEach(m => {
      if (m.timer_started_at && m.timer_ended_at) {
        const s = new Date(m.timer_started_at);
        const e = new Date(m.timer_ended_at);
        intervals.push([s.getHours() * 60 + s.getMinutes(), e.getHours() * 60 + e.getMinutes()]);
      }
    });

    // From completed todos
    (completedTodos || []).forEach(t => {
      if (t.timer_started_at && t.timer_ended_at) {
        const s = parseISO(t.timer_started_at);
        const e = parseISO(t.timer_ended_at);
        intervals.push([s.getHours() * 60 + s.getMinutes(), e.getHours() * 60 + e.getMinutes()]);
      }
    });

    importedEvents.forEach(event => {
      const startIso = getImportedEventEffectiveStart(event);
      const endIso = getImportedEventEffectiveEnd(event);
      if (startIso && endIso) {
        const s = parseISO(startIso);
        const e = parseISO(endIso);
        intervals.push([s.getHours() * 60 + s.getMinutes(), e.getHours() * 60 + e.getMinutes()]);
      }
    });

    if (intervals.length === 0) return 0;

    // Merge overlapping intervals
    intervals.sort((a, b) => a[0] - b[0]);
    const merged: [number, number][] = [intervals[0]];
    for (let i = 1; i < intervals.length; i++) {
      const last = merged[merged.length - 1];
      if (intervals[i][0] <= last[1]) {
        last[1] = Math.max(last[1], intervals[i][1]);
      } else {
        merged.push(intervals[i]);
      }
    }

    const coveredMin = merged.reduce((sum, [s, e]) => sum + Math.max(0, Math.min(e, bedMin) - Math.max(s, wakeMin)), 0);
    return Math.round((coveredMin / totalDayMin) * 100);
  }, [todayMoments, completedTodos, importedEvents]);

  const shouldShowSampleTag = (moment: Moment) => {
    if (!moment.id.startsWith('sample-')) return false;
    // If the stored text already contains the tag, avoid duplicating in UI.
    return !(moment.text || '').includes('(sample)');
  };

  const timelineItems = useMemo(() => {
    type TimelineItem =
      | { type: 'todo'; data: Todo; time: Date; endTime?: Date; isPlanOutline?: boolean }
      | { type: 'moment'; data: Moment; time: Date; endTime?: Date; isPlanOutline?: boolean }
      | { type: 'imported'; data: ImportedEvent; time: Date; endTime?: Date; isPlanOutline?: boolean };

    const items: TimelineItem[] = [];

    completedTodos?.forEach(todo => {
      const time = todo.timer_started_at ? parseISO(todo.timer_started_at) : parseISO(todo.created_at);
      const endTime = todo.timer_ended_at ? parseISO(todo.timer_ended_at) : undefined;
      items.push({ type: 'todo', data: todo, time, endTime });
    });

    allTodos?.forEach(todo => {
      if (todo.is_completed) return;
      if (!todo.timer_started_at || !todo.timer_ended_at) return;
      if ((todo.timer_seconds || 0) <= 0) return;
      const time = parseISO(todo.timer_started_at);
      const endTime = parseISO(todo.timer_ended_at);
      items.push({ type: 'todo', data: todo, time, endTime });
    });

    allTodos?.forEach(todo => {
      if (todo.is_completed || !todo.timer_started_at) return;
      if (!todo.timer_ended_at) return;
      if ((todo.timer_seconds || 0) > 0) return;
      const time = parseISO(todo.timer_started_at);
      const endTime = parseISO(todo.timer_ended_at);
      const now = Date.now();
      if (endTime.getTime() > now) return;
      const createdAt = parseISO(todo.created_at).getTime();
      if (createdAt > endTime.getTime()) return;
      items.push({ type: 'todo', data: todo, time, endTime, isPlanOutline: true });
    });

    sortedMoments.forEach(moment => {
      const time = moment.timer_started_at ? parseISO(moment.timer_started_at) : parseISO(moment.createdAt);
      const endTime = moment.timer_ended_at ? parseISO(moment.timer_ended_at) : undefined;
      items.push({ type: 'moment', data: moment, time, endTime });
    });

    importedEvents.forEach(event => {
      const startIso = getImportedEventEffectiveStart(event);
      const endIso = getImportedEventEffectiveEnd(event);
      const time = parseISO(startIso);
      const endTime = endIso ? parseISO(endIso) : undefined;
      if (Number.isFinite(time.getTime())) {
        items.push({ type: 'imported', data: event, time, endTime });
      }
    });

    items.sort((a, b) => a.time.getTime() - b.time.getTime());
    return items;
  }, [completedTodos, allTodos, sortedMoments, importedEvents]);

  const todayTimeBreakdownRows = useMemo(() => {
    return timelineItems
      .filter((item) => !item.isPlanOutline && !!item.endTime)
      .map((item) => {
        const title = item.type === 'todo'
          ? item.data.title
          : item.type === 'moment'
            ? item.data.text
            : item.data.title;
        const tags = item.type === 'todo' ? item.data.tags : item.type === 'moment' ? item.data.tags : undefined;
        const workType = item.type === 'todo'
          ? getWorkType({ entity: 'todo', id: item.data.id, title, tags })
          : item.type === 'moment'
            ? getWorkType({ entity: 'moment', id: item.data.id, title, text: title, tags })
            : 'shallow';
        const startMs = item.time.getTime();
        const endMs = item.endTime ? item.endTime.getTime() : startMs;
        const durationMin = Math.max(0, Math.round((endMs - startMs) / 60000));
        return { workType, durationMin };
      });
  }, [timelineItems, getWorkType]);

  const todayTimeBreakdown = useMemo(() => {
    return buildTodayWorkTypeBreakdown(todayTimeBreakdownRows);
  }, [todayTimeBreakdownRows]);

  const rangedMomentTimeBreakdown = useMemo(() => {
    if (!historyMoments?.length) return [];
    const selectedDateKey = format(selectedDate, 'yyyy-MM-dd');
    const rangeStart = timeBreakdownRange === 'week'
      ? startOfWeek(selectedDate, { weekStartsOn: 1 })
      : new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
    const rangeEnd = timeBreakdownRange === 'week'
      ? addDays(rangeStart, 6)
      : new Date(selectedDate.getFullYear(), selectedDate.getMonth() + 1, 0);
    const startKey = format(rangeStart, 'yyyy-MM-dd');
    const endKey = format(rangeEnd, 'yyyy-MM-dd');

    const historicalRows = historyMoments
        .filter((moment) => {
          if (moment.date < startKey || moment.date > endKey) return false;
          if (moment.date === selectedDateKey) return false;
          return true;
        })
        .map((moment) => {
          const title = parseSubtitleDetail(moment.text).subtitle || '';
          const workType = getWorkType({
            entity: 'moment',
            id: moment.id,
            title,
            text: title,
            tags: moment.tags,
          });
          let durationMin = 0;
          if (moment.timer_started_at && moment.timer_ended_at) {
            const startMs = parseISO(moment.timer_started_at).getTime();
            const endMs = parseISO(moment.timer_ended_at).getTime();
            if (Number.isFinite(startMs) && Number.isFinite(endMs)) {
              durationMin = Math.max(0, Math.round((endMs - startMs) / 60000));
            }
          } else if ((moment.timer_seconds || 0) > 0) {
            durationMin = Math.max(0, Math.round((moment.timer_seconds || 0) / 60));
          }
          return { workType, durationMin };
        });

    return buildTodayWorkTypeBreakdown([
      ...todayTimeBreakdownRows,
      ...historicalRows,
    ]);
  }, [historyMoments, selectedDate, timeBreakdownRange, getWorkType, todayTimeBreakdownRows]);

  const activeTimeBreakdown = timeBreakdownRange === 'today' ? todayTimeBreakdown : rangedMomentTimeBreakdown;
  // Don't keep a tall empty "Time Breakdown" card on mobile days with no timed
  // aggregates — it pushes Timeline off-screen for almost no information.
  const shouldShowTimeBreakdownCard = activeTimeBreakdown.length > 0;
  const priorityAlignment = useMemo(() => {
    const rankedTodos = [...(allTodos ?? [])]
      .filter((todo) => !todo.parent_due_id && todo.date === selectedDateStr)
      .sort((a, b) => a.sort_order - b.sort_order);

    if (rankedTodos.length === 0) return null;

    const topTodos = rankedTodos.slice(0, Math.min(2, rankedTodos.length));
    if (topTodos.length === 0) return null;

    const actualMinutesForTodo = (todo: Todo) => {
      if ((todo.timer_seconds || 0) > 0) {
        return Math.max(0, Math.round((todo.timer_seconds || 0) / 60));
      }
      if (!todo.timer_started_at || !todo.timer_ended_at) return 0;
      const startMs = parseISO(todo.timer_started_at).getTime();
      const endMs = parseISO(todo.timer_ended_at).getTime();
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return 0;
      return Math.max(0, Math.round((endMs - startMs) / 60000));
    };

    const topTodoIds = new Set(topTodos.map((todo) => todo.id));
    const timedTodos = rankedTodos.map((todo) => ({ todo, actualMin: actualMinutesForTodo(todo) }));
    const totalTrackedMin = timedTodos.reduce((sum, entry) => sum + entry.actualMin, 0);
    const topTrackedMin = timedTodos
      .filter((entry) => topTodoIds.has(entry.todo.id))
      .reduce((sum, entry) => sum + entry.actualMin, 0);
    const touchedTopCount = topTodos.filter((todo) => actualMinutesForTodo(todo) > 0 || todo.is_completed).length;
    const completedTopCount = topTodos.filter((todo) => todo.is_completed).length;
    const sharePct = totalTrackedMin > 0 ? Math.round((topTrackedMin / totalTrackedMin) * 100) : 0;
    const firstUntouched = topTodos.find((todo) => actualMinutesForTodo(todo) <= 0 && !todo.is_completed) ?? null;
    const strongestLowerPriority = timedTodos
      .filter((entry) => !topTodoIds.has(entry.todo.id) && entry.actualMin > 0)
      .sort((a, b) => b.actualMin - a.actualMin)[0] ?? null;

    if (totalTrackedMin === 0 && completedTopCount === 0) return null;

    const tone = sharePct >= 60 && touchedTopCount === topTodos.length
      ? 'aligned'
      : sharePct >= 40 || touchedTopCount > 0
        ? 'mixed'
        : 'drifted';

    return {
      tone,
      topCount: topTodos.length,
      sharePct,
      touchedTopCount,
      completedTopCount,
      firstUntouchedTitle: firstUntouched?.title ?? null,
      strongestLowerPriorityTitle: strongestLowerPriority?.todo.title ?? null,
      strongestLowerPriorityMin: strongestLowerPriority?.actualMin ?? 0,
    };
  }, [allTodos, selectedDateStr]);

  // Click outside saves, through the same saveEdit as the Save button (so time edits aren't dropped).
  const saveEditRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (!editingMoment) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target?.closest('[data-edit-popover="true"]')) return;
      if (editRef.current && !editRef.current.contains(target as Node)) saveEditRef.current();
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [editingMoment]);

  // Inline timeline insertion handler
  const handleInlineInsert = useCallback(async (timeStr: string) => {
    if (inlineInsertSubmitting || (!inlineInsertText.trim() && inlineInsertPhotos.length === 0)) return;
    setInlineInsertSubmitting(true);
    try {
      // If no emoji provided, classify mood from text
      const insertText = inlineInsertText.trim();
      const moodEmoji = insertText ? classifyMood(insertText).emoji : null;
      const result = await onAddMoment({ text: insertText, photos: inlineInsertPhotos, emoji: moodEmoji || undefined });
      if (result && result.id && onEditMoment) {
        const dateStr = format(selectedDate, 'yyyy-MM-dd');
        const startISO = new Date(`${dateStr}T${timeStr}:00`).toISOString();
        await Promise.resolve(onEditMoment(result.id, {
          timer_started_at: startISO,
          timer_ended_at: null,
          timer_seconds: null,
        } as Partial<Moment>));
      }
      setInlineInsertText('');
      setInlineInsertPhotos([]);
      setInlineInsertTime(null);
    } finally {
      setInlineInsertSubmitting(false);
    }
  }, [inlineInsertSubmitting, inlineInsertText, inlineInsertPhotos, onAddMoment, onEditMoment, selectedDate]);

  const handleSend = useCallback(async () => {
    if (isSubmitting || (!text.trim() && !selectedLocation && !selectedEmoji && selectedPhotos.length === 0 && selectedLinks.length === 0 && selectedTags.length === 0)) return;

    setIsSubmitting(true);
    try {
      const rawText = lightlyPolishRecapText(text);
      
      let finalText = rawText || undefined;
      if (rawText && shouldSummarize(rawText)) {
        const { title, detail } = buildLocalSummary(rawText);
        finalText = detail ? title + DETAIL_SEPARATOR + detail : title;
      }

      // If user didn't pick an emoji, try to auto-classify from text (only when there's text)
      let chosenEmoji: string | undefined = selectedEmoji || undefined;
      if (!chosenEmoji && finalText) {
        const cls = classifyMood(finalText as string);
        if (cls.emoji) chosenEmoji = cls.emoji;
      }

      const result = await onAddMoment({
        text: finalText,
        emoji: chosenEmoji,
        photos: selectedPhotos,
        links: selectedLinks,
        location: selectedLocation || undefined,
        tags: allFinalTags.length > 0 ? allFinalTags : undefined,
      });

      if (result && result.id && inputStartTime && onEditMoment) {
        const dateStr = format(selectedDate, 'yyyy-MM-dd');
        const startISO = new Date(`${dateStr}T${inputStartTime}:00`).toISOString();
        const isSameTime = !inputEndTime || inputEndTime === inputStartTime;
        const endISO = isSameTime ? undefined : new Date(`${dateStr}T${inputEndTime}:00`).toISOString();
        const diffSec = endISO ? Math.max(0, Math.floor((new Date(endISO).getTime() - new Date(startISO).getTime()) / 1000)) : undefined;
        await Promise.resolve(onEditMoment(result.id, {
          timer_started_at: startISO,
          timer_ended_at: endISO || null,
          timer_seconds: diffSec ?? null,
        } as Partial<Moment>));
      }

      // Create reminder if enabled
      if (reminderConfig.enabled) {
        await addReminder(
          rawText || selectedEmoji || 'Reminder',
          reminderConfig.intervalDays,
          `From moment: ${rawText}`
        );
      }

      setText('');
      setSelectedEmoji(null);
      setSelectedLocation(null);
      setSelectedPhotos([]);
      setSelectedLinks([]);
      setSelectedTags([]);
      setReminderConfig({ enabled: false, intervalDays: 30 });
      setInputStartTime(format(new Date(), 'HH:mm'));
      setInputEndTime(format(new Date(), 'HH:mm'));
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
    } finally {
      setIsSubmitting(false);
    }
  }, [isSubmitting, text, selectedEmoji, selectedLocation, selectedPhotos, selectedLinks, selectedTags, onAddMoment, inputStartTime, inputEndTime, selectedDate, onEditMoment, reminderConfig, addReminder, allFinalTags]);

  const addLinkPreview = useCallback(async (rawUrl: string) => {
    const url = normalizeUrl(rawUrl);
    if (!url) {
      toast.error('Invalid link');
      return false;
    }
    const siteFallback = (() => {
      try {
        return new URL(url).hostname.replace(/^www\./, '');
      } catch {
        return url;
      }
    })();

    let shouldFetch = false;
    setSelectedLinks(prev => {
      if (prev.some(link => link.url === url)) return prev;
      shouldFetch = true;
      return [...prev, { url, siteName: siteFallback, title: siteFallback }];
    });
    if (!shouldFetch) return true;

    setIsResolvingLink(true);
    try {
      const { data, error } = await supabase.functions.invoke('link-preview', {
        body: { url },
      });

      if (error) {
        console.error('Link preview failed:', error);
        toast.warning('Preview unavailable, link added anyway');
        return true;
      }

      const preview: MomentLinkPreview = {
        url,
        title: typeof data?.title === 'string' ? data.title : siteFallback,
        description: typeof data?.description === 'string' ? data.description : undefined,
        image: typeof data?.image === 'string' ? data.image : undefined,
        siteName: typeof data?.siteName === 'string' ? data.siteName : siteFallback,
      };

      setSelectedLinks(prev => prev.map(link => link.url === url ? { ...link, ...preview } : link));
      return true;
    } catch (err) {
      console.error('Link preview exception:', err);
      toast.warning('Preview unavailable, link added anyway');
      return true;
    } finally {
      setIsResolvingLink(false);
    }
  }, []);

  const handleSendAndStartTimer = async () => {

                  if (isSubmitting || !canSend) return;
                  setIsSubmitting(true);
                  try {
                    const rawText = lightlyPolishRecapText(text);
                    let finalText = rawText || undefined;
                    if (rawText && shouldSummarize(rawText)) {
                      const { title, detail } = buildLocalSummary(rawText);
                      finalText = detail ? title + DETAIL_SEPARATOR + detail : title;
                    }
                    const result = await onAddMoment({
                      text: finalText,
                      emoji: selectedEmoji || undefined,
                      photos: selectedPhotos,
                      links: selectedLinks,
                      location: selectedLocation || undefined,
                      tags: allFinalTags.length > 0 ? allFinalTags : undefined,
                    });
                    if (result && result.id && inputStartTime && onEditMoment) {
                      const dateStr = format(selectedDate, 'yyyy-MM-dd');
                      const startISO = new Date(`${dateStr}T${inputStartTime}:00`).toISOString();
                      const isSameTime = !inputEndTime || inputEndTime === inputStartTime;
                      const endISO = isSameTime ? undefined : new Date(`${dateStr}T${inputEndTime}:00`).toISOString();
                      const diffSec = endISO ? Math.max(0, Math.floor((new Date(endISO).getTime() - new Date(startISO).getTime()) / 1000)) : undefined;
                      await Promise.resolve(onEditMoment(result.id, {
                        timer_started_at: startISO, timer_ended_at: endISO || null, timer_seconds: diffSec ?? null,
                      } as Partial<Moment>));
                    }
                    if (reminderConfig.enabled && result) {
                      await addReminder(text.trim() || selectedEmoji || 'Reminder', reminderConfig.intervalDays, `From moment: ${text.trim()}`);
                    }
                    setText(''); setSelectedEmoji(null); setSelectedLocation(null); setSelectedPhotos([]); setSelectedLinks([]); setSelectedTags([]);
                    setReminderConfig({ enabled: false, intervalDays: 30 });
                    setInputStartTime(format(new Date(), 'HH:mm')); setInputEndTime(format(new Date(), 'HH:mm'));
                    if (textareaRef.current) textareaRef.current.style.height = 'auto';
                    if (result && result.id) startMomentTimer(result);
                  } finally { setIsSubmitting(false); }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    let handledImage = false;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        e.preventDefault();
        handledImage = true;
        const file = item.getAsFile();
        if (!file) continue;
        const reader = new FileReader();
        reader.onload = (ev) => {
          const dataUrl = ev.target?.result as string;
          if (dataUrl) setSelectedPhotos(prev => [...prev, dataUrl]);
        };
        reader.readAsDataURL(file);
      }
    }
    if (handledImage) return;

    const pastedText = e.clipboardData.getData('text/plain');
    const pastedUrl = extractFirstUrl(pastedText);
    if (pastedUrl && isStandaloneUrl(pastedUrl)) {
      e.preventDefault();
      void addLinkPreview(pastedUrl);
    }
  };

  const addInlineInsertFiles = (files: File[]) => {
    const validFiles = files.filter(f => validatePhotoFile(f));
    if (!validFiles.length || !canAddMorePhotos(inlineInsertPhotos.length, validFiles.length)) return;
    validFiles.forEach(file => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const dataUrl = event.target?.result as string;
        if (dataUrl) setInlineInsertPhotos(prev => [...prev, dataUrl]);
      };
      reader.readAsDataURL(file);
    });
  };

  const handleInlineInsertFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.currentTarget.files || []);
    e.currentTarget.value = '';
    addInlineInsertFiles(files);
  };

  const handleInlineInsertPaste = (e: React.ClipboardEvent) => {
    const files = Array.from(e.clipboardData?.items || [])
      .filter(item => item.type.startsWith('image/'))
      .map(item => item.getAsFile())
      .filter((f): f is File => !!f);
    if (!files.length) return;
    e.preventDefault();
    addInlineInsertFiles(files);
  };

  const closeInlineInsert = () => {
    setInlineInsertTime(null);
    setInlineInsertText('');
    setInlineInsertPhotos([]);
  };

  // Tapping elsewhere closes an EMPTY "Fill in" box. Once something is typed
  // or a photo is added it stays until sent or cancelled with ×, so a stray
  // tap never throws a draft away.
  const inlineInsertBoxRef = useRef<HTMLDivElement>(null);
  const inlineInsertEmpty = !inlineInsertText.trim() && inlineInsertPhotos.length === 0;
  useEffect(() => {
    if (inlineInsertTime === null || !inlineInsertEmpty) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target || inlineInsertBoxRef.current?.contains(target)) return;
      // Popovers and menus opened from the box render in portals.
      if (target.closest('[data-radix-popper-content-wrapper], [role="dialog"], [role="menu"], [role="listbox"]')) return;
      setInlineInsertTime(null);
      setInlineInsertText('');
      setInlineInsertPhotos([]);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [inlineInsertTime, inlineInsertEmpty]);

  const handlePhotoClick = () => {
    // Open the native picker in the user gesture. On iOS it already offers
    // camera and library choices, so another sheet duplicates the same step.
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.currentTarget.files || []);
    // Clear before validation/read so rejected files and retries never stick.
    e.currentTarget.value = '';
    if (!files.length) return;
    const validFiles = files.filter(f => validatePhotoFile(f));
    if (!canAddMorePhotos(selectedPhotos.length, validFiles.length)) return;
    
    validFiles.forEach(file => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const dataUrl = event.target?.result as string;
        if (dataUrl) {
          setSelectedPhotos(prev => [...prev, dataUrl]);
        }
      };
      reader.readAsDataURL(file);
    });
    
  };

  const removePhoto = (index: number) => {
    setSelectedPhotos(prev => prev.filter((_, i) => i !== index));
  };

  const startEdit = (moment: Moment, focus: 'title' | 'notes' = 'title') => {
    const { subtitle, detail } = parseSubtitleDetail(moment.text);
    setEditingMoment(moment.id);
    setEditFocus(focus);
    setEditText(subtitle);
    setEditDetailText(detail ?? '');
    // "Add note" on a moment without one: start on a fresh line under the title.
    setEditBody(detail?.trim() ? `${subtitle}\n${detail}` : focus === 'notes' ? `${subtitle}\n` : subtitle);
    setEditEmoji(moment.emoji || null);
    setEditLocation(moment.location ? { ...moment.location, category: moment.location.category || 'other' } : null);
    setEditPhotos(uniquePhotoList(moment.photos || []));
    setEditTags(moment.tags || []);
    editMomentRef.current = moment;
    setEditTimeStart(moment.timer_started_at ? format(parseISO(moment.timer_started_at), 'HH:mm') : null);
    setEditTimeEnd(moment.timer_ended_at ? format(parseISO(moment.timer_ended_at), 'HH:mm') : '');
  };

  const handleEditFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.currentTarget.files || []);
    // Clear before validation/read so rejected files and retries never stick.
    e.currentTarget.value = '';
    if (!files.length) return;
    const validFiles = files.filter(f => validatePhotoFile(f));
    if (!canAddMorePhotos(editPhotos.length, validFiles.length)) return;
    
    validFiles.forEach(file => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const dataUrl = event.target?.result as string;
        if (dataUrl) {
          setEditPhotos(prev => uniquePhotoList([...prev, dataUrl]));
        }
      };
      reader.readAsDataURL(file);
    });
    
  };

  // "+" after a moment's photos: pick photos and save them straight onto the
  // moment — no need to open the editor first.
  const quickPhotoInputRef = useRef<HTMLInputElement>(null);
  const quickPhotoMomentRef = useRef<Moment | null>(null);
  const openQuickPhoto = (moment: Moment) => {
    quickPhotoMomentRef.current = moment;
    quickPhotoInputRef.current?.click();
  };
  const handleQuickPhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.currentTarget.files || []);
    e.currentTarget.value = '';
    const moment = quickPhotoMomentRef.current;
    if (!moment || !files.length || !onEditMoment) return;
    const valid = files.filter(f => validatePhotoFile(f));
    if (!canAddMorePhotos(moment.photos.length, valid.length)) return;
    const urls = await Promise.all(valid.map(file => new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = (ev) => resolve((ev.target?.result as string) || '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    })));
    const added = urls.filter(Boolean);
    if (added.length) onEditMoment(moment.id, { photos: uniquePhotoList([...moment.photos, ...added]) } as Partial<Moment>);
  };

  const removeEditPhoto = (index: number) => {
    setEditPhotos(prev => prev.filter((_, i) => i !== index));
  };

  const saveEdit = () => {
    if (editingMoment && onEditMoment) {
      const trimmedTitle = editText.trim();
      const trimmedDetail = editDetailText?.trim();
      const finalText = trimmedDetail ? trimmedTitle + DETAIL_SEPARATOR + trimmedDetail : trimmedTitle;
      const timeUpdate: Partial<Moment> = {};
      const original = editMomentRef.current;
      if (original?.id === editingMoment && original.timer_started_at && editTimeStart) {
        const origStart = format(parseISO(original.timer_started_at), 'HH:mm');
        const origEnd = original.timer_ended_at ? format(parseISO(original.timer_ended_at), 'HH:mm') : '';
        if (editTimeStart !== origStart || editTimeEnd !== origEnd) {
          const fallbackDateStr = format(parseISO(original.date || original.createdAt), 'yyyy-MM-dd');
          const span = buildTimerSpanISO(editTimeStart, editTimeEnd || editTimeStart, {
            anchorISO: original.timer_started_at,
            fallbackDateStr,
          });
          if (span) {
            Object.assign(timeUpdate, editTimeEnd
              ? { timer_started_at: span.startISO, timer_ended_at: span.endISO, timer_seconds: span.seconds }
              : { timer_started_at: span.startISO });
          }
        }
      }
      onEditMoment(editingMoment, {
        text: finalText || undefined,
        emoji: editEmoji || undefined,
        location: editLocation ?? null,
        photos: uniquePhotoList(editPhotos),
        tags: editTags,
        ...timeUpdate,
      } as Partial<Moment>);
    }
    setEditingMoment(null);
  };
  saveEditRef.current = saveEdit;

  // Opening the editor from "Add note" / a note puts the caret at the end (in
  // the note); from the title, at the end of the first line.
  useEffect(() => {
    if (!editingMoment) return;
    const id = requestAnimationFrame(() => {
      const el = editTextareaRef.current;
      if (!el) return;
      const nl = el.value.indexOf('\n');
      const pos = editFocus === 'notes' || nl === -1 ? el.value.length : nl;
      el.focus();
      el.setSelectionRange(pos, pos);
    });
    return () => cancelAnimationFrame(id);
  }, [editingMoment, editFocus]);

  useEffect(() => {
    if (todayMode === 'plan') return;

    const updateRecapInputDock = () => {
      if (dockMeasureBlocked()) return;
      const el = recapRightColRef.current ?? recapContentRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const gutter = 8;
      const left = Math.max(gutter, Math.round(rect.left + gutter));
      const rightPad = gutter;
      const maxWidth = Math.max(0, window.innerWidth - left - rightPad);
      const width = Math.min(maxWidth, Math.max(260, Math.round(rect.width - gutter * 2)));
      setRecapInputDock({ left, width });
    };

    updateRecapInputDock();

    const resizeObserver = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => updateRecapInputDock())
      : null;
    const observe = recapRightColRef.current ?? recapContentRef.current;
    if (resizeObserver && observe) resizeObserver.observe(observe);

    const unsubscribe = subscribeDockMeasure(updateRecapInputDock);

    return () => {
      resizeObserver?.disconnect();
      unsubscribe();
    };
  }, [todayMode]);

  const canSend = text.trim() || selectedLocation || selectedEmoji || selectedPhotos.length > 0 || selectedLinks.length > 0 || selectedTags.length > 0;

  return (
    <div className="flex-1 flex flex-col">
      {/* Moment focusing overlay */}
      {showMomentTimerOverlay && timerMomentId && (
        <div
          className="fixed inset-0 z-50 bg-background flex flex-col items-center justify-center gap-10 animate-fade-in cursor-pointer"
          onClick={() => setShowMomentTimerOverlay(false)}
        >
          <p className="text-xs text-muted-foreground/60">
            {momentTimerPaused ? 'Paused' : 'Focusing'}
          </p>
          <p className="text-base font-medium text-foreground/80">{timerMomentTitle}</p>
          <div className="text-5xl tabular-nums font-extralight text-foreground/30">
            {String(Math.floor(momentTimerElapsed / 3600)).padStart(2, '0')}:{String(Math.floor((momentTimerElapsed % 3600) / 60)).padStart(2, '0')}
          </div>
          {momentTimerPaused && momentPauseElapsed > 0 && (
            <p className="text-sm tabular-nums text-muted-foreground/50">
              paused {String(Math.floor(momentPauseElapsed / 60)).padStart(2, '0')}:{String(momentPauseElapsed % 60).padStart(2, '0')}
            </p>
          )}
          <div className="flex items-center gap-6" onClick={e => e.stopPropagation()}>
            <button onClick={() => { setMomentTimerPaused(p => !p); setMomentPauseElapsed(0); }} aria-label={momentTimerPaused ? 'Resume' : 'Pause'} className="w-12 h-12 rounded-full border border-border/50 flex items-center justify-center text-foreground/60 hover:text-foreground transition-colors">
              {momentTimerPaused ? <Play size={20} /> : <Pause size={20} />}
            </button>
            <button onClick={handleMomentTimerStop} aria-label="Stop timer" className="w-10 h-10 rounded-full border border-border/30 flex items-center justify-center text-primary/60 hover:text-primary transition-colors"><Square size={14} /></button>
            <button onClick={handleMomentTimerCancel} aria-label="Cancel timer" className="w-10 h-10 rounded-full border border-border/30 flex items-center justify-center text-destructive/50 hover:text-destructive transition-colors"><X size={14} /></button>
          </div>
          <p className="text-xs text-muted-foreground/30 mt-4">tap anywhere to minimize</p>
        </div>
      )}

      {/* Photo lightbox — swipe / arrows; counter instead of N dots for large sets */}
      <input ref={quickPhotoInputRef} type="file" accept="image/*" multiple onChange={(e) => { void handleQuickPhotoChange(e); }} className="hidden" />
      {lightboxPhotos && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-background/95 backdrop-blur-sm animate-fade-in"
          onClick={() => setLightboxPhotos(null)}
          onKeyDown={(e) => {
            if (!lightboxPhotos) return;
            if (e.key === 'Escape') setLightboxPhotos(null);
            if (e.key === 'ArrowRight' && lightboxPhotos.index < lightboxPhotos.photos.length - 1) {
              setLightboxPhotos({ ...lightboxPhotos, index: lightboxPhotos.index + 1 });
            }
            if (e.key === 'ArrowLeft' && lightboxPhotos.index > 0) {
              setLightboxPhotos({ ...lightboxPhotos, index: lightboxPhotos.index - 1 });
            }
          }}
          role="dialog"
          aria-modal="true"
        >
          <button
            type="button"
            onClick={() => setLightboxPhotos(null)}
            className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 z-10 rounded-full bg-background/70 p-2 text-muted-foreground hover:text-foreground"
            aria-label="Close"
          >
            <X size={22} />
          </button>
          <div
            className="relative flex w-full max-w-[96vw] flex-col items-center gap-3 px-2"
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => {
              (e.currentTarget as HTMLElement).dataset.touchX = String(e.touches[0]?.clientX ?? 0);
            }}
            onTouchEnd={(e) => {
              const start = Number((e.currentTarget as HTMLElement).dataset.touchX || 0);
              const end = e.changedTouches[0]?.clientX ?? start;
              const dx = end - start;
              if (Math.abs(dx) < 48) return;
              if (dx < 0 && lightboxPhotos.index < lightboxPhotos.photos.length - 1) {
                setLightboxPhotos({ ...lightboxPhotos, index: lightboxPhotos.index + 1 });
              } else if (dx > 0 && lightboxPhotos.index > 0) {
                setLightboxPhotos({ ...lightboxPhotos, index: lightboxPhotos.index - 1 });
              }
            }}
          >
            <StorageImage
              src={lightboxPhotos.photos[lightboxPhotos.index]}
              alt=""
              className="max-h-[78vh] max-w-full rounded-xl object-contain"
            />
            {lightboxPhotos.photos.length > 1 && (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={lightboxPhotos.index === 0}
                  onClick={() => setLightboxPhotos({ ...lightboxPhotos, index: lightboxPhotos.index - 1 })}
                  className="rounded-full border border-border/50 bg-background/80 p-2 text-foreground disabled:opacity-30"
                  aria-label="Previous photo"
                >
                  <ChevronLeft size={18} />
                </button>
                <span className="min-w-[4.5rem] text-center tabular-nums text-footnote text-muted-foreground">
                  {lightboxPhotos.index + 1} / {lightboxPhotos.photos.length}
                </span>
                <button
                  type="button"
                  disabled={lightboxPhotos.index >= lightboxPhotos.photos.length - 1}
                  onClick={() => setLightboxPhotos({ ...lightboxPhotos, index: lightboxPhotos.index + 1 })}
                  className="rounded-full border border-border/50 bg-background/80 p-2 text-foreground disabled:opacity-30"
                  aria-label="Next photo"
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Moment timer summary */}
      {showMomentTimerSummary && momentTimerStartedAt && (
        <MomentTimerSummary
          title={timerMomentTitle}
          elapsed={momentTimerElapsed}
          startedAt={momentTimerStartedAt}
          onConfirm={handleMomentTimerConfirm}
          onCancel={handleMomentTimerCancel}
        />
      )}

      {/* Floating mini timer for moments */}
      {timerMomentId && !showMomentTimerOverlay && !showMomentTimerSummary && (
        <button
          onClick={() => setShowMomentTimerOverlay(true)}
          className={cn(
            "fixed bottom-20 right-3 z-40 flex items-center gap-2.5 px-4 py-2.5 rounded-2xl shadow-lg transition-colors border",
            momentTimerPaused ? "bg-muted border-border text-muted-foreground" : "bg-primary/10 border-primary/30 text-foreground"
          )}
        >
          <Timer size={16} className="text-primary" />
          <div className="flex flex-col">
            <span className="text-xs truncate max-w-[120px] font-medium">{timerMomentTitle}</span>
            <span className="text-base tabular-nums font-semibold text-primary">{String(Math.floor(momentTimerElapsed / 60)).padStart(2, '0')}:{String(momentTimerElapsed % 60).padStart(2, '0')}</span>
          </div>
        </button>
      )}
      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFileChange}
        className="hidden"
      />
      {/* Date + painting — balanced split on phone (image leads, date breathes). */}
      <div className="overflow-hidden px-3 pb-1.5 pt-2 sm:px-6">
        <div className="flex items-stretch gap-3 sm:gap-5">
          {/* Left: homepage image */}
          <div
            className="relative w-[64%] flex-shrink-0 overflow-hidden rounded-2xl select-none md:w-[50%] lg:w-[62%]"
            style={{ minHeight: 88, height: 'clamp(88px, 24vw, 112px)' }}
            onDragStart={(e) => e.preventDefault()}
            onMouseDown={(e) => e.preventDefault()}
          >
            <StorageImage
              src={headerImageSrc}
              alt={homepageImageUrl ? 'Home image' : `${dailyArtwork.title} by ${dailyArtwork.artist}`}
              draggable={false}
              referrerPolicy="no-referrer"
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                display: 'block',
                WebkitUserDrag: 'none',
                userSelect: 'none',
                pointerEvents: 'none',
              } as React.CSSProperties}
              onError={() => {
                setHeaderImageSrc((current) => {
                  if (!current || current === dailyPainting) return '';
                  if (current === monetPainting) return dailyPainting;
                  return monetPainting;
                });
              }}
            />
            {!homepageImageUrl && headerImageSrc === dailyArtwork.imageUrl && (
              <a
                href={dailyArtwork.artworkUrl}
                target="_blank"
                rel="noreferrer"
                className="absolute bottom-1.5 left-1.5 max-w-[calc(100%-12px)] truncate rounded-full bg-background/78 px-2 py-1 text-caption2 font-medium text-foreground/75 backdrop-blur-md transition-colors hover:text-foreground sm:bottom-2 sm:left-2 sm:text-caption2"
                title={`${dailyArtwork.title} — ${dailyArtwork.artist}, ${dailyArtwork.year}`}
              >
                {dailyArtwork.title} · {dailyArtwork.artist}
              </a>
            )}
          </div>

          {/* Right: date on top, Plan/Recap switch below. On phone the date
              sits low and to the right instead of matching the image height. */}
          <div className="flex min-w-0 flex-1 flex-col gap-2 md:items-start md:justify-center">
            <div className="flex min-h-full min-w-0 max-w-full flex-1 flex-col justify-between sm:flex-none sm:flex-row sm:items-center sm:gap-3">
              <span className="self-start text-display font-bold leading-none tabular-nums sm:self-auto sm:leading-[inherit]">
                {format(today, 'd')}
              </span>
              <div className="min-w-0 max-w-full self-end text-right sm:self-auto sm:border-l sm:border-border/55 sm:pl-3 sm:text-left">
                <span className="block truncate text-title2 font-normal italic text-primary">
                  {formatDate(today, 'MMMM')}
                </span>
                <div className="mt-0.5 flex min-w-0 items-center justify-end gap-1.5 text-subhead text-muted-foreground/80 sm:justify-start">
                  <span className="min-w-0 truncate sm:hidden">{formatDate(today, 'EEE')}</span>
                  <span className="hidden min-w-0 truncate sm:inline">{formatDate(today, 'EEEE')}</span>
                  <span className="text-muted-foreground/55">·</span>
                  <span className="shrink-0 tabular-nums">{formatDate(today, 'yyyy')}</span>
                </div>
              </div>
            </div>
            {onTodayModeChange && (
              <TodayModeToggle
                mode={todayMode === 'plan' ? 'plan' : 'recap'}
                onChange={onTodayModeChange}
                className="hidden shrink-0 md:inline-flex"
              />
            )}
          </div>
        </div>
      </div>

      <WeekDateBar
        selectedDate={today}
        todayDate={isDemo ? DEMO_TODAY : undefined}
        onDateSelect={onSelectedDateChange}
        recordedDates={recordedDates}
        onTaskMove={async (taskId: string, newDate: string) => {
          const todo = allTodos?.find(t => t.id === taskId);
          if (!todo) {
            await onUpdateTodo?.(taskId, { date: newDate });
            return;
          }

          await onUpdateTodo?.(taskId, {
            date: newDate,
            plan_started_at: moveIsoToDateKeepingLocalTime(todo.plan_started_at, newDate),
            plan_ended_at: moveIsoToDateKeepingLocalTime(todo.plan_ended_at, newDate),
            timer_started_at: moveIsoToDateKeepingLocalTime(todo.timer_started_at, newDate),
            timer_ended_at: moveIsoToDateKeepingLocalTime(todo.timer_ended_at, newDate),
          });
        }}
      />

      {/* Only show recap content when in recap mode */}
      {(!todayMode || todayMode === 'recap') && (
      <>

      {/* Floating bottom input bar */}
      {/* Hidden while a moment is being edited so it never covers the card's Save. */}
      {!voiceSheetOpen && recapInputDock && !editingMoment && inlineInsertTime === null && <div
        className="today-dock-shift fixed z-20 pointer-events-none"
        style={{
          left: recapInputDock.left,
          width: recapInputDock.width,
          bottom: 'calc(max(0.75rem, env(safe-area-inset-bottom)) + var(--today-switcher-h, 0px))',
        }}
      >
        <div className="pointer-events-auto">
        <Composer
          fade
          value={text}
          onChange={setText}
          onSubmit={() => { void handleSend(); }}
          canSubmit={canSend && !isSubmitting}
          loading={isSubmitting}
          onPaste={handlePaste}
          placeholder={t('today.placeholder')}
          textareaRef={textareaRef}
          sendLabel={lang === 'zh' ? '发送' : 'Send'}
          dictation
          dictationLang={lang === 'zh' ? 'zh-CN' : 'en-US'}
          onSortDictation={onOpenVoiceSheet}
          attachments={(selectedTags.length > 0 || autoDetectedTags.length > 0 || selectedPhotos.length > 0 || selectedLinks.length > 0 || isResolvingLink || selectedLocation) ? (
            <div className="space-y-2 [&>*]:!px-0 [&>*]:!pt-0">
        {(selectedTags.length > 0 || autoDetectedTags.length > 0) && (
          <div className="flex gap-1.5  overflow-x-auto">
            {[...new Set([...autoDetectedTags, ...selectedTags])].map(tag => (
              <span key={tag} className="px-2 py-0.5 rounded-full text-xs font-medium bg-primary/15 text-primary flex items-center gap-1 whitespace-nowrap flex-shrink-0">
                {tag}
                <button onClick={() => setSelectedTags(prev => prev.filter(t => t !== tag))} className="hover:text-destructive"><X size={10} /></button>
              </span>
            ))}
          </div>
        )}
          {/* Photo previews */}
          {selectedPhotos.length > 0 && (
            <SortablePhotoStrip
              photos={selectedPhotos}
              onReorder={setSelectedPhotos}
              onRemove={removePhoto}
              className="px-2.5 pt-2.5"
            />
          )}

          {(selectedLinks.length > 0 || isResolvingLink) && (
            <div className="space-y-2 px-2.5 pt-2.5">
              {selectedLinks.map((link, index) => (
                <LinkPreviewCard
                  key={`${link.url}-${index}`}
                  preview={link}
                  compact
                  onRemove={() => setSelectedLinks(prev => prev.filter((_, i) => i !== index))}
                />
              ))}
              {isResolvingLink && (
                <div className="flex items-center gap-2 rounded-[16px] bg-[hsl(var(--surface-soft))] px-3 py-2 text-footnote text-muted-foreground">
                  <Loader2 size={13} className="animate-spin" />
                  <span>Loading link preview…</span>
                </div>
              )}
            </div>
          )}

          {/* Selected location badge */}
          {selectedLocation && (
            <div className="flex flex-wrap gap-2 px-3 pt-2">
              <div className="flex items-center gap-1 rounded-full bg-[hsl(var(--surface-inset))] pl-2.5 pr-1 text-footnote animate-fade-in">
                <button
                  type="button"
                  onClick={() => setLocationOpen(true)}
                  className="flex min-w-0 items-center gap-1.5 py-1"
                  title={lang === 'zh' ? '换个地点' : 'Change place'}
                >
                  <MapPin size={12} className="flex-shrink-0 text-primary/80" />
                  <span className="max-w-[60vw] truncate sm:max-w-[220px]">{selectedLocation.name}</span>
                  {locationAutoFilled && (
                    <span className="flex-shrink-0 text-caption text-muted-foreground">{lang === 'zh' ? '· 当前位置' : '· here'}</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => { autoLocDismissedRef.current = true; setLocationAutoFilled(false); setSelectedLocation(null); }}
                  className="flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
                  aria-label={lang === 'zh' ? '去掉地点' : 'Remove place'}
                >
                  <X size={12} />
                </button>
              </div>
            </div>
          )}

            </div>
          ) : undefined}
          onSendLongPress={() => setRecapMenuOpen(true)}
          leading={
            <InputPlusMenu
              open={recapMenuOpen}
              onOpenChange={setRecapMenuOpen}
              emojis={emojis}
              selectedEmoji={selectedEmoji}
              onEmojiChange={setSelectedEmoji}
              selectedLocation={selectedLocation}
              onLocationChange={(loc) => { setSelectedLocation(loc); setLocationAutoFilled(false); }}
              availableTags={quickTags}
              selectedTags={selectedTags}
              onTagsChange={setSelectedTags}
              autoDetectedTags={autoDetectedTags}
              onPhotoClick={handlePhotoClick}
              photoCount={selectedPhotos.length}
              onAddLink={addLinkPreview}
              linkCount={selectedLinks.length}
              reminderConfig={reminderConfig}
              onReminderChange={setReminderConfig}
              showReminder={true}
              showTime={false}
            />
          }
          trailing={
            <>
              {!isMobile && (
                <ComposerIconButton
                  onClick={() => { if (canSend && !isSubmitting) void handleSendAndStartTimer(); }}
                  ariaLabel={lang === 'zh' ? '添加并开始计时' : 'Add & start timer'}
                >
                  <Timer size={16} />
                </ComposerIconButton>
              )}
            </>
          }
        />
        {/* The place chip opens this; on desktop the + menu has the same picker. */}
        {locationOpen && (
          <LocationPopover
            presentation="sheet"
            onSelect={(loc) => { setSelectedLocation(loc); setLocationAutoFilled(false); setLocationOpen(false); }}
            onClose={() => setLocationOpen(false)}
          />
        )}
        </div>
      </div>}

      {/* Moments list */}
      {/* Unified iOS-style timeline: merge completed todos + moments */}
      <div ref={recapContentRef} data-today-pane className="mt-1 min-w-0 w-full flex-1 overflow-x-hidden overflow-y-auto px-2 pb-40 sm:px-5 lg:px-6">
        <div className="min-w-0 w-full lg:grid lg:grid-cols-[minmax(260px,3fr)_minmax(0,7fr)] lg:gap-6 lg:items-start">
          {!isMobile && (
            <div className="mb-5 lg:mb-0 flex flex-col gap-3">
              <LifeReplay items={timelineItems} lang={lang} dateKey={format(selectedDate, 'yyyy-MM-dd')} />
              <DayRouteCard moments={todayMoments} allMoments={historyMoments} dayKey={format(selectedDate, 'yyyy-MM-dd')} />
              <OnThisDayCard
                moments={historyMoments ?? []}
                selectedDate={selectedDate}
                onRevisit={(dateStr) => onSelectedDateChange(new Date(`${dateStr}T00:00:00`))}
              />
              <MemoryHorizonsCard moments={historyMoments ?? []} selectedDate={selectedDate} />
            </div>
          )}
          <div className="min-w-0 w-full max-w-full" ref={recapRightColRef}>

        {/* Unified timeline */}
        {(() => {
          // Build Life Rhythm segments
          type RhythmSegment = { tag: string; color: string; icon: string; durationMin: number; startMin: number; endMin: number };
          const rhythmSegments: RhythmSegment[] = [];
          const distributionItems: DistributionItem[] = [];
          
          for (const item of timelineItems) {
            if (item.isPlanOutline) continue; // Skip plan outlines from rhythm
            const title = item.type === 'todo' ? item.data.title : item.type === 'imported' ? item.data.title : (parseSubtitleDetail(item.data.text).subtitle || '');
            const tags = item.type === 'todo' ? item.data.tags : item.type === 'imported' ? undefined : item.data.tags;
            const tag = tags?.[0]?.toLowerCase() || autoClassifyTag(title) || 'life';
            const workTypeFallback = item.type === 'todo'
              ? WORK_TYPE_META[getWorkType({ entity: 'todo', id: item.data.id, title, tags })]?.color
              : item.type === 'moment'
                ? WORK_TYPE_META[getWorkType({ entity: 'moment', id: item.data.id, text: title, tags })]?.color
                : undefined;
            const fallback = workTypeFallback || (item.type === 'todo' ? 'hsl(var(--primary))' : item.type === 'imported' ? 'hsl(var(--accent))' : '#D5AE4C');
            const color = getActivityAccentColor({ title, tags, isDarkMode }) || fallback;
            const icon = getActivityTagIcon(title, tags) || '🍔';
            const startMin = item.time.getHours() * 60 + item.time.getMinutes();
            const endMin = item.endTime
              ? item.endTime.getHours() * 60 + item.endTime.getMinutes()
              : startMin + 5;
            const durationMin = Math.max(endMin - startMin, 5);
            // Real elapsed minutes (not clock-face difference) so items crossing midnight keep their length.
            const elapsedEnd = item.endTime ? startMin + (item.endTime.getTime() - item.time.getTime()) / 60000 : startMin + 5;
            distributionItems.push({ startMin, endMin: elapsedEnd, tag, color });

            // Merge with previous if same tag
            const prev = rhythmSegments[rhythmSegments.length - 1];
            if (prev && prev.tag === tag) {
              prev.durationMin += durationMin;
              prev.endMin = Math.max(prev.endMin, endMin);
            } else {
              rhythmSegments.push({ tag, color, icon, durationMin, startMin, endMin });
            }
          }

          const totalRhythmMin = rhythmSegments.reduce((s, r) => s + r.durationMin, 0);

          if (timelineItems.length === 0) {
            return (
              <div className="flex min-h-[42vh] flex-col items-center justify-center gap-3">
                <div data-testid="recap-empty-card" className="w-full max-w-md rounded-3xl border border-border bg-[hsl(var(--surface-soft))] px-8 py-10 text-center shadow-[0_8px_24px_hsl(var(--foreground)/0.04)]">
                  <p className="text-[17px] font-normal text-[hsl(var(--text-soft))]">
                    <span className="relative inline-block pb-1">
                      {lang === 'zh' ? '今天的回看' : 'Recap my day'}
                      <DoodleUnderline className="doodle-underline-once" />
                    </span>
                  </p>
                  <p className="mt-3 text-footnote leading-6 text-muted-foreground/70">
                    {isSelectedToday && hasYesterdayMoments
                      ? buildYesterdayNudge(lang)
                      : lang === 'zh' ? '还没有记录。在下方添加一条 moment。' : 'Nothing logged yet. Add a moment below.'}
                  </p>
                </div>
                {/* Outside the card, pointing down at the composer; a gentle looping nudge (off for reduced motion). */}
                <DoodleArrow className="doodle-nudge mt-10 h-9 w-8" />
              </div>
            );
          }

              // Calculate evidence summary stats
              const totalActiveMin = (() => {
                const spans: { start: number; end: number }[] = [];
                for (const item of timelineItems) {
                  if (item.isPlanOutline) continue;
                  if (!item.endTime) continue;
                  const start = item.time.getTime();
                  const end = item.endTime.getTime();
                  if (end > start) spans.push({ start, end });
                }
                return Math.round(mergedWallClockFocusMinutes(spans));
              })();
              const activeHours = Math.floor(totalActiveMin / 60);
              const activeMins = totalActiveMin % 60;
              const categoryCount = new Set(rhythmSegments.map(s => s.tag)).size;

              // ─── Build Today Landscape data: hourly density buckets ───
              const LANDSCAPE_START = WAKE_HOUR;
              const LANDSCAPE_END = BEDTIME_HOUR + (BEDTIME_MINUTE > 0 ? 1 : 0);
              const landscapeBuckets: { hour: number; density: number; color: string; tag: string; events: number; activeMin: number }[] = [];
              
              for (let h = LANDSCAPE_START; h < LANDSCAPE_END; h++) {
                const bucketStart = h * 60;
                const bucketEnd = (h + 1) * 60;
                let activeMin = 0;
                let events = 0;
                const tagMinutes = new Map<string, { min: number; color: string }>();
                
                for (const item of timelineItems) {
                  if (item.isPlanOutline) continue;
                  const itemStartMin = item.time.getHours() * 60 + item.time.getMinutes();
                  const itemEndMin = item.endTime 
                    ? item.endTime.getHours() * 60 + item.endTime.getMinutes()
                    : itemStartMin + 5;
                  
                  const overlapStart = Math.max(itemStartMin, bucketStart);
                  const overlapEnd = Math.min(itemEndMin, bucketEnd);
                  if (overlapStart < overlapEnd) {
                    const overlapMin = overlapEnd - overlapStart;
                    activeMin += overlapMin;
                    events++;
                    const title = item.type === 'todo' ? item.data.title : item.type === 'imported' ? item.data.title : (parseSubtitleDetail(item.data.text).subtitle || '');
                    const tags = item.type === 'todo' ? item.data.tags : item.type === 'imported' ? undefined : item.data.tags;
                    const tag = tags?.[0]?.toLowerCase() || autoClassifyTag(title) || 'life';
                    const workTypeFallback = item.type === 'todo'
                      ? WORK_TYPE_META[getWorkType({ entity: 'todo', id: item.data.id, title, tags })]?.color
                      : item.type === 'moment'
                        ? WORK_TYPE_META[getWorkType({ entity: 'moment', id: item.data.id, text: title, tags })]?.color
                        : undefined;
                    const fallback = workTypeFallback || (item.type === 'todo' ? 'hsl(var(--primary))' : item.type === 'imported' ? 'hsl(var(--accent))' : '#D5AE4C');
                    const color = getActivityAccentColor({ title, tags, isDarkMode }) || fallback;
                    const existing = tagMinutes.get(tag);
                    if (existing) existing.min += overlapMin;
                    else tagMinutes.set(tag, { min: overlapMin, color });
                  }
                }
                
                let dominantTag = 'life';
                let dominantColor = 'hsl(var(--muted))';
                let maxTagMin = 0;
                for (const [tag, info] of tagMinutes) {
                  if (info.min > maxTagMin) { maxTagMin = info.min; dominantTag = tag; dominantColor = info.color; }
                }
                
                const density = Math.min(activeMin / 60, 1);
                landscapeBuckets.push({ hour: h, density, color: dominantColor, tag: dominantTag, events, activeMin: Math.min(activeMin, 60) });
              }

              const maxDensity = Math.max(...landscapeBuckets.map(b => b.density), 0.1);
              const realItemCount = timelineItems.filter(i => !i.isPlanOutline).length;

              return (
            <>
               {/* ─── Today Summary (compact) ─── */}
               <div className="mb-2 pb-2 border-b border-border/30">
                 {(() => {
                   const summary = buildRecapSummary({
                     moments: timelineItems.flatMap(i => (i.type === 'moment' && !i.isPlanOutline ? [i.data] : [])),
                     todos: timelineItems.flatMap(i => (i.type === 'todo' && !i.isPlanOutline ? [i.data] : [])),
                     lang,
                   });
                   return summary ? (
                     <p data-testid="recap-summary-line" title={summary} className="mb-1 min-w-0 max-w-full truncate whitespace-nowrap text-subhead text-muted-foreground">{summary}</p>
                   ) : null;
                 })()}
                 {(() => {
                   const tagTotals = new Map<string, { min: number; color: string }>();
                   for (const seg of rhythmSegments) {
                     const existing = tagTotals.get(seg.tag);
                     if (existing) existing.min += seg.durationMin;
                     else tagTotals.set(seg.tag, { min: seg.durationMin, color: seg.color });
                   }
                   const sorted = [...tagTotals.entries()].sort((a, b) => b[1].min - a[1].min);
                   const fmtMin = (min: number) => `${Math.floor(min / 60) > 0 ? `${Math.floor(min / 60)}h` : ''}${min % 60 > 0 ? `${min % 60}m` : min >= 60 ? '' : '0m'}`;
                   const chip = ([tag, info]: [string, { min: number; color: string }]) => (
                     <span key={tag} className="inline-flex min-w-0 items-center gap-1 whitespace-nowrap">
                       <span className="h-[5px] w-[5px] flex-shrink-0 rounded-full" style={{ backgroundColor: info.color }} />
                       <span className="truncate text-muted-foreground/70">{tag}</span>
                       <span className="flex-shrink-0 tabular-nums text-caption text-muted-foreground/60">{fmtMin(info.min)}</span>
                     </span>
                   );
                   const rest = sorted.slice(1);
                   return (
                     <>
                       {/* One compact line: count, active time, the biggest category; the rest is behind a tap. */}
                       <div data-testid="recap-stats-line" className="flex min-w-0 max-w-full flex-nowrap items-center gap-x-1.5 overflow-hidden text-footnote leading-5">
                         <span className="flex-shrink-0 font-semibold text-foreground">{realItemCount}</span>
                         <span className="flex-shrink-0 text-muted-foreground/65">{realItemCount === 1 ? t('recap.moment') : t('recap.moments')}</span>
                         {totalActiveMin > 0 && (
                           <>
                             <span className="flex-shrink-0 text-muted-foreground/30">·</span>
                             <span className="flex-shrink-0 font-semibold text-foreground">{fmtMin(totalActiveMin)}</span>
                             <span className="flex-shrink-0 text-muted-foreground/65">{t('recap.active')}</span>
                           </>
                         )}
                         {sorted[0] && (
                           <>
                             <span className="flex-shrink-0 text-muted-foreground/30">·</span>
                             {chip(sorted[0])}
                           </>
                         )}
                         {rest.length > 0 && (
                           <button
                             type="button"
                             data-testid="recap-stats-more"
                             aria-expanded={statsOpen}
                             onClick={() => setStatsOpen(o => !o)}
                             className="ml-auto flex-shrink-0 rounded-full px-1.5 text-caption text-muted-foreground/70 transition-colors hover:text-foreground"
                           >
                             {statsOpen ? (lang === 'zh' ? '收起' : 'Less') : `+${rest.length}`}
                           </button>
                         )}
                       </div>
                       {statsOpen && rest.length > 0 && (
                         <div data-testid="recap-stats-rest" className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-footnote leading-5">
                           {rest.map(chip)}
                         </div>
                       )}
                     </>
                   );
                 })()}
               </div>
              {!isMobile && shouldShowTimeBreakdownCard && (
                 <div className="mt-4 px-1">
                   <div className="flex items-center justify-between gap-2">
                     <p className="text-subhead font-semibold text-foreground">
                       {lang === 'zh' ? '时间分布' : 'Time breakdown'}
                     </p>
                     <div className="inline-flex rounded-lg bg-secondary/60 p-0.5">
                       {([
                         { key: 'today', zh: '今日', en: 'Today' },
                         { key: 'week', zh: '本周', en: 'Week' },
                         { key: 'month', zh: '本月', en: 'Month' },
                       ] as const).map((range) => {
                         const active = timeBreakdownRange === range.key;
                         return (
                           <button
                             key={range.key}
                             type="button"
                             onClick={() => setTimeBreakdownRange(range.key)}
                             className={cn(
                               'rounded-md px-2.5 py-0.5 text-footnote font-medium transition-colors',
                               active
                                 ? 'bg-background text-foreground shadow-sm'
                                 : 'text-muted-foreground hover:text-foreground/90',
                             )}
                           >
                             {lang === 'zh' ? range.zh : range.en}
                           </button>
                         );
                       })}
                     </div>
                   </div>
                   {activeTimeBreakdown.length > 0 ? (
                     <>
                       <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-muted/40">
                         {activeTimeBreakdown.map((item) => (
                           <div
                             key={item.type}
                             style={{ width: `${item.pct}%`, backgroundColor: WORK_TYPE_META[item.type].color }}
                             title={`${WORK_TYPE_META[item.type].label} · ${item.pct}%`}
                           />
                         ))}
                       </div>
                       <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                         {activeTimeBreakdown.map((item) => {
                           const hour = Math.floor(item.min / 60);
                           const minute = item.min % 60;
                           const durationLabel = hour > 0
                             ? `${hour}h${minute > 0 ? ` ${minute}m` : ''}`
                             : `${minute}m`;
                           return (
                             <span key={item.type} className="inline-flex items-center gap-1.5 text-footnote text-muted-foreground">
                               <span className="h-2 w-2 rounded-full" style={{ backgroundColor: WORK_TYPE_META[item.type].color }} />
                               <span className="text-foreground">{WORK_TYPE_META[item.type].label}</span>
                               <span className="tabular-nums">{item.pct}% · {durationLabel}</span>
                             </span>
                           );
                         })}
                       </div>
                     </>
                   ) : (
                     <p className="mt-2 text-footnote text-muted-foreground">
                       {lang === 'zh'
                         ? '这个时间范围内还没有可聚合的计时记录。'
                         : 'No aggregate-able timed records in this range yet.'}
                     </p>
                   )}
                 </div>
               )}
               {!isMobile && (
                 <PlanDrift
                   allTodos={allTodos}
                   completedTodos={completedTodos}
                   allMoments={todayMoments}
                   todayDateStr={selectedDateStr}
                   defaultCollapsed
                 />
               )}
               {!isMobile && priorityAlignment && (
                 <div className="mt-3 px-1">
                   <p className="text-subhead font-semibold text-foreground">{lang === 'zh' ? '优先级' : 'Priorities'}</p>
                   <p className="mt-1 text-subhead leading-snug text-foreground/90">
                         {lang === 'zh'
                           ? priorityAlignment.tone === 'aligned'
                             ? `列表前 ${priorityAlignment.topCount} 件事吃下了 ${priorityAlignment.sharePct}% 的任务计时，今天的执行基本跟着优先级走。`
                             : priorityAlignment.tone === 'mixed'
                               ? `列表前 ${priorityAlignment.topCount} 件事拿到 ${priorityAlignment.sharePct}% 的任务计时，优先级有跟上，但还不算稳。`
                               : `今天更多任务计时流向了列表后面的事，前排优先事项还没有真正占住时间。`
                           : priorityAlignment.tone === 'aligned'
                             ? `Your first ${priorityAlignment.topCount} tasks captured ${priorityAlignment.sharePct}% of tracked task time today.`
                             : priorityAlignment.tone === 'mixed'
                               ? `Your first ${priorityAlignment.topCount} tasks still got ${priorityAlignment.sharePct}% of tracked task time, but the day spread wider than planned.`
                               : `More tracked task time drifted to lower-ranked work than to the top of today's list.`}
                   </p>
                   <p className="mt-0.5 text-footnote leading-snug text-muted-foreground">
                         {lang === 'zh'
                           ? priorityAlignment.firstUntouchedTitle
                             ? `前排还落着 ${priorityAlignment.firstUntouchedTitle}；如果它明天仍最重要，尽量更早开做。`
                             : priorityAlignment.strongestLowerPriorityTitle
                               ? `${priorityAlignment.strongestLowerPriorityTitle} 分走了 ${priorityAlignment.strongestLowerPriorityMin}m，但前排任务至少都已经启动。`
                               : `前排任务里已经有 ${priorityAlignment.completedTopCount}/${priorityAlignment.topCount} 件完成。`
                           : priorityAlignment.firstUntouchedTitle
                             ? `${priorityAlignment.firstUntouchedTitle} is still sitting near the top; if it stays important tomorrow, start it earlier.`
                             : priorityAlignment.strongestLowerPriorityTitle
                               ? `${priorityAlignment.strongestLowerPriorityTitle} still pulled ${priorityAlignment.strongestLowerPriorityMin}m, but the top of the list was at least started.`
                               : `${priorityAlignment.completedTopCount}/${priorityAlignment.topCount} of today's top tasks were completed.`}
                   </p>
                 </div>
               )}

            {/* Life Stream: flowing vertical line with dots, threads, phase labels */}
            {(() => {
              type TaggedItem = typeof timelineItems[0] & { tag: string; dotColor: string; tagIcon?: string; title: string };
              const tagged: TaggedItem[] = timelineItems.map(item => {
                const title = item.type === 'todo' ? item.data.title : item.type === 'imported' ? item.data.title : (parseSubtitleDetail(item.data.text).subtitle || '');
                const tags = item.type === 'todo' ? item.data.tags : item.type === 'imported' ? undefined : item.data.tags;
                const tag = tags?.[0]?.toLowerCase() || autoClassifyTag(title) || '';
                const workTypeFallback = item.type === 'todo'
                  ? WORK_TYPE_META[getWorkType({ entity: 'todo', id: item.data.id, title, tags })]?.color
                  : item.type === 'moment'
                    ? WORK_TYPE_META[getWorkType({ entity: 'moment', id: item.data.id, text: title, tags })]?.color
                    : undefined;
                const fallback = workTypeFallback || (item.type === 'todo' ? 'hsl(var(--primary))' : item.type === 'imported' ? 'hsl(var(--accent))' : '#D5AE4C');
                const dotColor = getActivityAccentColor({ title, tags, isDarkMode }) || fallback;
                const tagIcon = getActivityTagIcon(title, tags);
                return { ...item, tag, dotColor, tagIcon, title };
              });

              // Extract keywords from title
              const getKeywords = (title: string): Set<string> => {
                const words = title.toLowerCase().replace(/[^\w\u4e00-\u9fff]/g, ' ').split(/\s+/).filter(w => w.length >= 2);
                return new Set(words);
              };

              const hasKeywordOverlap = (a: string, b: string): boolean => {
                const kwA = getKeywords(a);
                const kwB = getKeywords(b);
                for (const w of kwA) {
                  if (kwB.has(w)) return true;
                  for (const w2 of kwB) {
                    if (w.includes(w2) || w2.includes(w)) return true;
                  }
                }
                return false;
              };

              const THREAD_MAX_GAP_MS = 4 * 60 * 60 * 1000;
              const CLUSTER_GAP_MS = 60 * 60 * 1000;
              type Thread = { tag: string; color: string; icon?: string; items: TaggedItem[]; startTime: Date; endTime: Date; threadName?: string };
              const threads: Thread[] = [];

              for (const item of tagged) {
                const itemEnd = item.endTime || new Date(item.time.getTime() + 5 * 60000);
                const prev = threads[threads.length - 1];
                if (prev && item.tag && prev.tag === item.tag) {
                  const gap = item.time.getTime() - prev.endTime.getTime();
                  const kwMatch = prev.items.some(pi => hasKeywordOverlap(pi.title, item.title));
                  if ((kwMatch && gap < THREAD_MAX_GAP_MS) || gap < CLUSTER_GAP_MS) {
                    prev.items.push(item);
                    prev.endTime = itemEnd > prev.endTime ? itemEnd : prev.endTime;
                    continue;
                  }
                }
                threads.push({ tag: item.tag, color: item.dotColor, icon: item.tagIcon, items: [item], startTime: item.time, endTime: itemEnd });
              }

              // Generate thread names
              for (const thread of threads) {
                if (thread.items.length < 2) continue;
                const wordCount = new Map<string, number>();
                thread.items.forEach(item => {
                  getKeywords(item.title).forEach(w => {
                    wordCount.set(w, (wordCount.get(w) || 0) + 1);
                  });
                });
                let bestWord = '';
                let bestCount = 1;
                for (const [word, count] of wordCount) {
                  if (count > bestCount) { bestWord = word; bestCount = count; }
                }
                if (bestWord && bestCount >= 2) {
                  thread.threadName = bestWord.charAt(0).toUpperCase() + bestWord.slice(1);
                }
              }

              // Determine activity phases based on time
              const getPhaseLabel = (hour: number): string => {
                if (hour < 12) return t('recap.morning');
                if (hour < 14) return lang === 'zh' ? '午间' : 'Midday';
                if (hour < 17) return t('recap.afternoon');
                if (hour < 20) return t('recap.evening');
                return t('recap.night');
              };
              let lastPhase = '';

              return (
                <div data-testid="recap-stream" className="relative min-w-0 w-full max-w-full overflow-hidden px-0 sm:px-2">
                  {/* Hand-drawn wavy spine; the entry nodes sit on it. Keyed by date so it redraws on a day change. */}
                  <DoodleWavyLine
                    key={selectedDateStr}
                    waves={Math.max(3, threads.reduce((n, th) => n + th.items.length, 0))}
                    variant={selectedDate.getDate()}
                    className="bottom-1 left-[40px] top-8 sm:left-[calc(0.5rem+3.5rem+0.625rem)]"
                  />
                  {threads.map((thread, gi) => {
                    const isThread = thread.tag && thread.items.length > 1;
                    const firstHour = thread.startTime.getHours();
                    const phase = getPhaseLabel(firstHour);
                    const showPhase = phase !== lastPhase;
                    if (showPhase) lastPhase = phase;

                    const clusterDurMin = Math.round((thread.endTime.getTime() - thread.startTime.getTime()) / 60000);
                    const durLabel = clusterDurMin >= 60
                      ? `${Math.floor(clusterDurMin / 60)}h${clusterDurMin % 60 > 0 ? ` ${clusterDurMin % 60}m` : ''}`
                      : `${clusterDurMin}m`;

                    const prevThread = gi > 0 ? threads[gi - 1] : null;
                    const gapMinutes = prevThread ? Math.round((thread.startTime.getTime() - prevThread.endTime.getTime()) / 60000) : 0;
                    const midpointTime = prevThread && gapMinutes > 10
                      ? new Date(prevThread.endTime.getTime() + (thread.startTime.getTime() - prevThread.endTime.getTime()) / 2)
                      : null;
                    const midpointStr = midpointTime ? format(midpointTime, 'HH:mm') : null;
                    const gapH = Math.floor(gapMinutes / 60);
                    const gapM = gapMinutes % 60;
                    const gapLabel = gapMinutes >= 60
                      ? `${gapH}h${gapM > 0 ? ` ${gapM}m` : ''}`
                      : `${gapMinutes}m`;

                    return (
                      <div key={gi}>
                        {/* ── Inline insert between threads ── */}
                        {midpointStr && gapMinutes > 10 && (
                          inlineInsertTime === midpointStr ? (
                            <div ref={inlineInsertBoxRef} data-testid="inline-insert" className="flex items-stretch gap-0">
                              <div className={cn(STREAM_TIME_RAIL, STREAM_TIME_RAIL_PAD)}>
                              <span className="tabular-nums text-footnote text-primary/60 sm:text-footnote">{midpointStr}</span>
                              </div>
                              <div className="z-10 flex w-[12px] flex-shrink-0 flex-col items-center sm:w-5">
                                <div className="w-[9px] h-[9px] rounded-full bg-primary/60 mt-[6px] z-10 ring-2 ring-background" />
                              </div>
                              <div className="flex-1 pl-2 pr-1 py-2">
                                <input ref={inlineInsertFileRef} type="file" accept="image/*" multiple data-testid="inline-insert-file" onChange={handleInlineInsertFileChange} className="hidden" />
                                <Composer
                                value={inlineInsertText}
                                onChange={setInlineInsertText}
                                onSubmit={() => handleInlineInsert(midpointStr)}
                                canSubmit={!!inlineInsertText.trim() || inlineInsertPhotos.length > 0}
                                loading={inlineInsertSubmitting}
                                autoFocus
                                onPaste={handleInlineInsertPaste}
                                placeholder={t('capture.placeholderThen')}
                                sendLabel={lang === 'zh' ? '记录' : 'Log'}
                                maxRows={{ phone: 6, desktop: 8 }}
                                onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); closeInlineInsert(); } }}
                                attachments={inlineInsertPhotos.length > 0 ? (
                                  <SortablePhotoStrip
                                    photos={inlineInsertPhotos}
                                    onReorder={setInlineInsertPhotos}
                                    onRemove={(index) => setInlineInsertPhotos(prev => prev.filter((_, i) => i !== index))}
                                    className="px-2.5 pt-2.5"
                                  />
                                ) : undefined}
                                trailing={
                                  <>
                                    <ComposerIconButton
                                      testId="inline-insert-photo"
                                      onClick={() => inlineInsertFileRef.current?.click()}
                                      active={inlineInsertPhotos.length > 0}
                                      ariaLabel={lang === 'zh' ? '添加照片' : 'Add photo'}
                                      className="h-11 w-11"
                                    >
                                      <Camera size={18} />
                                    </ComposerIconButton>
                                    <ComposerIconButton onClick={closeInlineInsert} ariaLabel={lang === 'zh' ? '取消' : 'Cancel'} className="h-11 w-11">
                                      <X size={18} />
                                    </ComposerIconButton>
                                  </>
                                }
                              />
                              </div>
                            </div>
                          ) : (
                            <div className="group/insert flex items-stretch gap-0">
                              <div className={STREAM_TIME_RAIL} />
                              <div className="w-[12px] flex-shrink-0 sm:w-5" />
                              <div className="flex-1 pl-2 pr-1">
                                <button
                                  onClick={() => { setInlineInsertTime(midpointStr); setInlineInsertText(''); setInlineInsertPhotos([]); }}
                                  className="w-full py-1 flex items-center gap-2 opacity-0 group-hover/insert:opacity-100 transition-opacity duration-200"
                                >
                                  <div className="flex-1 h-px bg-primary/15 group-hover/insert:bg-primary/25 transition-colors" />
                                  {/* A gap with nothing logged — an invitation to fill it in, not a
                                      duration that was recorded. Say so, so "1h 13m" isn't read as time spent. */}
                                  <span className="text-caption text-primary/45 group-hover/insert:text-primary/65 whitespace-nowrap transition-colors">
                                    + {lang === 'zh' ? '补记' : 'Fill in'}
                                    {gapMinutes >= 45 && (
                                      <span className="ml-1 text-muted-foreground/45">
                                        {lang === 'zh' ? `· 中间空了 ${gapLabel}` : `· ${gapLabel} unlogged`}
                                      </span>
                                    )}
                                  </span>
                                  <div className="flex-1 h-px bg-primary/15 group-hover/insert:bg-primary/25 transition-colors" />
                                </button>
                              </div>
                            </div>
                          )
                        )}

                        {/* Phase label — TimelineView section header style */}
                        {showPhase && (
                          <div className={cn('relative z-10 flex items-center gap-2 pb-2 pl-[3.125rem] pr-2 sm:pl-[5.375rem] sm:pr-3', gi === 0 ? 'pt-1' : 'pt-4')}>
                            <span aria-hidden="true" className="w-[18px] flex-shrink-0 text-center text-footnote leading-none">
                              <DoodleNode variant={gi} color="hsl(var(--muted-foreground) / 0.5)" className="mx-auto h-[9px] w-[9px]" />
                            </span>
                            <span data-testid="recap-phase" className="text-footnote font-medium text-muted-foreground/60">
                              {phase}
                            </span>
                            <div className="flex-1 h-px bg-border/50" />
                          </div>
                        )}

                        {/* Thread header */}
                        {isThread && (
                          <div className="flex items-stretch gap-0">
                            <div className={cn(STREAM_TIME_RAIL, STREAM_TIME_RAIL_PAD)}>
                              <span className="tabular-nums text-footnote text-muted-foreground sm:text-footnote">
                                {format(thread.startTime, 'HH:mm')}
                              </span>
                            </div>
                            <div className="z-10 flex w-[12px] flex-shrink-0 flex-col items-center sm:w-5">
                              <DoodleNode className="z-10 mt-[5px]" color={thread.color} hollow variant={gi} />
                            </div>
                            <div className="flex-1 py-1.5 pl-1.5 pr-1 sm:pl-2">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-footnote font-medium" style={{ color: thread.color }}>
                                  {thread.icon || ''} {thread.threadName || `${thread.tag} block`}
                                </span>
                                <span className="text-caption font-normal tabular-nums text-muted-foreground/45">
                                  {durLabel}
                                </span>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Items */}
                        {thread.items.map((item, ii) => {
                          const timeStr = format(item.time, 'HH:mm');
                          const isPlanOutline = !!item.isPlanOutline;
                          const isLastItem = gi === threads.length - 1 && ii === thread.items.length - 1;

                          if (item.type === 'todo') {
                            const todo = item.data;
                            const hasTime = todo.timer_started_at && todo.timer_ended_at;
                            const durationMin = todo.timer_seconds ? Math.floor(todo.timer_seconds / 60) : 0;
                            const hasProgress = todo.progress > 0 && todo.progress < 100;
                            const isSavedSession = !todo.is_completed && !isPlanOutline;
                            const todoDurLabel = durationMin >= 60
                              ? `${Math.floor(durationMin / 60)}h${durationMin % 60 > 0 ? ` ${durationMin % 60}m` : ''}`
                              : `${durationMin}m`;
                            return (
                              <StreamNode
                                key={`todo-${todo.id}${isPlanOutline ? '-plan' : ''}`}
                                timeStr={timeStr}
                                color={item.dotColor}
                                isPlanOutline={isPlanOutline}
                                isLast={isLastItem}
                                nodeVariant={gi + ii}
                                nodeIndex={ii}
                              >
                                <div className="group/card relative">
                                  <div className={cn("flex min-w-0 items-start gap-2", isPlanOutline && "opacity-50")}>
                                    {item.tagIcon && <span className="flex-shrink-0 text-subhead leading-[1.4]">{item.tagIcon}</span>}
                                    {editingTodoId === todo.id && !isPlanOutline ? (
                                      <input
                                        autoFocus
                                        value={editingTodoTitle}
                                        onChange={e => setEditingTodoTitle(e.target.value)}
                                        onKeyDown={e => {
                                          if (e.key === 'Enter' && !isImeEnter(e.nativeEvent) && editingTodoTitle.trim()) {
                                            onUpdateTodo?.(todo.id, { title: editingTodoTitle.trim() });
                                            setEditingTodoId(null);
                                          }
                                          if (e.key === 'Escape') setEditingTodoId(null);
                                        }}
                                        onBlur={() => {
                                          if (editingTodoTitle.trim() && editingTodoTitle.trim() !== todo.title) {
                                            onUpdateTodo?.(todo.id, { title: editingTodoTitle.trim() });
                                          }
                                          setEditingTodoId(null);
                                        }}
                                        className="flex-1 min-w-0 bg-transparent font-serif font-medium focus:outline-none border-b border-primary/30"
                                        style={{ fontSize: '16px' }}
                                      />
                                    ) : (
                                      <span
                                        className={cn(
                                          "min-w-0 flex-1 break-words whitespace-normal cursor-pointer font-serif text-subhead font-medium leading-[1.4] tracking-[-0.006em] transition-colors sm:text-body sm:font-semibold",
                                          isPlanOutline ? "text-muted-foreground" : "text-foreground hover:text-primary/80",
                                          !isPlanOutline && todo.is_completed && "text-foreground/80"
                                        )}
                                        onClick={() => { if (!isPlanOutline) { setEditingTodoId(todo.id); setEditingTodoTitle(todo.title); } }}
                                      >{todo.title}</span>
                                    )}
                                    {isPlanOutline && (
                                      <span className="inline-flex items-center text-caption2 font-medium text-muted-foreground/60 bg-foreground/[0.04] px-1.5 py-0.5 rounded-full flex-shrink-0 ml-auto">
                                        {t('recap.missed')}
                                      </span>
                                    )}
                                    {!isPlanOutline && todo.is_completed && (
                                      <span className="inline-flex items-center gap-0.5 text-caption2 font-medium text-primary/70 bg-primary/8 px-1.5 py-0.5 rounded-full flex-shrink-0 ml-auto">
                                        <RecapDoneMark />
                                      </span>
                                    )}
                                    {isSavedSession && (
                                      <span className="inline-flex items-center gap-0.5 text-caption2 font-medium text-primary/70 bg-primary/8 px-1.5 py-0.5 rounded-full flex-shrink-0 ml-auto">
                                        <Timer size={8} strokeWidth={2.2} /> <span className="hidden sm:inline">saved</span>
                                      </span>
                                    )}
                                  </div>
                                  {hasProgress && (
                                    <div className="mt-1.5 flex items-center gap-1.5">
                                      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                                        <div className="h-full rounded-full bg-primary/50" style={{ width: `${todo.progress}%` }} />
                                      </div>
                                      <span className="text-caption text-muted-foreground/60">{todo.progress}%</span>
                                    </div>
                                  )}
                                  {/* Meta row */}
                                  <div className="flex items-center gap-x-3 gap-y-1 mt-1 flex-wrap">
                                    {!isPlanOutline && hasTime && durationMin > 0 && (
                                      <span className="text-footnote font-normal tabular-nums text-muted-foreground/65 sm:text-footnote">
                                        ⏱ {todoDurLabel}
                                      </span>
                                    )}
                                    {editingTodoId === todo.id && hasTime && durationMin > 0 && (
                                      <span className="tabular-nums text-footnote text-muted-foreground/45 sm:text-footnote">
                                        {format(parseISO(todo.timer_started_at!), 'HH:mm')} → {format(parseISO(todo.timer_ended_at!), 'HH:mm')}
                                      </span>
                                    )}
                                    {!isPlanOutline && !todo.note && !expandedStreamIds.has(todo.id) && (
                                      <button
                                        data-testid="recap-notes-toggle"
                                        className={RECAP_ADD_NOTE_CLASS}
                                        onClick={() => toggleStreamExpand(todo.id)}
                                      >
                                        <Plus size={13} />
                                        {t('recap.addNote')}
                                      </button>
                                    )}
                                  </div>
                                  {/* Expanded note panel */}
                                  {(todo.note || expandedStreamIds.has(todo.id)) && !isPlanOutline && (
                                    <NoteCard
                                      content={todo.note}
                                      onSave={(v) => onUpdateTodo?.(todo.id, { note: v || null })}
                                      onCollapse={() => toggleStreamExpand(todo.id)}
                                    />
                                  )}
                                </div>
                              </StreamNode>
                            );
                          }

                          if (item.type === 'imported') {
                            const event = item.data;
                            const timerStart = event.timer_started_at ? parseISO(event.timer_started_at) : null;
                            const timerEnd = event.timer_ended_at ? parseISO(event.timer_ended_at) : null;
                            const hasTimer = !!(timerStart && timerEnd);
                            const durationSec = event.timer_seconds || (hasTimer ? Math.max(0, Math.floor((timerEnd!.getTime() - timerStart!.getTime()) / 1000)) : 0);
                            const durationMin = Math.floor(durationSec / 60);
                            const durationLabel = durationMin >= 60
                              ? `${Math.floor(durationMin / 60)}h${durationMin % 60 > 0 ? ` ${durationMin % 60}m` : ''}`
                              : `${durationMin}m`;

                            return (
                              <StreamNode
                                key={`imported-${event.id}`}
                                timeStr={timeStr}
                                color={item.dotColor}
                                isLast={isLastItem}
                                nodeVariant={gi + ii}
                                nodeIndex={ii}
                              >
                                <div className="group/card relative">
                                  <div className="flex min-w-0 items-start gap-2">
                                    <span className="text-subhead flex-shrink-0">📅</span>
                                    {editingImportedEventId === event.id ? (
                                      <input
                                        autoFocus
                                        value={editingImportedEventTitle}
                                        onChange={e => setEditingImportedEventTitle(e.target.value)}
                                        onKeyDown={e => {
                                          if (e.key === 'Enter' && !isImeEnter(e.nativeEvent) && editingImportedEventTitle.trim()) {
                                            onUpdateImportedEvent?.(event.id, { title: editingImportedEventTitle.trim() });
                                            setEditingImportedEventId(null);
                                          }
                                          if (e.key === 'Escape') setEditingImportedEventId(null);
                                        }}
                                        onBlur={() => {
                                          if (editingImportedEventTitle.trim() && editingImportedEventTitle.trim() !== event.title) {
                                            onUpdateImportedEvent?.(event.id, { title: editingImportedEventTitle.trim() });
                                          }
                                          setEditingImportedEventId(null);
                                        }}
                                        className="flex-1 min-w-0 bg-transparent font-medium focus:outline-none border-b border-primary/30"
                                        style={{ fontSize: '16px' }}
                                      />
                                    ) : (
                                      <span
                                        className="min-w-0 flex-1 break-words whitespace-normal cursor-pointer text-body font-medium leading-[22px] tracking-[-0.006em] text-foreground transition-colors hover:text-primary/80 sm:font-semibold"
                                        onClick={() => {
                                          setEditingImportedEventId(event.id);
                                          setEditingImportedEventTitle(event.title);
                                        }}
                                      >
                                        {event.title}
                                      </span>
                                    )}
                                    {event.source_file === 'manual' && (
                                      <span className="inline-flex items-center gap-0.5 text-caption2 font-medium text-muted-foreground/60 bg-muted/40 px-1.5 py-0.5 rounded-full flex-shrink-0 ml-auto">
                                        calendar
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-x-3 gap-y-1 mt-1 flex-wrap">
                                    {hasTimer && durationMin > 0 && (
                                      <span className="text-footnote font-normal tabular-nums text-muted-foreground/65 sm:text-footnote">
                                        ⏱ {durationLabel}
                                      </span>
                                    )}
                                    <ImportedEventTimeEditor event={event} onUpdate={onUpdateImportedEvent} />
                                    {event.location && (
                                      <span className="flex items-center gap-1 text-muted-foreground/75 truncate" style={{ fontSize: '15px' }} title={event.location}>
                                        <MapPin size={14} className="flex-shrink-0" />
                                        <span className="truncate max-w-[180px]">{event.location}</span>
                                      </span>
                                    )}
                                    <button
                                      className="ml-auto flex items-center gap-1 rounded-full px-2 py-0.5 text-caption2 text-muted-foreground/45 hover:bg-primary/10 hover:text-primary transition-colors"
                                      onClick={() => startImportedEventTimer(event)}
                                    >
                                      <Timer size={10} />
                                      <span>{event.timer_started_at && !event.timer_ended_at ? 'timing' : 'start'}</span>
                                    </button>
                                  </div>
                                </div>
                              </StreamNode>
                            );
                          }

                          // Moment
                          const moment = item.data;
                          const { subtitle, detail } = parseSubtitleDetail(moment.text);
                          const hasTimer = moment.timer_started_at && moment.timer_ended_at;
                          const durationSec = moment.timer_seconds || 0;
                          const durationMin = Math.floor(durationSec / 60);
                          const momentDurLabel = durationMin >= 60
                            ? `${Math.floor(durationMin / 60)}h${durationMin % 60 > 0 ? `${durationMin % 60}m` : ''}`
                            : `${durationMin}m`;

                          return (
                            <StreamNode
                              key={`moment-${moment.id}`}
                              timeStr={timeStr}
                              color={item.dotColor}
                              isLast={isLastItem}
                                nodeVariant={gi + ii}
                                nodeIndex={ii}
                            >
                              {editingMoment === moment.id ? (
                                /* ── Inline edit mode ── */
                                /* ── Edit = the same composer used to write it ── */
                                <div ref={editRef} data-edit-popover="true">
                                  <Composer
                                    value={editBody}
                                    onChange={setEditBodyText}
                                    onSubmit={saveEdit}
                                    canSubmit
                                    sendLabel={lang === 'zh' ? '保存' : 'Save'}
                                    sendIcon={<Check size={18} strokeWidth={2.6} />}
                                    autoFocus
                                    textareaRef={editTextareaRef}
                                    testId="moment-edit-text"
                                    ariaLabel={lang === 'zh' ? '编辑记录' : 'Edit moment'}
                                    placeholder={lang === 'zh' ? '第一行是标题，下面写备注' : 'First line is the title; the rest is the note'}
                                    maxRows={{ phone: 8, desktop: 12 }}
                                    onPaste={(e) => {
                                      const items = e.clipboardData?.items;
                                      if (!items) return;
                                      for (const item of Array.from(items)) {
                                        if (item.type.startsWith('image/')) {
                                          e.preventDefault();
                                          const file = item.getAsFile();
                                          if (!file) continue;
                                          const reader = new FileReader();
                                          reader.onload = (ev) => {
                                            const dataUrl = ev.target?.result as string;
                                            if (dataUrl) setEditPhotos(prev => uniquePhotoList([...prev, dataUrl]));
                                          };
                                          reader.readAsDataURL(file);
                                        }
                                      }
                                    }}
                                    onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); setEditingMoment(null); } }}
                                    below={(editPhotos.length > 0 || editLocation || editTimeStart !== null || editTags.length > 0) ? (
                                      <div className="space-y-2">
                                        {/* Same strip size as the view card's photo row. */}
                                        {editPhotos.length > 0 && (
                                          <SortablePhotoStrip photos={editPhotos} onReorder={setEditPhotos} onRemove={removeEditPhoto} size="lg" />
                                        )}
                                        <div className="flex flex-wrap items-center gap-2">
                                          {editTimeStart !== null && (
                                            // Chips look like the place chip; the native time input sits invisibly on top so iOS still shows its wheel.
                                            <>
                                              <label className="relative inline-flex h-7 items-center gap-1.5 rounded-full bg-[hsl(var(--surface-inset))] px-2.5 text-footnote tabular-nums text-foreground">
                                                <Clock size={12} className="flex-shrink-0 text-muted-foreground" />
                                                <span>{editTimeStart}</span>
                                                <input
                                                  type="time"
                                                  value={editTimeStart}
                                                  onChange={e => e.target.value && setEditTimeStart(e.target.value)}
                                                  aria-label={lang === 'zh' ? '开始时间' : 'Start time'}
                                                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                                                />
                                              </label>
                                              <label className={cn(
                                                'relative inline-flex h-7 items-center rounded-full px-2.5 text-footnote tabular-nums',
                                                editTimeEnd ? 'bg-[hsl(var(--surface-inset))] text-foreground' : 'bg-[hsl(var(--surface-inset))]/60 text-muted-foreground',
                                              )}>
                                                <span>{editTimeEnd || (lang === 'zh' ? '+ 结束' : '+ End')}</span>
                                                <input
                                                  type="time"
                                                  value={editTimeEnd}
                                                  onChange={e => setEditTimeEnd(e.target.value)}
                                                  aria-label={lang === 'zh' ? '结束时间' : 'End time'}
                                                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                                                />
                                              </label>
                                            </>
                                          )}
                                          {editLocation && (
                                            <div className="flex h-7 items-center gap-1 rounded-full bg-primary/10 pl-2.5 pr-1 text-footnote">
                                              <PlaceChipPicker
                                                testId="edit-place-picker"
                                                current={editLocation}
                                                options={placeOptions}
                                                lang={lang}
                                                onSelect={setEditLocation}
                                                onClear={() => setEditLocation(null)}
                                                onSearchNew={() => setEditLocationOpen(true)}
                                                onViewOnMap={onFocusLocationOnMap ? () => onFocusLocationOnMap({ name: editLocation.name, lat: editLocation.lat, lng: editLocation.lng }) : undefined}
                                              >
                                                <button type="button" data-testid="edit-place-chip" className="flex min-w-0 items-center gap-1.5 py-1" title={lang === 'zh' ? '换个地点' : 'Change place'}>
                                                  <MapPin size={12} className="flex-shrink-0 text-primary/80" />
                                                  <span className="max-w-[55vw] truncate sm:max-w-[220px]">{editLocation.name}</span>
                                                </button>
                                              </PlaceChipPicker>
                                              <button type="button" onClick={() => setEditLocation(null)} className="flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground hover:text-foreground" aria-label={lang === 'zh' ? '去掉地点' : 'Remove place'}>
                                                <X size={12} />
                                              </button>
                                            </div>
                                          )}
                                          {editTags.map((tag, ti) => (
                                            <span key={ti} className="flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-footnote text-primary">
                                              {tag}
                                              <button type="button" onClick={() => setEditTags(prev => prev.filter((_, i) => i !== ti))} aria-label={lang === 'zh' ? '去掉标签' : 'Remove tag'}><X size={10} /></button>
                                            </span>
                                          ))}
                                        </div>
                                      </div>
                                    ) : undefined}
                                    leading={
                                      <>
                                        <ComposerIconButton onClick={() => editFileInputRef.current?.click()} ariaLabel={lang === 'zh' ? '添加照片' : 'Add photo'} testId="moment-edit-photo">
                                          <Image size={17} />
                                        </ComposerIconButton>
                                        <ComposerIconButton onClick={() => setEditLocationOpen(true)} active={!!editLocation} ariaLabel={lang === 'zh' ? '地点' : 'Place'}>
                                          <MapPin size={17} />
                                        </ComposerIconButton>
                                      </>
                                    }
                                    trailing={
                                      <>
                                        {onDeleteMoment && (
                                          <ComposerIconButton onClick={() => { onDeleteMoment(moment.id); setEditingMoment(null); }} ariaLabel={lang === 'zh' ? '删除' : 'Delete'} className="hover:!text-destructive">
                                            <Trash2 size={16} />
                                          </ComposerIconButton>
                                        )}
                                        <ComposerIconButton onClick={() => setEditingMoment(null)} ariaLabel={lang === 'zh' ? '取消' : 'Cancel'}>
                                          <X size={18} />
                                        </ComposerIconButton>
                                      </>
                                    }
                                  />
                                  <input ref={editFileInputRef} type="file" accept="image/*" multiple onChange={handleEditFileChange} className="hidden" />
                                  {editLocationOpen && (
                                    <LocationPopover
                                      presentation="sheet"
                                      onSelect={(loc) => { setEditLocation(loc); setEditLocationOpen(false); }}
                                      onClose={() => setEditLocationOpen(false)}
                                    />
                                  )}
                                </div>
                              ) : (
                                <div
                                  className="group/card relative flex cursor-pointer flex-col gap-2.5"
                                  // Tap anywhere on the moment to edit it — the same editor
                                  // whichever part you tapped. Photos, links, place and the
                                  // small action buttons keep their own taps.
                                  onClick={(e) => {
                                    const target = e.target as HTMLElement;
                                    // A photo tap opens the viewer only; it must not open the editor (which focuses a textarea and raises the keyboard).
                                    if (target.closest('button, a, input, textarea, img, [data-testid="photo-thumb"], [role="button"]')) return;
                                    startEdit(moment);
                                  }}
                                >
                                  <div className="min-w-0">
                                    {/* Title — full content width; ~16px is normal mobile “medium-large” */}
                                    <div className="relative flex items-start gap-2 min-w-0 pr-0 sm:pr-16">
                                      {!item.tagIcon && moment.emoji && <span className="flex-shrink-0 text-subhead leading-[1.4]">{moment.emoji}</span>}
                                      {item.tagIcon && <span className="flex-shrink-0 text-subhead leading-[1.4]">{item.tagIcon}</span>}
                                      {inlineEdit?.id === moment.id && inlineEdit.field === 'title' ? (
                                        <InlineMomentEdit
                                          variant="title"
                                          initialValue={subtitle}
                                          ariaLabel={t('recap.editTitle')}
                                          placeholder={t('recap.addTitle')}
                                          onSave={(v) => onEditMoment?.(moment.id, { text: detail?.trim() ? v + DETAIL_SEPARATOR + detail.trim() : v } as Partial<Moment>)}
                                          onClose={closeInlineEdit}
                                        />
                                      ) : (
                                        <span
                                          role="button"
                                          tabIndex={0}
                                          data-inline-return={`${moment.id}:title`}
                                          aria-label={subtitle ? `${t('recap.editTitle')}: ${subtitle}` : t('recap.addTitle')}
                                          className={cn(
                                            "min-w-0 flex-1 break-words whitespace-normal cursor-text font-serif text-subhead font-medium leading-[1.4] tracking-[-0.006em] transition-colors sm:text-body sm:font-semibold",
                                            subtitle ? "text-foreground hover:text-primary/80" : "text-muted-foreground/60 hover:text-foreground",
                                          )}
                                          onClick={() => setInlineEdit({ id: moment.id, field: 'title' })}
                                          onKeyDown={(e) => {
                                            if (e.target !== e.currentTarget) return;
                                            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setInlineEdit({ id: moment.id, field: 'title' }); }
                                          }}
                                        >
                                          {subtitle || t('recap.addTitle')}
                                        </span>
                                      )}
                                      {moment.isSpecial && (
                                        <span className="flex-shrink-0 text-footnote leading-[1.35]" title={lang === 'zh' ? '已留住' : 'Kept'}>💛</span>
                                      )}
                                      <div className="pointer-events-none absolute right-0 top-0 hidden items-center gap-0.5 opacity-0 transition-opacity group-hover/card:pointer-events-auto group-hover/card:opacity-100 sm:flex">
                                        <button type="button" onClick={() => startMomentTimer(moment)} className="p-1 text-muted-foreground/30 hover:text-primary transition-colors"><Timer size={12} /></button>
                                        <button type="button" aria-label={t('recap.editMoment')} onClick={() => startEdit(moment)} className="p-1 text-muted-foreground/30 hover:text-foreground transition-colors"><Pencil size={12} /></button>
                                        {onDeleteMoment && (
                                          <button type="button" onClick={() => onDeleteMoment(moment.id)} className="p-1 text-muted-foreground/30 hover:text-destructive transition-colors"><Trash2 size={12} /></button>
                                        )}
                                      </div>
                                    </div>

                                    {/* Meta row */}
                                    <div className="flex items-center gap-x-3 gap-y-1 mt-1 flex-wrap">
                                      {hasTimer && durationMin > 0 && (
                                        <span className="text-footnote font-normal tabular-nums text-muted-foreground/65 sm:text-footnote">
                                          ⏱ {momentDurLabel}
                                        </span>
                                      )}
                                      {moment.location && (
                                        <PlaceChipPicker
                                          testId="recap-place-picker"
                                          current={moment.location}
                                          options={placeOptions}
                                          lang={lang}
                                          onSelect={(loc) => onEditMoment?.(moment.id, { location: loc } as Partial<Moment>)}
                                          onClear={() => onEditMoment?.(moment.id, { location: null } as Partial<Moment>)}
                                          onSearchNew={() => setPlaceSearchMomentId(moment.id)}
                                          onViewOnMap={onFocusLocationOnMap ? () => onFocusLocationOnMap({ name: moment.location!.name, lat: moment.location!.lat, lng: moment.location!.lng }) : undefined}
                                        >
                                          <button
                                            type="button"
                                            data-testid="recap-place-chip"
                                            className="flex min-w-0 max-w-full items-center gap-1 text-footnote text-muted-foreground/75 transition-colors hover:text-primary"
                                            title={lang === 'zh' ? `换个地点·${displayPlaceName(moment.location.name, lang).text}` : `Change place · ${displayPlaceName(moment.location.name, lang).text}`}
                                          >
                                            <MapPin size={13} className="flex-shrink-0" />
                                            <span className={cn('min-w-0 truncate underline-offset-2 hover:underline', displayPlaceName(moment.location.name, lang).unnamed && 'italic text-muted-foreground/55')}>{displayPlaceName(moment.location.name, lang).text}</span>
                                          </button>
                                        </PlaceChipPicker>
                                      )}
                                      {placeSearchMomentId === moment.id && (
                                        <LocationPopover
                                          presentation="sheet"
                                          onSelect={(loc) => { onEditMoment?.(moment.id, { location: loc } as Partial<Moment>); setPlaceSearchMomentId(null); }}
                                          onClose={() => setPlaceSearchMomentId(null)}
                                        />
                                      )}
                                      {!detail && !(inlineEdit?.id === moment.id && inlineEdit.field === 'note') && (
                                        <button
                                          type="button"
                                          data-testid="recap-notes-toggle"
                                          data-inline-return={`${moment.id}:note`}
                                          className={RECAP_ADD_NOTE_CLASS}
                                          onClick={() => setInlineEdit({ id: moment.id, field: 'note' })}
                                        >
                                          <Plus size={13} />
                                          {t('recap.addNote')}
                                        </button>
                                      )}
                                    </div>

                                    {/* Evidence tag chips */}
                                    {(() => {
                                      // Moments saved before a keyword was known ("pho") still get
                                      // their tag on screen: infer it when none was stored. Display only.
                                      const savedTags = getMomentDisplayTags(moment.tags);
                                      const displayTags = savedTags.length > 0
                                        ? savedTags
                                        : detectAutoTags(`${subtitle} ${moment.location?.name ?? ''}`);
                                      if (displayTags.length === 0) return null;
                                      return (
                                        <div className="flex flex-wrap items-center gap-1 mt-1.5">
                                          {displayTags.slice(0, 4).map(tag => {
                                            const icon = TAG_CATEGORY_ICONS[tag.toLowerCase()];
                                            return (
                                              <span
                                                key={tag}
                                                className="inline-flex items-center gap-1 rounded-full bg-foreground/[0.04] px-2 py-0.5 text-caption font-medium text-muted-foreground/70"
                                              >
                                                {icon && <span className="text-caption2 leading-none">{icon}</span>}
                                                {tag}
                                              </span>
                                            );
                                          })}
                                        </div>
                                      );
                                    })()}

                                    {/* Expandable notes/detail */}
                                    {inlineEdit?.id === moment.id && inlineEdit.field === 'note' ? (
                                      <InlineMomentEdit
                                        variant="note"
                                        initialValue={detail ?? ''}
                                        ariaLabel={t('recap.editNote')}
                                        placeholder={t('recap.notePlaceholder')}
                                        onSave={(v) => onEditMoment?.(moment.id, { text: (subtitle.trim() ? subtitle.trim() : '') + DETAIL_SEPARATOR + v } as Partial<Moment>)}
                                        onClose={closeInlineEdit}
                                      />
                                    ) : detail ? (
                                      <NoteCard
                                        content={detail}
                                        dataInlineReturn={`${moment.id}:note`}
                                        onOpen={() => setInlineEdit({ id: moment.id, field: 'note' })}
                                      />
                                    ) : null}

                                    {moment.links && moment.links.length > 0 && (
                                      <div className="mt-3 space-y-2">
                                        {moment.links.map((link, linkIndex) => (
                                          <LinkPreviewCard
                                            key={`${link.url}-${linkIndex}`}
                                            preview={link}
                                            compact
                                          />
                                        ))}
                                      </div>
                                    )}
                                  </div>

                                  {/* Photos under text (full width) — snap-scroll strip, not a side thumbnail that steals title width */}
                                  {moment.photos.length > 0 && (
                                    <SortablePhotoStrip
                                      photos={moment.photos}
                                      size={moment.photos.length === 1 ? 'single' : 'view'}
                                      onReorder={(next) => onEditMoment?.(moment.id, { photos: next } as Partial<Moment>)}
                                      onOpen={(i) => setLightboxPhotos({ photos: moment.photos, index: i })}
                                      className="-mx-0.5 items-start px-0.5 pb-0.5 pt-0 no-scrollbar"
                                      trailing={onEditMoment ? (
                                        <button
                                          type="button"
                                          onClick={() => openQuickPhoto(moment)}
                                          aria-label={lang === 'zh' ? '添加照片' : 'Add photo'}
                                          data-testid="moment-add-photo"
                                          className="flex h-14 w-14 flex-shrink-0 items-center justify-center self-center rounded-xl border border-dashed border-border/60 text-muted-foreground/70 transition-colors hover:text-foreground"
                                        >
                                          <Plus size={18} />
                                        </button>
                                      ) : undefined}
                                    />
                                  )}
                                </div>
                              )}
                            </StreamNode>
                          );
                        })}
                      </div>
                    );
                  })}

                  {/* End cap */}
                  <div className="flex items-stretch gap-0">
                    <div className={STREAM_TIME_RAIL} />
                    <div className="z-10 flex w-[12px] flex-shrink-0 justify-center sm:w-5">
                      <div className="h-[7px] w-[7px] rounded-full bg-border ring-2 ring-background" />
                    </div>
                  </div>
                </div>
              );
            })()}

            {realItemCount > 0 && (
              <div data-testid="recap-closing" className="mt-5 flex flex-col gap-3">
                {/* Desktop shows this card in the side column; on phones it closes the day. */}
                {isMobile && (
                  <LifeReplay items={timelineItems} lang={lang} dateKey={selectedDateStr} localOnly className="" />
                )}
                <p className="text-center text-footnote text-muted-foreground/60">
                  {buildRecapClosing(lang, isSelectedToday)}
                </p>
              </div>
            )}
            {rhythmSegments.length > 0 && (
              <div data-testid="recap-distribution" className="mt-6 px-1 pb-4">
                <p className="text-footnote text-muted-foreground/70">{lang === 'zh' ? '一天的分布' : 'Distribution'}</p>
                <DayDistributionChart
                  distribution={bucketDayDistribution(distributionItems, {
                    wakeMin: WAKE_HOUR * 60 + WAKE_MINUTE,
                    bedMin: BEDTIME_HOUR * 60 + BEDTIME_MINUTE,
                  })}
                />
              </div>
            )}
            </>
          );
        })()}
          </div>
        </div>
      </div>
      </>
      )}
    </div>
  );
}

/* ── Life Stream helper components ── */
function StreamNode({ timeStr, color, isPlanOutline, isLast, nodeVariant = 0, nodeIndex, children }: {
  nodeVariant?: number; nodeIndex?: number; timeStr?: string; color: string; isPlanOutline?: boolean; isLast?: boolean; children: React.ReactNode;
}) {
  return (
    <div className="group flex min-w-0 w-full max-w-full items-stretch gap-0">
      {/* Time column — narrow on mobile so Chinese body copy gets the width */}
      <div className={cn(STREAM_TIME_RAIL, STREAM_TIME_RAIL_PAD)}>
        {timeStr && (
          <span className="tabular-nums text-footnote font-medium text-muted-foreground/80 sm:text-subhead sm:font-normal">
            {timeStr}
          </span>
        )}
      </div>
      {/* Dot + line column */}
      <div className="relative flex w-[12px] flex-shrink-0 flex-col items-center sm:w-5">
        <span data-testid="recap-stream-dot" className="z-10 mt-[5px] flex flex-shrink-0 sm:mt-[6px]">
          <DoodleNode color={color} hollow={isPlanOutline} variant={nodeVariant} animate staggerIndex={nodeIndex} />
        </span>
      </div>
      {/* Content column */}
      <div className="w-0 min-w-0 flex-1 pb-2 pl-1 pr-0.5 sm:pl-2 sm:pr-1">
        {(() => {
          const outlineStyle: React.CSSProperties | undefined = isPlanOutline
            ? { borderStyle: 'dashed', borderWidth: '1.8px', borderColor: color }
            : undefined;
          return (
            <div
              className={cn(
                "min-w-0 max-w-full overflow-hidden rounded-xl px-2 py-1.5 transition-colors sm:-ml-1 sm:px-3",
                isPlanOutline ? "" : "hover:bg-muted/35"
              )}
              style={outlineStyle}
            >
              {children}
            </div>
          );
        })()}
      </div>
    </div>
  );
}

/* ── simple markdown → safe HTML ── */
function renderMarkdown(text: string): string {
  // Escape HTML first to prevent XSS
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  let html = esc(text);

  // Headings
  html = html.replace(/^### (.+)$/gm, '<strong style="font-size:14px">$1</strong>');
  html = html.replace(/^## (.+)$/gm, '<strong style="font-size:15px">$1</strong>');
  html = html.replace(/^# (.+)$/gm, '<strong style="font-size:16px">$1</strong>');

  // Bold / italic
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');

  // Inline code
  html = html.replace(/`([^`]+)`/g, '<code style="font-family:monospace;font-size:13px;background:rgba(0,0,0,0.06);padding:1px 4px;border-radius:3px">$1</code>');

  // Markdown links [text](url)
  html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" style="color:hsl(var(--primary));text-decoration:underline;text-decoration-color:hsl(var(--primary)/0.4)">$1</a>');

  // Raw URLs
  html = html.replace(/(^|[\s(])((https?:\/\/)[^\s<)"]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer" style="color:hsl(var(--primary));text-decoration:underline;text-decoration-color:hsl(var(--primary)/0.4)">$2</a>');

  // Bullet lists
  html = html.replace(/^[-*] (.+)$/gm, '<span style="display:block;padding-left:12px">· $1</span>');

  // Line breaks
  html = html.replace(/\n\n/g, '<br/><br/>');
  html = html.replace(/\n/g, '<br/>');

  return html;
}

function NoteCard({ content, onSave, onCollapse, onOpen, dataInlineReturn }: {
  content?: string | null;
  onSave?: (v: string) => void;
  onCollapse?: () => void;
  /** Hand editing to the host (moments type the note in place on the card). */
  onOpen?: () => void;
  dataInlineReturn?: string;
}) {
  const { lang } = useLanguage();
  const zh = lang.startsWith('zh');
  // Auto-enter edit mode when there's no content yet
  const [editing, setEditing] = useState(!content && !onOpen);
  const [value, setValue] = useState(content ?? '');

  useEffect(() => {
    setValue(content ?? '');
    if (!content && !onOpen) setEditing(true);
  }, [content, onOpen]);

  const handleSave = () => {
    if (onSave) onSave(value);
    setEditing(false);
  };

  const handleCancel = () => {
    setEditing(false);
    setValue(content ?? '');
    if (!content && onCollapse) onCollapse();
  };

  if (editing) {
    return (
      <div className="mt-1.5 overflow-hidden rounded-xl border border-border/60 transition-colors focus-within:border-primary/40">
        <textarea
          autoFocus
          value={value}
          onChange={e => setValue(e.target.value)}
          placeholder={zh ? '写点什么…' : 'Write a note…'}
          className="w-full bg-transparent px-3 pt-2.5 pb-1 font-serif text-subhead text-foreground focus:outline-none resize-none leading-relaxed placeholder:text-muted-foreground/55"
          rows={3}
        />
        <div className="flex items-center justify-end gap-2 px-2 pb-2">
          <button onClick={handleCancel} className="px-3 py-1.5 text-footnote text-muted-foreground hover:text-foreground">{zh ? '取消' : 'Cancel'}</button>
          <button onClick={handleSave} className="rounded-full bg-primary px-4 py-1.5 text-footnote font-medium text-primary-foreground hover:opacity-90">{zh ? '保存' : 'Save'}</button>
        </div>
      </div>
    );
  }

  return (
    <button
      type="button"
      title={zh ? '编辑备注' : 'Edit note'}
      data-inline-return={dataInlineReturn}
      className="mt-1.5 block w-full border-l-2 border-border/70 pl-3 text-left transition-colors hover:border-primary/50"
      onClick={() => { if (onOpen) { onOpen(); return; } setValue(content ?? ''); setEditing(true); }}
    >
      <div
        className="max-h-[180px] overflow-y-auto font-serif text-subhead leading-relaxed text-muted-foreground"
        dangerouslySetInnerHTML={{ __html: renderMarkdown(content ?? '') }}
      />
    </button>
  );
}
