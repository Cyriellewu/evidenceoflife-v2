import { dockMeasureBlocked, subscribeDockMeasure } from '@/lib/dockMeasure';
import { useGazetteerReady } from '@/hooks/useGazetteerReady';
import { Composer, ComposerIconButton } from '@/components/composer/Composer';
import { DayRouteCard } from '@/components/views/DayRouteSheet';
import { useAuth } from '@/hooks/useAuth';
import { trackEvent } from '@/lib/analytics';
import { Fragment, Suspense, lazy, useMemo, useState, useRef, useCallback, useEffect, useLayoutEffect, ChangeEvent } from 'react';
import type { PostcardRequest } from '@/components/PostcardSheet';
import { postcardTextFor } from '@/lib/postcard/input';
import { autoClassifyTag } from '@/lib/autoTag';
import { addDays, format, isToday, parseISO, startOfWeek, subDays } from 'date-fns';
import { useDateLocale } from '@/hooks/useDateLocale';
import { classifyMood } from '@/lib/moodClassifier';
import { MapPin, Image, Camera, Send, X, Smile, Pencil, Trash2, Check, Timer, Pause, Play, Square, Mic, Clock, ArrowUp, ChevronUp, ChevronLeft, ChevronRight, Eye, EyeOff, Loader2, Plus } from 'lucide-react';
import { RecapOptionRow, detectAutoTags } from '@/components/InputPlusMenu';
import { ComposerPlusButton } from '@/components/composer/ComposerOptions';
import { useReminders } from '@/hooks/useReminders';
import { Button } from '@/components/ui/button';
import { Moment, MomentLinkPreview, TodayMode } from '@/types';
import { Todo } from '@/hooks/useTodos';
import { ImportedEvent } from '@/hooks/useImportedEvents';
import { cn, isImeComposing, isImeEnter } from '@/lib/utils';
import { normalizeUrl, extractFirstUrl } from '@/lib/linkUtils';
import { validatePhotoFile, canAddMorePhotos } from '@/lib/photoValidation';
import { LocationPopover } from '@/components/LocationPopover';
import { PlaceChipPicker, buildPlaceOptions, type PickedPlace } from '@/components/PlaceChipPicker';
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
import { artworkForSrc, getDailyArtworkCandidates, headerImageAlt, nextHeaderImageSrc, shouldRetryDailyArtwork } from '@/lib/dailyArtwork';

const HEADER_FALLBACKS = { monet: monetPainting, still: dailyPainting };
import { WeekDateBar } from '@/components/WeekDateBar';
import { DoodleEmoji, DoodleTagLabel } from '@/components/DoodleEmoji';
import { DoodlePhaseIcon, phaseForHour } from '@/components/DoodlePhaseIcon';
import { DoodleNode, DoodleUnderline } from '@/components/DoodleCircle';
import { DoodlePhotoFrame, DoodleRiceBall, DoodleSpeechBubble } from '@/components/doodles';
import { DoodleBar } from '@/components/DoodleProgress';
import { DoodleDivider } from '@/components/DoodleDivider';
import { useLanguage } from '@/hooks/useLanguage';
import { useIsMobile } from '@/hooks/use-mobile';
import { focusedMinutes } from '@/lib/dayTime';
import { KEEPSAKE_TAG, getMomentDisplayTags, withoutKeepsakeTag } from '@/lib/momentTags';
import { useKeepsakeCapture, type KeptPhoto } from '@/hooks/useKeepsakeCapture';
import { registerKeepsakeLander } from '@/lib/keepsakeJobs';
import { dataUrlToBlob, getAutoKeepsake, rememberKeepsakeConsent, setAutoKeepsake } from '@/lib/keepsakeCapture';
import { resolveCutoutMode } from '@/lib/sticker/cutoutMode';
import { keepsakePostmarkFor, placeCaptionFor } from '@/components/views/today/keepsakePostmark';
import { KeepsakeAutoSwitch, KeepsakeCutButton, KeepsakeStatus } from '@/components/views/today/KeepsakeControls';
import { cutOutAvailable } from '@/lib/sticker/segment';
import { useCustomOptions } from '@/hooks/useCustomOptions';
import { useIsDarkMode } from '@/hooks/useIsDarkMode';
import { getActivityAccentColor, getActivityTagIcon } from '@/lib/activityColors';
import { prefersReducedMotion } from '@/lib/reducedMotion';
import { isDishSticker, pickRecapSticker, type RecapStickerKind } from '@/lib/recapSticker';
import { useWorkTypes } from '@/hooks/useWorkTypes';
import { WORK_TYPE_META } from '@/lib/workType';
import { toast } from 'sonner';

import {
  uniquePhotoList,
  moveIsoToDateKeepingLocalTime,
  buildTimerSpanISO,
  getImportedEventEffectiveStart,
  getImportedEventEffectiveEnd,
  parseSubtitleDetail,
  lightlyPolishRecapText,
  momentTextFromComposer,
  splitTitleNote,
  joinTitleNote,
  isStandaloneUrl,
  buildLocalLifeReplay,
  isDuplicateFocusSession,
  groupConsecutiveSameTitle,
  summarizeRecapSegments,
  buildRecapClosing,
  buildYesterdayNudge,
} from './today/todayHelpers';
import {
  MomentTimerSummary,
  ImportedEventTimeEditor,
  LifeReplay,
  RecapDoneMark,
  MergedRecapSummary,
} from './today/TodayRecapParts';
import { OnThisDayCard } from './today/OnThisDayCard';
import { TodayModeToggle } from '@/components/TodayModeToggle';
import { MemoryHorizonsCard } from './today/MemoryHorizonsCard';
import { StorageImage } from "@/components/StorageImage";
import { PhotoLightbox } from "@/components/PhotoLightbox";
import { SortablePhotoStrip } from "@/components/composer/SortablePhotoStrip";
import { photoToFront } from "@/components/composer/photoReorder";
import { DayDistributionChart } from "@/components/views/today/DayDistributionChart";
import { bucketDayDistribution, type DistributionItem } from "@/components/views/today/dayDistribution";
import { RecapHourRuler, RecapMiniRun, RecapPhotoCollage, StreamNode, type MiniEntry } from "@/components/views/today/RecapScrapbook";
import { MAX_TAPE_STRIPS, SHORT_NOTE_CHARS, formatMinutes, planCascade, planRecapBlocks, planRecapRows, planSectionGroups, rulerHours, type CascadeCell, type RecapLayoutInput } from "@/components/views/today/recapLayout";


/** Mobile Recap type grid: 34px time + 12px axis, then the content column. */
const STREAM_TIME_RAIL = 'w-[34px] flex-shrink-0 sm:w-14';
const STREAM_TIME_RAIL_PAD = 'pt-1 text-right pr-0.5 sm:pt-[3px] sm:pr-3';
/** Interactive Recap copy never drops below the 12px mobile readability floor. */
// Notes are written in one place: an existing note shows under its item (tap to edit); a task
// without one gets a note line inside its editor (tap the title). No per-card "Add note" link.
const PostcardSheet = lazy(() => import('@/components/PostcardSheet'));


type MomentEditUpdates = Partial<Omit<Moment, 'location'>> & {
  location?: Moment['location'] | null;
};

interface TodayViewProps {
  selectedDate: Date;
  onSelectedDateChange: (date: Date) => void;
  recordedDates?: Set<string>;
  getMomentsForDate: (date: string) => Moment[];
  onAddMoment: (data: {
    /** Deterministic id (keepsakes), so a retry or double tap is one row. */
    id?: string;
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
  /** yyyy-MM-dd days with an open deadline: the week strip flags them. */
  dueMarks?: Set<string>;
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
  /** A moment just stuck on from the food wheel: Recap scrolls to it and its sticker presses on once. */
  stuckMomentId?: string | null;
  /** Opens the "What to eat" draw card. The Recap shows its margin-note entry only on today. */
  onOpenFood?: () => void;
}

// Default emojis - will be overridden by useCustomOptions

// Default values - will be overridden by props
// The demo is pinned to 2026-04-08 (Index.tsx demoFixedDate).
const DEMO_TODAY = new Date('2026-04-08T12:00:00');
const DEFAULT_BEDTIME_HOUR = 23;
const DEFAULT_BEDTIME_MINUTE = 30;
const DEFAULT_WAKE_HOUR = 8;
const DEFAULT_WAKE_MINUTE = 0;

export function TodayView({ dueMarks, selectedDate, onSelectedDateChange, recordedDates, getMomentsForDate, onAddMoment, onEditMoment, onDeleteMoment, onFocusLocationOnMap, savedPlaces, todayMode, onTodayModeChange, todosDone, todosTotal, completedTodos, allTodos, allMoments, historyMoments, importedEvents = [], onUpdateTodo, onUpdateImportedEvent, wakeHour: propWakeHour, wakeMinute: propWakeMinute, bedtimeHour: propBedtimeHour, bedtimeMinute: propBedtimeMinute, homepageImageUrl, onOpenVoiceSheet, voiceSheetOpen, stuckMomentId, onOpenFood }: TodayViewProps) {
  const { formatDate } = useDateLocale();
  const { t, lang } = useLanguage();
  useGazetteerReady(); // re-render when old coordinate place names can be replaced by a town name
  const isMobile = useIsMobile();
  const isDarkMode = useIsDarkMode();
  const { getWorkType } = useWorkTypes();
  const { isDemo, user } = useAuth();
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
  // Place on the inline "Fill in" moment: picked from the place sheet or read from a photo's GPS.
  const [inlineInsertLocation, setInlineInsertLocation] = useState<PickedPlace | null>(null);
  const [inlineInsertLocationFromPhoto, setInlineInsertLocationFromPhoto] = useState(false);
  const [inlineInsertLocationOpen, setInlineInsertLocationOpen] = useState(false);
  const inlineInsertLocationRef = useRef<PickedPlace | null>(null);
  inlineInsertLocationRef.current = inlineInsertLocation;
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
  const [postcardReq, setPostcardReq] = useState<PostcardRequest | null>(null);
  const [lightboxPhotos, setLightboxPhotos] = useState<{ photos: string[]; index: number; kind?: 'photo' | 'sticker'; postcard?: PostcardRequest; /** Set for a moment's own photos: the viewer can choose the main one. */ momentId?: string } | null>(null);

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
  const [editingTodoNote, setEditingTodoNote] = useState('');
  const [editingImportedEventId, setEditingImportedEventId] = useState<string | null>(null);
  const [editingImportedEventTitle, setEditingImportedEventTitle] = useState('');
  const [expandedStreamIds, setExpandedStreamIds] = useState<Set<string>>(new Set());
  // Merged same-name rows start collapsed; the key is the first segment's id.
  const [expandedMergeIds, setExpandedMergeIds] = useState<Set<string>>(new Set());
  // Small entries are folded into one line; opening one lifts it into a full card, "+N" opens a whole run.
  const [liftedMiniIds, setLiftedMiniIds] = useState<Set<string>>(new Set());
  const toggleMergeExpand = (id: string) => setExpandedMergeIds(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleStreamExpand = (id: string) => setExpandedStreamIds(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const [editText, setEditText] = useState('');
  // The editor shows the title and, under it, a visible "Write a note…" line
  // (the note used to hide on the lines under the title, with nothing saying so).
  const editTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const editNoteRef = useRef<HTMLTextAreaElement | null>(null);
  const [editDetailText, setEditDetailText] = useState<string | null>(null);
  // A new line in the title (Enter on a phone, or pasted lines) moves on to the note.
  const setEditTitleText = useCallback((v: string) => {
    const nl = v.indexOf('\n');
    if (nl === -1) { setEditText(v); return; }
    setEditText(v.slice(0, nl));
    const moved = v.slice(nl + 1);
    setEditDetailText(prev => [moved, prev ?? ''].filter(Boolean).join('\n'));
    requestAnimationFrame(() => {
      const el = editNoteRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(moved.length, moved.length);
    });
  }, []);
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
  const placeOptions = useMemo(
    () => buildPlaceOptions(savedPlaces, historyMoments ?? allMoments),
    [savedPlaces, historyMoments, allMoments],
  );
  const [editEmojiOpen, setEditEmojiOpen] = useState(false);
  const editFileInputRef = useRef<HTMLInputElement>(null);
  
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const editRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // "Cut out" on the draft's one photo turns it into a keepsake sticker (see useKeepsakeCapture).
  const [keptPhoto, setKeptPhoto] = useState<KeptPhoto | null>(null);
  const serverCutout = resolveCutoutMode() === 'server';
  const [autoKeep, setAutoKeep] = useState(() => getAutoKeepsake());
  const autoTriedRef = useRef<string | null>(null);
  const selectedPhotosRef = useRef<string[]>([]);
  selectedPhotosRef.current = selectedPhotos;
  const keep = useKeepsakeCapture({
    userId: user?.id ?? 'demo',
    onReady: (kept) => {
      // Only while the draft still holds the photo it was cut from (it may have been sent or swapped meanwhile).
      if (selectedPhotosRef.current.length !== 1 || selectedPhotosRef.current[0] !== kept.sourceUrl) return;
      setKeptPhoto(kept);
      setSelectedPhotos([kept.dataUrl]);
    },
  });
  /** The keepsake this draft sends: only while it is the one photo in the composer. */
  const toggleAutoKeep = useCallback((on: boolean) => {
    setAutoKeep(on);
    setAutoKeepsake(on);
    if (on) rememberKeepsakeConsent('server'); // the switch says the photo is sent to the server: that is the consent
  }, []);
  const draftKeepsake = keptPhoto && selectedPhotos.length === 1 && selectedPhotos[0] === keptPhoto.dataUrl ? keptPhoto : null;
  // A cut-out that finishes after the draft was sent updates that saved moment in place (existing edit path).
  const landRefs = useRef({ allMoments, getMomentsForDate, onEditMoment, t });
  landRefs.current = { allMoments, getMomentsForDate, onEditMoment, t };
  useEffect(() => registerKeepsakeLander({
    land: ({ momentId, dateStr }, kept) => {
      const { allMoments: all, getMomentsForDate: forDate, onEditMoment: edit, t: tr } = landRefs.current;
      const moment = (all ?? []).find((m) => m.id === momentId) ?? forDate(dateStr).find((m) => m.id === momentId);
      // Deleted meanwhile, or its photo was changed: leave it alone.
      if (!moment || !edit || moment.photos.length !== 1) return false;
      const tags = moment.tags ?? [];
      edit(momentId, { photos: [kept.dataUrl], tags: tags.includes(KEEPSAKE_TAG) ? tags : [...tags, KEEPSAKE_TAG] });
      toast.success(tr('recap.keepReady'));
      return true;
    },
    failed: () => { toast(landRefs.current.t('recap.keepLateFailed')); },
  }), []);
  const recapContentRef = useRef<HTMLDivElement>(null);
  const recapRightColRef = useRef<HTMLDivElement>(null);
  const [recapMenuOpen, setRecapMenuOpen] = useState(false);
  // The floating composer grows with its draft and attachments: publish its height so the Recap's end padding always clears it.
  const dockObserver = useRef<ResizeObserver | null>(null);
  const measureRecapDock = useCallback((el: HTMLDivElement | null) => {
    dockObserver.current?.disconnect();
    dockObserver.current = null;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const publish = () => recapContentRef.current?.style.setProperty('--recap-dock-h', `${el.offsetHeight}px`);
    publish();
    dockObserver.current = new ResizeObserver(publish);
    dockObserver.current.observe(el);
  }, []);
  const [recapInputDock, setRecapInputDock] = useState<{ left: number; width: number } | null>(null);
  const artworkCandidates = useMemo(() => getDailyArtworkCandidates(selectedDate), [selectedDate]);
  const dailyArtwork = artworkCandidates[0];
  const [headerImageSrc, setHeaderImageSrc] = useState(homepageImageUrl || dailyArtwork.imageUrl);
  
  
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
  // Photo EXIF prefill (read locally, never uploaded): the place and clock time
  // the picked photo was taken. Both show as chips the user can change or drop.
  const [locationFromPhoto, setLocationFromPhoto] = useState(false);
  const [photoTime, setPhotoTime] = useState<string | null>(null);
  const photoPrefillStateRef = useRef({ location: selectedLocation, autoFilled: locationAutoFilled, photoTime });
  photoPrefillStateRef.current = { location: selectedLocation, autoFilled: locationAutoFilled, photoTime };

  // Name a coordinate the same way the "here" chip does: a saved place within
  // range wins, else reverse geocoding, else the local gazetteer / coordinates.
  const placeForCoords = useCallback(async (here: { lat: number; lng: number }) => {
    const [{ reversePlace }, { autoFillCapturePlace }, { loadGazetteer }] = await Promise.all([
      import('@/lib/geoClient'), import('@/lib/capturePlace'), import('@/lib/placeGeo'),
    ]);
    let place: Awaited<ReturnType<typeof reversePlace>> | null = null;
    try {
      place = await reversePlace({ lat: here.lat, lng: here.lng, lang });
    } catch {
      place = null;
    }
    const known = (historyMoments ?? [])
      .filter(m => m.location && Number.isFinite(m.location.lat) && Number.isFinite(m.location.lng))
      .map(m => ({ name: m.location!.name, lat: m.location!.lat, lng: m.location!.lng, category: m.location!.category }));
    await loadGazetteer();
    return autoFillCapturePlace(here, known, place, lang);
  }, [historyMoments, lang]);

  const prefillComposerFromPhotos = useCallback(async (files: File[]) => {
    const { readPhotoExif, photoPrefill } = await import('@/lib/photoExif');
    const exifs = await Promise.all(files.map(f => readPhotoExif(f)));
    const cur = photoPrefillStateRef.current;
    const fill = photoPrefill(exifs, {
      dateKey: format(selectedDate, 'yyyy-MM-dd'),
      hasTime: cur.photoTime !== null,
      // The device's "here" guess is not the user's choice; the photo's own position is better.
      hasPlace: Boolean(cur.location) && !cur.autoFilled,
    });
    if (fill.time) {
      setPhotoTime(fill.time);
      setInputStartTime(fill.time);
      setInputEndTime(fill.time);
    }
    if (!fill.coords) return;
    const place = await placeForCoords(fill.coords).catch(() => null);
    const now = photoPrefillStateRef.current;
    if (!place || (now.location && !now.autoFilled)) return; // the user picked a place meanwhile
    autoLocDismissedRef.current = true; // the device fix must not replace the photo's place
    setSelectedLocation(place);
    setLocationAutoFilled(false);
    setLocationFromPhoto(true);
  }, [selectedDate, placeForCoords]);
  // Auto cut-out (opt-in, server only): exactly one attached photo starts a background cut-out, once per photo.
  useEffect(() => {
    if (selectedPhotos.length === 0) { autoTriedRef.current = null; return; }
    if (!autoKeep || !serverCutout || selectedPhotos.length !== 1 || draftKeepsake || keep.busy || keep.pending) return;
    if (autoTriedRef.current === selectedPhotos[0]) return;
    const photo = selectedPhotos[0];
    // A short pause, so picking several photos at once is seen as several and never starts a cut-out.
    const timer = setTimeout(() => {
      if (selectedPhotosRef.current.length !== 1 || selectedPhotosRef.current[0] !== photo) return;
      autoTriedRef.current = photo;
      const blob = dataUrlToBlob(photo);
      if (blob) keep.start(blob, photo);
    }, 350);
    return () => clearTimeout(timer);
  }, [autoKeep, serverCutout, selectedPhotos, draftKeepsake, keep.busy, keep.pending, keep.start]);
  const composing = Boolean(text.trim() || selectedPhotos.length > 0);
  useEffect(() => {
    if (!composing || !isSelectedToday || selectedLocation || autoLocDismissedRef.current || autoLocBusyRef.current) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    try { if (sessionStorage.getItem('capture-geo-denied') === '1') return; } catch { /* private mode */ }
    autoLocBusyRef.current = true;
    let cancelled = false;
    void (async () => {
      try {
        const [{ getGeoPosition, classifyGeoError }, { reversePlace }, { autoFillCapturePlace }, { loadGazetteer }] = await Promise.all([
          import('@/lib/geolocation'), import('@/lib/geoClient'), import('@/lib/capturePlace'), import('@/lib/placeGeo'),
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
        await loadGazetteer(); // local chunk: lets a remote spot be named "Near X" instead of coordinates
        const chosen = autoFillCapturePlace(here, known, place, lang);
        if (cancelled || !chosen || autoLocDismissedRef.current) return;
        setSelectedLocation(prev => prev ?? chosen);
        setLocationAutoFilled(true);
      } finally {
        autoLocBusyRef.current = false;
      }
    })();
    return () => { cancelled = true; };
  }, [composing, isSelectedToday, selectedLocation, historyMoments, lang]);

  // Removing every photo (or sending) drops what the photos prefilled. Only on
  // that change: EXIF is often read before the picked photo finishes loading.
  const hadPhotosRef = useRef(false);
  useEffect(() => {
    const had = hadPhotosRef.current;
    hadPhotosRef.current = selectedPhotos.length > 0;
    if (!had || selectedPhotos.length > 0) return;
    if (photoTime !== null) {
      setPhotoTime(null);
      setInputStartTime(format(new Date(), 'HH:mm'));
      setInputEndTime(format(new Date(), 'HH:mm'));
    }
    if (locationFromPhoto) {
      setLocationFromPhoto(false);
      setSelectedLocation(null);
      autoLocDismissedRef.current = false;
    }
  }, [selectedPhotos.length, photoTime, locationFromPhoto]);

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

  // A single load error used to pin the header on Monet for the whole session.
  // When the tab comes back or the network returns, retry the day's artwork.
  useEffect(() => {
    const retry = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      setHeaderImageSrc((current) => (shouldRetryDailyArtwork(current, HEADER_FALLBACKS, homepageImageUrl) ? dailyArtwork.imageUrl : current));
    };
    window.addEventListener('online', retry);
    document.addEventListener('visibilitychange', retry);
    return () => {
      window.removeEventListener('online', retry);
      document.removeEventListener('visibilitychange', retry);
    };
  }, [dailyArtwork.imageUrl, homepageImageUrl]);
  const shownArtwork = homepageImageUrl ? undefined : artworkForSrc(headerImageSrc, artworkCandidates);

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

  // Moments that appeared after the day was first shown get the doodle entrance
  // (the same pop + draw-in as a new task); rows present on load stay still.
  const freshTrack = useRef<{ date: string; seen: Set<string>; fresh: Set<string>; primed: boolean } | null>(null);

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

    const shownTodos = items.filter(it => it.type === 'todo' && !it.isPlanOutline).map(it => it.data as Todo);
    sortedMoments.forEach(moment => {
      if (isDuplicateFocusSession(moment, shownTodos)) return;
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

  const freshMomentIds = (() => {
    const ids = timelineItems.filter(it => it.type === 'moment').map(it => (it.data as Moment).id);
    let tr = freshTrack.current;
    if (!tr || tr.date !== selectedDateStr) tr = freshTrack.current = { date: selectedDateStr, seen: new Set(), fresh: new Set(), primed: false };
    if (!tr.primed) {
      // Baseline: whatever is there when the day first has content is not "new".
      if (ids.length > 0) { ids.forEach(id => tr!.seen.add(id)); tr.primed = true; }
    } else {
      for (const id of ids) if (!tr.seen.has(id)) { tr.seen.add(id); tr.fresh.add(id); }
    }
    return tr.fresh;
  })();


  // A dish just stuck on from the food wheel: bring its sticker to the middle of the page.
  // Waits a couple of frames: arriving from another tab, the shell scrolls the page back to the top first.
  const momentCount = timelineItems.length;
  useEffect(() => {
    if (!stuckMomentId || todayMode !== 'recap') return;
    let frames = 0;
    let raf = 0;
    const tick = () => {
      frames += 1;
      const el = Array.from(document.querySelectorAll<HTMLElement>('[data-entry-id]')).find(n => n.dataset.entryId === stuckMomentId);
      if (el && frames >= 3) {
        el.scrollIntoView?.({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
        return;
      }
      if (frames < 30) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [stuckMomentId, todayMode, momentCount]);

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

  // Close the inline "Fill in" box and drop its draft (text, photos and place).
  const resetInlineInsert = useCallback(() => {
    setInlineInsertTime(null);
    setInlineInsertText('');
    setInlineInsertPhotos([]);
    setInlineInsertLocation(null);
    setInlineInsertLocationFromPhoto(false);
    setInlineInsertLocationOpen(false);
  }, []);

  // Inline timeline insertion handler
  const handleInlineInsert = useCallback(async (timeStr: string) => {
    if (inlineInsertSubmitting || (!inlineInsertText.trim() && inlineInsertPhotos.length === 0)) return;
    setInlineInsertSubmitting(true);
    try {
      // If no emoji provided, classify mood from text
      const insertText = inlineInsertText.trim();
      const moodEmoji = insertText ? classifyMood(insertText).emoji : null;
      const { title: insertTitle, note: insertNote } = splitTitleNote(insertText);
      const result = await onAddMoment({
        text: joinTitleNote(insertTitle, insertNote),
        photos: inlineInsertPhotos,
        emoji: moodEmoji || undefined,
        ...(inlineInsertLocation ? { location: inlineInsertLocation } : {}),
      });
      if (result && result.id && onEditMoment) {
        const dateStr = format(selectedDate, 'yyyy-MM-dd');
        const startISO = new Date(`${dateStr}T${timeStr}:00`).toISOString();
        await Promise.resolve(onEditMoment(result.id, {
          timer_started_at: startISO,
          timer_ended_at: null,
          timer_seconds: null,
        } as Partial<Moment>));
      }
      resetInlineInsert();
    } finally {
      setInlineInsertSubmitting(false);
    }
  }, [inlineInsertSubmitting, inlineInsertText, inlineInsertPhotos, inlineInsertLocation, onAddMoment, onEditMoment, selectedDate, resetInlineInsert]);

  const handleSend = useCallback(async () => {
    if (isSubmitting || (!text.trim() && !selectedLocation && !selectedEmoji && selectedPhotos.length === 0 && selectedLinks.length === 0 && selectedTags.length === 0)) return;

    setIsSubmitting(true);
    try {
      const rawText = lightlyPolishRecapText(text);
      // Lines under the first are the note (they used to be flattened into the title).
      const finalText = momentTextFromComposer(text);

      // If user didn't pick an emoji, try to auto-classify from text (only when there's text)
      let chosenEmoji: string | undefined = selectedEmoji || undefined;
      if (!chosenEmoji && finalText) {
        const cls = classifyMood(finalText as string);
        if (cls.emoji) chosenEmoji = cls.emoji;
      }

      const finalTags = draftKeepsake ? [...allFinalTags, KEEPSAKE_TAG] : allFinalTags;
      const result = await onAddMoment({
        ...(draftKeepsake ? { id: draftKeepsake.id } : {}),
        text: finalText,
        emoji: chosenEmoji,
        photos: selectedPhotos,
        links: selectedLinks,
        location: selectedLocation || undefined,
        tags: finalTags.length > 0 ? finalTags : undefined,
      });
      keep.settle({ momentId: result ? result.id : undefined, dateStr: format(selectedDate, 'yyyy-MM-dd'), photos: selectedPhotos });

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
      setKeptPhoto(null);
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
  }, [isSubmitting, text, selectedEmoji, selectedLocation, selectedPhotos, selectedLinks, selectedTags, onAddMoment, inputStartTime, inputEndTime, selectedDate, onEditMoment, reminderConfig, addReminder, allFinalTags, draftKeepsake, keep.settle]);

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
                    const finalText = momentTextFromComposer(text);
                    const finalTags = draftKeepsake ? [...allFinalTags, KEEPSAKE_TAG] : allFinalTags;
                    const result = await onAddMoment({
                      ...(draftKeepsake ? { id: draftKeepsake.id } : {}),
                      text: finalText,
                      emoji: selectedEmoji || undefined,
                      photos: selectedPhotos,
                      links: selectedLinks,
                      location: selectedLocation || undefined,
                      tags: finalTags.length > 0 ? finalTags : undefined,
                    });
                    keep.settle({ momentId: result ? result.id : undefined, dateStr: format(selectedDate, 'yyyy-MM-dd'), photos: selectedPhotos });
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
                    setText(''); setSelectedEmoji(null); setSelectedLocation(null); setSelectedPhotos([]); setKeptPhoto(null); setSelectedLinks([]); setSelectedTags([]);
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

  // A photo taken on this day with GPS fills in the place, unless one is already chosen.
  // Same local EXIF read as the main composer; only the coordinates go to the reverse lookup.
  const prefillInlineInsertPlace = async (files: File[]) => {
    if (inlineInsertLocationRef.current) return;
    const { readPhotoExif, photoPrefill } = await import('@/lib/photoExif');
    const exifs = await Promise.all(files.map(f => readPhotoExif(f)));
    const fill = photoPrefill(exifs, { dateKey: format(selectedDate, 'yyyy-MM-dd'), hasTime: true, hasPlace: Boolean(inlineInsertLocationRef.current) });
    if (!fill.coords) return;
    const place = await placeForCoords(fill.coords).catch(() => null);
    if (!place || inlineInsertLocationRef.current) return; // the user picked a place meanwhile
    setInlineInsertLocation(place);
    setInlineInsertLocationFromPhoto(true);
  };

  const addInlineInsertFiles = (files: File[]) => {
    const validFiles = files.filter(f => validatePhotoFile(f));
    if (!validFiles.length || !canAddMorePhotos(inlineInsertPhotos.length, validFiles.length)) return;
    void prefillInlineInsertPlace(validFiles);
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

  const closeInlineInsert = resetInlineInsert;

  // Tapping elsewhere closes an EMPTY "Fill in" box. Once something is typed
  // or a photo is added it stays until sent or cancelled with ×, so a stray
  // tap never throws a draft away.
  const inlineInsertBoxRef = useRef<HTMLDivElement>(null);
  const inlineInsertEmpty = !inlineInsertText.trim() && inlineInsertPhotos.length === 0 && !inlineInsertLocation;
  useEffect(() => {
    if (inlineInsertTime === null || !inlineInsertEmpty) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target || inlineInsertBoxRef.current?.contains(target)) return;
      // Popovers and menus opened from the box render in portals.
      if (target.closest('[data-radix-popper-content-wrapper], [role="dialog"], [role="menu"], [role="listbox"]')) return;
      resetInlineInsert();
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [inlineInsertTime, inlineInsertEmpty, resetInlineInsert]);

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
    // Read EXIF from the original files: the uploaded copy is re-encoded later.
    void prefillComposerFromPhotos(validFiles);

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
    if (keep.busy) keep.cancel(); // the photo being cut out is going away
    setSelectedPhotos(prev => prev.filter((_, i) => i !== index));
  };

  const startEdit = (moment: Moment, focus: 'title' | 'notes' = 'title') => {
    const { subtitle, detail } = parseSubtitleDetail(moment.text);
    setEditingMoment(moment.id);
    setEditFocus(focus);
    setEditText(subtitle);
    setEditDetailText(detail ?? '');
    setEditEmoji(moment.emoji || null);
    setEditLocation(moment.location ? { ...moment.location, category: moment.location.category || 'other' } : null);
    setEditPhotos(uniquePhotoList(moment.photos || []));
    setEditTags(moment.tags || []);
    editMomentRef.current = moment;
    setEditTimeStart(moment.timer_started_at ? format(parseISO(moment.timer_started_at), 'HH:mm') : null);
    setEditTimeEnd(moment.timer_ended_at ? format(parseISO(moment.timer_ended_at), 'HH:mm') : '');
  };

  // Editing a moment with no time or place: a newly added photo's EXIF fills
  // the empty one (shown as the usual time / place chips, editable before Save).
  const prefillEditFromPhotos = async (files: File[]) => {
    const original = editMomentRef.current;
    if (!original) return;
    const { readPhotoExif, photoPrefill } = await import('@/lib/photoExif');
    const exifs = await Promise.all(files.map(f => readPhotoExif(f)));
    if (editMomentRef.current?.id !== original.id) return;
    const fill = photoPrefill(exifs, {
      dateKey: format(parseISO(original.date || original.createdAt), 'yyyy-MM-dd'),
      hasTime: editTimeStart !== null,
      hasPlace: editLocation !== null,
    });
    if (fill.time) setEditTimeStart(prev => prev ?? fill.time!);
    if (!fill.coords) return;
    const place = await placeForCoords(fill.coords).catch(() => null);
    if (place && editMomentRef.current?.id === original.id) setEditLocation(prev => prev ?? place);
  };

  const handleEditFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.currentTarget.files || []);
    // Clear before validation/read so rejected files and retries never stick.
    e.currentTarget.value = '';
    if (!files.length) return;
    const validFiles = files.filter(f => validatePhotoFile(f));
    if (!canAddMorePhotos(editPhotos.length, validFiles.length)) return;
    void prefillEditFromPhotos(validFiles);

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

  const removeEditPhoto = (index: number) => {
    setEditPhotos(prev => prev.filter((_, i) => i !== index));
  };

  const saveEdit = () => {
    if (editingMoment && onEditMoment) {
      const finalText = joinTitleNote(editText, editDetailText);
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
      } else if (original?.id === editingMoment && !original.timer_started_at && editTimeStart) {
        // A time prefilled from a photo's EXIF on a moment that had none.
        const span = buildTimerSpanISO(editTimeStart, editTimeEnd || editTimeStart, {
          fallbackDateStr: format(parseISO(original.date || original.createdAt), 'yyyy-MM-dd'),
        });
        if (span) {
          Object.assign(timeUpdate, editTimeEnd
            ? { timer_started_at: span.startISO, timer_ended_at: span.endISO, timer_seconds: span.seconds }
            : { timer_started_at: span.startISO });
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

  // The note line grows with what is written (long notes wrap, never scroll inside a tiny box).
  useLayoutEffect(() => {
    const el = editNoteRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [editDetailText, editingMoment]);

  // Opening the editor from a note puts the caret at the end of the note;
  // from anywhere else, at the end of the title.
  useEffect(() => {
    if (!editingMoment) return;
    const id = requestAnimationFrame(() => {
      const el = editFocus === 'notes' ? editNoteRef.current : editTextareaRef.current;
      if (!el) return;
      const pos = el.value.length;
      el.focus();
      el.setSelectionRange(pos, pos);
    });
    return () => cancelAnimationFrame(id);
  }, [editingMoment, editFocus]);

  useEffect(() => {
    if (todayMode === 'plan') return;

    const updateRecapInputDock = () => {
      if (dockMeasureBlocked()) return;
      // On a phone Recap is one column: measure the pane itself, not the padded
      // column inside it, so the dock lines up with the Tasks dock and the
      // Recap/Tasks pill beside it leaves the input room for its placeholder.
      const el = isMobile ? (recapContentRef.current ?? recapRightColRef.current) : (recapRightColRef.current ?? recapContentRef.current);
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
    const observe = isMobile ? (recapContentRef.current ?? recapRightColRef.current) : (recapRightColRef.current ?? recapContentRef.current);
    if (resizeObserver && observe) resizeObserver.observe(observe);

    const unsubscribe = subscribeDockMeasure(updateRecapInputDock);

    return () => {
      resizeObserver?.disconnect();
      unsubscribe();
    };
  }, [todayMode, isMobile]);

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
      {lightboxPhotos && (
        <PhotoLightbox
          photos={lightboxPhotos.photos}
          index={lightboxPhotos.index}
          kind={lightboxPhotos.kind}
          onIndexChange={(index) => setLightboxPhotos({ ...lightboxPhotos, index })}
          onClose={() => setLightboxPhotos(null)}
          closeLabel={lang === 'zh' ? '关闭' : 'Close'}
          action={lightboxPhotos.postcard ? {
            label: t('postcard.action'),
            onClick: () => { const req = lightboxPhotos.postcard!; setLightboxPhotos(null); setPostcardReq(req); },
          } : lightboxPhotos.momentId && onEditMoment && lightboxPhotos.photos.length > 1 && lightboxPhotos.index > 0 ? {
            // The first photo is the moment's main (big) print: this one moves to the front.
            label: t('recap.setMainPhoto'),
            testId: 'lightbox-set-main',
            onClick: () => {
              const next = photoToFront(lightboxPhotos.photos, lightboxPhotos.index);
              onEditMoment(lightboxPhotos.momentId!, { photos: next });
              setLightboxPhotos({ ...lightboxPhotos, photos: next, index: 0 });
            },
          } : undefined}
          note={lightboxPhotos.momentId && lightboxPhotos.photos.length > 1 && lightboxPhotos.index === 0 ? t('recap.mainPhoto') : undefined}
          className="z-[60]"
        />
      )}

      {postcardReq && (
        <Suspense fallback={null}>
          <PostcardSheet request={postcardReq} onClose={() => setPostcardReq(null)} />
        </Suspense>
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
        data-testid="composer-photo-input"
        onChange={handleFileChange}
        className="hidden"
      />
      {/* Date + painting — balanced split on phone (image leads, date breathes). */}
      <div className="shrink-0 overflow-hidden px-3 pb-1.5 pt-2 sm:px-6" data-testid="today-header">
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
              alt={headerImageAlt(headerImageSrc, artworkCandidates, HEADER_FALLBACKS, !!homepageImageUrl)}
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
                setHeaderImageSrc((current) => nextHeaderImageSrc(current, artworkCandidates, HEADER_FALLBACKS));
              }}
            />
            {shownArtwork && (
              <a
                href={shownArtwork.artworkUrl}
                target="_blank"
                rel="noreferrer"
                className="absolute bottom-1.5 left-1.5 max-w-[calc(100%-12px)] truncate rounded-full bg-background/78 px-2 py-1 text-caption2 font-medium text-foreground/75 backdrop-blur-md transition-colors hover:text-foreground sm:bottom-2 sm:left-2 sm:text-caption2"
                title={`${shownArtwork.title} — ${shownArtwork.artist}, ${shownArtwork.year}`}
              >
                {shownArtwork.title} · {shownArtwork.artist}
              </a>
            )}
          </div>

          {/* Right: date on top, Plan/Recap switch below. On phone it reads
              month, then the day numeral with weekday · year right under it, so
              the month never sits between the day and its weekday (owner). */}
          <div className="flex min-w-0 flex-1 flex-col gap-2 md:flex-row md:items-center md:justify-between md:gap-6 md:pl-2">
            <div className="flex min-h-full md:min-h-0 min-w-0 max-w-full flex-1 flex-col items-end justify-end gap-1 sm:flex-none sm:flex-row sm:items-center sm:gap-3 md:flex-initial">
              <span className="text-display font-bold leading-none tabular-nums sm:self-auto sm:leading-[inherit]">
                {format(today, 'd')}
              </span>
              <div className="contents min-w-0 max-w-full text-right sm:block sm:self-auto sm:border-l sm:border-border/55 sm:pl-3 sm:text-left">
                <span data-testid="today-month" className="order-first block max-w-full break-words text-title2 font-bold italic leading-tight text-primary sm:order-none">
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
        dueMarks={dueMarks}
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
        ref={measureRecapDock}
        className="today-dock-shift fixed recap-dock z-20 pointer-events-none"
        style={{
          left: recapInputDock.left,
          width: recapInputDock.width,
          bottom: 'calc(max(0.75rem, env(safe-area-inset-bottom)) + var(--today-switcher-h, 0px))',
        }}
      >
        {/* Page-colour backdrop behind the pill and the safe area: scrolled content fades out under it instead of colliding. */}
        <div
          aria-hidden
          data-testid="recap-dock-backdrop"
          className="recap-dock-backdrop pointer-events-none absolute inset-x-[-0.5rem] -top-8"
          style={{ bottom: 'calc(-1 * (max(0.75rem, env(safe-area-inset-bottom)) + var(--today-switcher-h, 0px)))' }}
        />
        <div className="pointer-events-auto relative">
        <Composer
          fade
          ruled={!isMobile}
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
          attachments={(selectedTags.length > 0 || autoDetectedTags.length > 0 || selectedPhotos.length > 0 || selectedLinks.length > 0 || isResolvingLink || selectedLocation || keep.pending || keep.busy || keep.note) ? (
            <div className="space-y-2 [&>*]:!px-0 [&>*]:!pt-0">
        {(selectedTags.length > 0 || autoDetectedTags.length > 0) && (
          <div className="flex gap-1.5  overflow-x-auto">
            {[...new Set([...autoDetectedTags, ...selectedTags])].map(tag => (
              <span key={tag} className="px-2 py-0.5 rounded-full text-xs font-medium bg-primary/15 text-primary flex items-center gap-1 whitespace-nowrap flex-shrink-0">
                <DoodleTagLabel tag={tag} className="text-caption2" />
                <button onClick={() => setSelectedTags(prev => prev.filter(t => t !== tag))} className="hover:text-destructive"><X size={10} /></button>
              </span>
            ))}
          </div>
        )}
          <KeepsakeStatus t={t} pendingKind={keep.pendingKind} busy={keep.busy} note={keep.note} onConfirm={keep.confirm} onCancel={keep.cancel} />
          {/* Photo previews */}
          {selectedPhotos.length > 0 && (
            <SortablePhotoStrip
              photos={selectedPhotos}
              onReorder={setSelectedPhotos}
              onRemove={removePhoto}
              size={keep.busy && selectedPhotos.length === 1 ? 'lg' : 'sm'}
              busyLabel={keep.busy && selectedPhotos.length === 1 ? t('recap.keepWorking') : undefined}
              className="px-2.5 pt-2.5"
            />
          )}
          {selectedPhotos.length === 1 && !keep.pending && cutOutAvailable() && (
            <div className="flex flex-wrap items-center gap-x-3 px-2.5 pt-1">
              {!draftKeepsake && !keep.busy && (
                <KeepsakeCutButton
                  label={t('recap.keep')}
                  hint={t('recap.keepHint')}
                  onCut={() => { const blob = dataUrlToBlob(selectedPhotos[0]); if (blob) keep.start(blob, selectedPhotos[0]); }}
                />
              )}
              {serverCutout && <KeepsakeAutoSwitch label={t('recap.keepAuto')} hint={t('recap.keepAutoHint')} checked={autoKeep} onChange={toggleAutoKeep} />}
            </div>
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
          {(selectedLocation || photoTime) && (
            <div className="flex flex-wrap gap-2 px-3 pt-2">
              {photoTime && (
                <div className="flex items-center gap-1 rounded-full bg-[hsl(var(--surface-inset))] pl-2.5 pr-1 text-footnote animate-fade-in" data-testid="photo-time-chip">
                  <Clock size={12} className="flex-shrink-0 text-muted-foreground" />
                  <span className="tabular-nums">{photoTime}</span>
                  <span className="flex-shrink-0 text-caption text-muted-foreground">{lang === 'zh' ? '· 照片' : '· photo'}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoTime(null);
                      setInputStartTime(format(new Date(), 'HH:mm'));
                      setInputEndTime(format(new Date(), 'HH:mm'));
                    }}
                    className="flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
                    aria-label={lang === 'zh' ? '改用现在的时间' : 'Use the current time'}
                  >
                    <X size={12} />
                  </button>
                </div>
              )}
              {selectedLocation && (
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
                    <span className="flex-shrink-0 text-caption text-muted-foreground">{lang === 'zh' ? '· 此处' : '· here'}</span>
                  )}
                  {locationFromPhoto && (
                    <span className="flex-shrink-0 text-caption text-muted-foreground">{lang === 'zh' ? '· 照片' : '· photo'}</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => { autoLocDismissedRef.current = true; setLocationAutoFilled(false); setLocationFromPhoto(false); setSelectedLocation(null); }}
                  className="flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
                  aria-label={lang === 'zh' ? '去掉地点' : 'Remove place'}
                >
                  <X size={12} />
                </button>
              </div>
              )}
            </div>
          )}

            </div>
          ) : undefined}
          onSendLongPress={() => setRecapMenuOpen(true)}
          leading={
            <ComposerPlusButton
              open={recapMenuOpen}
              onClick={() => setRecapMenuOpen(!recapMenuOpen)}
              active={Boolean(selectedLocation || reminderConfig.enabled)}
              label={lang === 'zh' ? '添加' : 'Add'}
            />
          }
          above={recapMenuOpen ? (
            <RecapOptionRow
              onPhotoClick={handlePhotoClick}
              photoCount={selectedPhotos.length}
              onPlaceClick={() => setLocationOpen(true)}
              placeName={selectedLocation?.name}
              onAddLink={addLinkPreview}
              linkCount={selectedLinks.length}
              reminderConfig={reminderConfig}
              onReminderChange={setReminderConfig}
              onClose={() => setRecapMenuOpen(false)}
            />
          ) : undefined}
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
            onSelect={(loc) => { setSelectedLocation(loc); setLocationAutoFilled(false); setLocationFromPhoto(false); setLocationOpen(false); }}
            onClose={() => setLocationOpen(false)}
          />
        )}
        </div>
      </div>}

      {/* Moments list */}
      {/* Unified iOS-style timeline: merge completed todos + moments */}
      <div ref={recapContentRef} data-today-pane className="recap-paper mt-1 min-w-0 w-full flex-1 overflow-x-hidden overflow-y-auto px-2 pb-[calc(max(10rem,var(--recap-dock-h,0px)+4rem)+env(safe-area-inset-bottom))] sm:px-5 lg:px-6">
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

        {/* A margin note: draw lots for what to eat. Today only; it opens a card, not a page. */}
        {isSelectedToday && onOpenFood && (
          <button
            type="button"
            data-testid="recap-food-entry"
            onClick={onOpenFood}
            className="-ml-1 mb-1 inline-flex min-h-11 items-center gap-2 px-1 font-handwriting text-subhead text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
          >
            <DoodleRiceBall size={24} />
            <span>{t('upcoming.food')}</span>
          </button>
        )}

        {/* Unified timeline */}
        {(() => {
          // Build Life Rhythm segments
          type RhythmSegment = { tag: string; color: string; icon: string; durationMin: number; startMin: number; endMin: number };
          const rhythmSegments: RhythmSegment[] = [];
          const distributionItems: DistributionItem[] = [];
          
          for (const item of timelineItems) {
            if (item.isPlanOutline) continue; // Skip plan outlines from rhythm
            const title = item.type === 'todo' ? item.data.title : item.type === 'imported' ? item.data.title : (parseSubtitleDetail(item.data.text).subtitle || '');
            const tags = item.type === 'todo' ? item.data.tags : item.type === 'imported' ? undefined : withoutKeepsakeTag(item.data.tags);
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
            // Written straight on the Recap paper: one handwritten line and two ink actions,
            // no card, shadow or arrow. Both actions reuse the composer's own photo picker
            // and the voice sheet (it files into the selected day); a past day reads "fill in".
            const zh = lang === 'zh';
            const emptyLine = isSelectedToday ? (zh ? '今天的回看' : 'Recap my day') : (zh ? '补记这一天' : 'Fill in this day');
            const photoLabel = isSelectedToday ? (zh ? '加今天的照片' : "Add today's photos") : (zh ? '加这天的照片' : 'Add photos from this day');
            const voiceLabel = isSelectedToday ? (zh ? '说说今天' : 'Tell me about today') : (zh ? '说说这一天' : 'Tell me about this day');
            const tellMore = () => {
              if (onOpenVoiceSheet) onOpenVoiceSheet();
              else textareaRef.current?.focus();
            };
            const actionClass = 'inline-flex min-h-11 items-center gap-1.5 px-1 font-handwriting text-subhead text-foreground/80 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 rounded-full';
            return (
              <div data-testid="recap-empty" className="flex min-h-[42vh] flex-col items-center justify-center gap-4 px-4 text-center">
                <p data-testid="recap-empty-line" className="font-handwriting text-title3 font-normal text-foreground/85">
                  <span className="relative inline-block pb-1">
                    {emptyLine}
                    <DoodleUnderline className="doodle-underline-once" />
                  </span>
                </p>
                {isSelectedToday && hasYesterdayMoments && (
                  <p className="-mt-1 text-footnote leading-6 text-muted-foreground/70">{buildYesterdayNudge(lang)}</p>
                )}
                <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
                  <button type="button" data-testid="recap-empty-photos" onClick={handlePhotoClick} className={actionClass}>
                    <DoodlePhotoFrame size={20} />
                    <span className="whitespace-nowrap leading-none">{photoLabel}</span>
                  </button>
                  <button type="button" data-testid="recap-empty-voice" onClick={tellMore} className={actionClass}>
                    <DoodleSpeechBubble size={22} />
                    <span className="whitespace-nowrap leading-none">{voiceLabel}</span>
                  </button>
                </div>
              </div>
            );
          }

              // Calculate evidence summary stats
              // "Focused" (timer time) comes from the shared helper, so Plan, Recap and Profile agree.
              const totalActiveMin = focusedMinutes(allTodos ?? [], allMoments ?? [], selectedDateStr);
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
                    const tags = item.type === 'todo' ? item.data.tags : item.type === 'imported' ? undefined : withoutKeepsakeTag(item.data.tags);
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
              const dayChart = bucketDayDistribution(distributionItems, {
                wakeMin: WAKE_HOUR * 60 + WAKE_MINUTE,
                bedMin: BEDTIME_HOUR * 60 + BEDTIME_MINUTE,
              });
              // No recorded minutes -> no chart, so no orphaned heading either.
              const dayChartShown = dayChart.buckets.some(bk => bk.totalMin > 0);

              return (
            <>
               {/* ─── Today Summary (compact) ─── */}
               <div className="relative mb-2 pb-2 border-b border-transparent">
                 <DoodleDivider edge="bottom" className="text-border/30" seed={3} />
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
              {(() => {
                if (!dayChartShown) return null;
                return (
                  <div data-testid="recap-distribution" className="relative mb-3 border-b border-transparent px-1 pb-3">
                    <DoodleDivider edge="bottom" className="text-border/30" seed={4} />
                    {/* The date is in the hero above; the summary doesn't repeat it. */}
                    <p className="text-subhead font-semibold text-foreground/75">{lang === 'zh' ? '今天怎么过的' : 'Your day'}</p>
                    <DayDistributionChart distribution={dayChart} />
                  </div>
                );
              })()}

            {/* Life Stream: flowing vertical line with dots, threads, phase labels */}
            {(() => {
              type TaggedItem = typeof timelineItems[0] & { tag: string; dotColor: string; sticker: RecapStickerKind; title: string };
              const tagged: TaggedItem[] = timelineItems.map(item => {
                const title = item.type === 'todo' ? item.data.title : item.type === 'imported' ? item.data.title : (parseSubtitleDetail(item.data.text).subtitle || '');
                const tags = item.type === 'todo' ? item.data.tags : item.type === 'imported' ? undefined : withoutKeepsakeTag(item.data.tags);
                const tag = tags?.[0]?.toLowerCase() || autoClassifyTag(title) || '';
                const workType = item.type === 'todo'
                  ? getWorkType({ entity: 'todo', id: item.data.id, title, tags })
                  : item.type === 'moment'
                    ? getWorkType({ entity: 'moment', id: item.data.id, text: title, tags })
                    : undefined;
                const workTypeFallback = workType ? WORK_TYPE_META[workType]?.color : undefined;
                const fallback = workTypeFallback || (item.type === 'todo' ? 'hsl(var(--primary))' : item.type === 'imported' ? 'hsl(var(--accent))' : '#D5AE4C');
                const dotColor = getActivityAccentColor({ title, tags, isDarkMode }) || fallback;
                const sticker = pickRecapSticker({
                  title,
                  tags,
                  workType,
                  emoji: item.type === 'moment' ? item.data.emoji || undefined : item.type === 'imported' ? '📅' : undefined,
                });
                return { ...item, tag, dotColor, sticker, title };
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

              // Back-to-back entries with the same name show as one row (first start to
              // last end); the segments, each with its own edit affordance, open under it.
              // Adjacency is judged over the whole list, since untagged items never share a thread.
              const mergeMembers = new Map<TaggedItem, TaggedItem[]>();
              const streamItems: TaggedItem[] = groupConsecutiveSameTitle(tagged, {
                title: it => it.title,
                kind: it => it.type,
                canMerge: it => !it.isPlanOutline && it.type !== 'imported',
              }).map(group => {
                if (group.length < 2) return group[0];
                const lastEnd = Math.max(...group.map(g => (g.endTime ?? g.time).getTime()));
                const rep: TaggedItem = { ...group[0], endTime: new Date(lastEnd) };
                mergeMembers.set(rep, group);
                return rep;
              });

              for (const item of streamItems) {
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
                threads.push({ tag: item.tag, color: item.dotColor, items: [item], startTime: item.time, endTime: itemEnd });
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
              const phaseLabels = {
                morning: t('recap.morning'),
                midday: lang === 'zh' ? '午间' : 'Midday',
                afternoon: t('recap.afternoon'),
                evening: t('recap.evening'),
                night: t('recap.night'),
              } as const;
              const getPhaseLabel = (hour: number): string => phaseLabels[phaseForHour(hour)];
              let lastPhase = '';
              // Journal-page accents are budgeted per day: tape on the first photo cards only.
              let tapeUsed = 0;
              // Phone (layout C): prints alternate sides down the whole day, not per section.
              let cascadePhotos = 0;

              const gapFor = (idx: number) => {
                const th = threads[idx];
                const prevThread = idx > 0 ? threads[idx - 1] : null;
                const gapMinutes = prevThread ? Math.round((th.startTime.getTime() - prevThread.endTime.getTime()) / 60000) : 0;
                const midpointTime = prevThread && gapMinutes > 10
                  ? new Date(prevThread.endTime.getTime() + (th.startTime.getTime() - prevThread.endTime.getTime()) / 2)
                  : null;
                const gapLabel = gapMinutes >= 60
                  ? `${Math.floor(gapMinutes / 60)}h${gapMinutes % 60 > 0 ? ` ${gapMinutes % 60}m` : ''}`
                  : `${gapMinutes}m`;
                return { gapMinutes, midpointStr: midpointTime ? format(midpointTime, 'HH:mm') : null, gapLabel };
              };
              const renderInsert = (midpointStr: string, gapMinutes: number, gapLabel: string) => (
                <Fragment key={`insert-${midpointStr}`}>
{inlineInsertTime === midpointStr ? (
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
                                attachments={inlineInsertPhotos.length > 0 || inlineInsertLocation ? (
                                  <div className="space-y-2 [&>*]:!px-0 [&>*]:!pt-0">
                                    {inlineInsertPhotos.length > 0 && (
                                      <SortablePhotoStrip
                                        photos={inlineInsertPhotos}
                                        onReorder={setInlineInsertPhotos}
                                        onRemove={(index) => setInlineInsertPhotos(prev => prev.filter((_, i) => i !== index))}
                                        className="px-2.5 pt-2.5"
                                      />
                                    )}
                                    {inlineInsertLocation && (
                                      <div className="flex min-w-0">
                                        <div data-testid="inline-insert-place" className="flex h-7 min-w-0 max-w-full items-center gap-1 rounded-full bg-[hsl(var(--surface-inset))] pl-2.5 pr-1 text-footnote animate-fade-in">
                                          <PlaceChipPicker
                                            testId="inline-insert-place-picker"
                                            current={inlineInsertLocation}
                                            options={placeOptions}
                                            lang={lang}
                                            onSelect={(loc) => { setInlineInsertLocation(loc); setInlineInsertLocationFromPhoto(false); }}
                                            onClear={() => { setInlineInsertLocation(null); setInlineInsertLocationFromPhoto(false); }}
                                            onSearchNew={() => setInlineInsertLocationOpen(true)}
                                          >
                                            <button type="button" data-testid="inline-insert-place-chip" className="flex min-w-0 flex-1 items-center gap-1.5 py-1" title={lang === 'zh' ? '换个地点' : 'Change place'}>
                                              <MapPin size={12} className="flex-shrink-0 text-primary/80" />
                                              <span className="max-w-[50vw] truncate sm:max-w-[8rem] lg:max-w-[5rem]">{inlineInsertLocation.name}</span>
                                              {inlineInsertLocationFromPhoto && (
                                                <span className="flex-shrink-0 text-caption text-muted-foreground">{lang === 'zh' ? '· 照片' : '· photo'}</span>
                                              )}
                                            </button>
                                          </PlaceChipPicker>
                                          <button
                                            type="button"
                                            onClick={() => { setInlineInsertLocation(null); setInlineInsertLocationFromPhoto(false); }}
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
                                trailing={
                                  <>
                                    <ComposerIconButton
                                      testId="inline-insert-photo"
                                      onClick={() => inlineInsertFileRef.current?.click()}
                                      active={inlineInsertPhotos.length > 0}
                                      ariaLabel={lang === 'zh' ? '添加照片' : 'Add photo'}
                                      className="h-11 w-11 lg:h-7 lg:w-7"
                                    >
                                      <Camera size={18} />
                                    </ComposerIconButton>
                                    <ComposerIconButton
                                      testId="inline-insert-place-button"
                                      onClick={() => setInlineInsertLocationOpen(true)}
                                      active={!!inlineInsertLocation}
                                      ariaLabel={lang === 'zh' ? '地点' : 'Place'}
                                      className="h-11 w-11 lg:h-7 lg:w-7"
                                    >
                                      <MapPin size={18} />
                                    </ComposerIconButton>
                                    <ComposerIconButton onClick={closeInlineInsert} ariaLabel={lang === 'zh' ? '取消' : 'Cancel'} className="h-11 w-11 lg:h-7 lg:w-7">
                                      <X size={18} />
                                    </ComposerIconButton>
                                  </>
                                }
                              />
                              {inlineInsertLocationOpen && (
                                <LocationPopover
                                  presentation="sheet"
                                  mapCenter={inlineInsertLocation}
                                  onSelect={(loc) => { setInlineInsertLocation(loc); setInlineInsertLocationFromPhoto(false); setInlineInsertLocationOpen(false); }}
                                  onClose={() => setInlineInsertLocationOpen(false)}
                                />
                              )}
                              </div>
                            </div>
                          ) : (
                            <div className="group/insert flex items-stretch gap-0">
                              <div className={STREAM_TIME_RAIL} />
                              <div className="w-[12px] flex-shrink-0 sm:w-5" />
                              <div className="flex-1 pl-2 pr-1">
                                <button
                                  onClick={() => { resetInlineInsert(); setInlineInsertTime(midpointStr); }}
                                  data-testid="recap-fill-in"
                                  className="w-full py-2 flex items-center gap-2 opacity-0 group-hover/insert:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity duration-200"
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
                          )}
                </Fragment>
              );

              // Wide pages: small sections (one or two entries) share a row of columns.
              const sectionStarts: number[] = [];
              const sectionCounts: number[] = [];
              {
                let seen = '';
                threads.forEach((th, gi) => {
                  const ph = getPhaseLabel(th.startTime.getHours());
                  if (ph !== seen) { seen = ph; sectionStarts.push(gi); sectionCounts.push(0); }
                  sectionCounts[sectionCounts.length - 1] += th.items.length;
                });
              }
              const sectionGroups = planSectionGroups(sectionCounts);
              const packedStarts = new Set(sectionGroups.filter(g => g.packed).flatMap(g => g.sections.map(si => sectionStarts[si])));
              const COLUMNS_CLASS: Record<number, string> = { 2: 'lg:grid-cols-2', 3: 'lg:grid-cols-3' };
              const groupSections = (nodes: React.ReactNode[]) => sectionGroups.map(g => (g.packed ? (
                <div key={`cols-${g.sections[0]}`} data-testid="recap-section-row" className={cn('lg:grid lg:items-start lg:gap-x-6', COLUMNS_CLASS[g.sections.length])}>
                  {g.sections.map(si => nodes[sectionStarts[si]])}
                </div>
              ) : g.sections.map(si => nodes[sectionStarts[si]])));

              return (
                <div data-testid="recap-stream" className="relative mx-auto min-w-0 w-full max-w-2xl overflow-x-clip px-0 sm:px-2 lg:max-w-4xl">
                  {groupSections(threads.map((thread, gi) => {
                    const firstHour = thread.startTime.getHours();
                    const phase = getPhaseLabel(firstHour);
                    const showPhase = phase !== lastPhase;
                    if (showPhase) lastPhase = phase;
                    const { gapMinutes, midpointStr, gapLabel } = gapFor(gi);
                    if (!showPhase) return null;
                    const colMode = packedStarts.has(gi);

                    return (
                      <div key={gi} className="min-w-0">
                        {/* Gap before a new section: an invitation to fill it in */}
                        {showPhase && midpointStr && gapMinutes > 10 && renderInsert(midpointStr, gapMinutes, gapLabel)}

                        {/* Phase label — TimelineView section header style */}
                        {showPhase && (
                          <div className={cn('relative z-10 flex items-center pb-2 pl-0.5 pr-2 sm:pr-3', gi === 0 ? 'pt-1' : 'pt-4')}>
                            {/* Flush left under the time column, straight on the dot paper (no backing patch). */}
                            <span className="flex items-center gap-2 pr-2">
                              <span aria-hidden="true" className="flex w-[18px] flex-shrink-0 items-center justify-center text-muted-foreground/70">
                                <DoodlePhaseIcon phase={phaseForHour(firstHour)} />
                              </span>
                              <span data-testid="recap-phase" className="relative font-handwriting text-title3 text-foreground/80">
                                {phase}
                                {/* A short pen stroke, not a rule across the page. */}
                                <DoodleUnderline animate={false} variant={2} strokeWidth={2} color="hsl(var(--foreground) / 0.4)" className="!-bottom-1.5" />
                              </span>
                            </span>
                          </div>
                        )}

                        {/* Items: highlights become paper cards, the small rest folds into one line */}
                        {showPhase && (() => {
                          const sectionIdx: number[] = [];
                          for (let k = gi; k < threads.length && (k === gi || getPhaseLabel(threads[k].startTime.getHours()) === phase); k++) sectionIdx.push(k);
                          const sectionItems = sectionIdx.flatMap(k => threads[k].items);
                          const insertFor = new Map<TaggedItem, React.ReactNode>();
                          for (const k of sectionIdx.slice(1)) {
                            const g = gapFor(k);
                            if (g.midpointStr && g.gapMinutes >= 60) insertFor.set(threads[k].items[0], renderInsert(g.midpointStr, g.gapMinutes, g.gapLabel));
                          }
                          const itemId = (it: TaggedItem) => (it.data as { id: string }).id;
                          const toLayoutInput = (it: TaggedItem): RecapLayoutInput => {
                            const id = itemId(it);
                            const spanMin = it.endTime ? Math.round((it.endTime.getTime() - it.time.getTime()) / 60000) : 0;
                            if (it.type === 'todo') {
                              const td = it.data;
                              const timed = Math.floor((td.timer_seconds || 0) / 60);
                              return { id, textLength: td.title.length + (td.note?.length ?? 0), photoCount: 0, durationMin: it.isPlanOutline ? 0 : Math.max(timed, spanMin), hasNote: !!td.note?.trim() || (td.progress > 0 && td.progress < 100), pinned: editingTodoId === td.id || expandedStreamIds.has(td.id) || mergeMembers.has(it) };
                            }
                            if (it.type === 'imported') {
                              const ev = it.data;
                              const timed = Math.floor((ev.timer_seconds || 0) / 60);
                              return { id, textLength: ev.title.length, photoCount: 0, durationMin: Math.max(timed, spanMin), hasNote: false, pinned: editingImportedEventId === ev.id };
                            }
                            const mo = it.data;
                            return {
                              id,
                              textLength: parseSubtitleDetail(mo.text).subtitle.length + (parseSubtitleDetail(mo.text).detail?.length ?? 0),
                              photoCount: mo.photos.length,
                              durationMin: Math.max(Math.floor((mo.timer_seconds || 0) / 60), spanMin),
                              hasNote: !!parseSubtitleDetail(mo.text).detail?.trim(),
                              hasLinks: !!mo.links?.length,
                              pinned: !!mo.isSpecial || isDishSticker(it.sticker) || freshMomentIds.has(mo.id) || editingMoment === mo.id || mergeMembers.has(it),
                            };
                          };
                          const blocks = planRecapBlocks(sectionItems.map(toLayoutInput), liftedMiniIds);
                          const hasMedia = (it: TaggedItem) => it.type === 'moment' && it.data.photos.length > 0 && editingMoment !== it.data.id;
                          const blockInput = blocks.map(block => {
                            if (block.kind === 'mini') return { photo: false, short: true };
                            const it = sectionItems[block.index];
                            const li = toLayoutInput(it);
                            const merged = mergeMembers.has(it);
                            const editingNow = (it.type === 'todo' && (editingTodoId === it.data.id || expandedStreamIds.has(it.data.id)))
                              || (it.type === 'imported' && editingImportedEventId === it.data.id)
                              || (it.type === 'moment' && (editingMoment === it.data.id));
                            return {
                              photo: hasMedia(it) && !merged,
                              short: !hasMedia(it) && (li.textLength ?? 0) < SHORT_NOTE_CHARS && !li.hasNote && !li.hasLinks,
                              solo: merged || editingNow || (it.type === 'moment' && isDishSticker(it.sticker)),
                            };
                          });
                          const rows = planRecapRows(blockInput);
                          const rowSideOf = new Map<number, 'left' | 'right'>();
                          for (const row of rows) row.cells.forEach((bi, ci) => {
                            // Two prints in one row lean to opposite sides, so the page zigzags.
                            const flip = row.kind === 'duo' && ci === 1;
                            rowSideOf.set(bi, flip ? (row.side === 'left' ? 'right' : 'left') : row.side);
                          });
                          // Phone: two neighbouring cards share one row in two columns (a print stacks over
                          // its caption there), so no card sits alone beside an empty half of the page.
                          // Phone, layout C: one entry per line; prints alternate sides and tuck under the print before.
                          const cascade = planCascade(blocks.map((block, bi) => {
                            if (!blockInput[bi].photo || block.kind !== 'card') return 'none';
                            const it = sectionItems[block.index];
                            return it.type === 'moment' && it.data.photos.length > 1 ? 'stack' : 'single';
                          }), cascadePhotos);
                          if (isMobile) cascadePhotos = cascade.photos;
                          const cascadeOf = (bi: number): CascadeCell => cascade.cells[bi];
                          const isTwoUp = (row: (typeof rows)[number]) => isMobile && row.cells.length === 2
                            && row.cells.every(bi => blocks[bi].kind === 'card' && !blockInput[bi].solo && !blockInput[bi].photo);
                          const twoUpBlocks = new Set(rows.filter(isTwoUp).flatMap(row => row.cells));
                          const cardMeta = new Map<TaggedItem, { tape: boolean; side: 'left' | 'right'; media: boolean; stack: boolean; collage: boolean }>();
                          for (const block of blocks) {
                            if (block.kind !== 'card') continue;
                            const it = sectionItems[block.index];
                            const media = hasMedia(it) && !mergeMembers.has(it);
                            const tape = media && tapeUsed < MAX_TAPE_STRIPS;
                            if (tape) tapeUsed += 1;
                            const bi = blocks.indexOf(block);
                            cardMeta.set(it, { tape, side: (isMobile ? cascadeOf(bi).side : null) ?? rowSideOf.get(bi) ?? 'left', media, stack: media && twoUpBlocks.has(bi), collage: media && isMobile });
                          }
                          const renderSegment = (item: TaggedItem, ii: number) => {
                          const meta = cardMeta.get(item);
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
                                journal={isMobile}
                                key={`todo-${todo.id}${isPlanOutline ? '-plan' : ''}`}
                                entryId={todo.id}
                                textLength={todo.title.length + (todo.note?.length ?? 0)}
                                editing={editingTodoId === todo.id}
                                fullWidth={editingTodoId === todo.id || expandedStreamIds.has(todo.id)}
                                timeStr={timeStr}
                                color={item.dotColor}
                                isPlanOutline={isPlanOutline}
                                isLast={isLastItem}
                                // The sticker and the status marks sit by the time, so the title gets the card's full width.
                                sticker={item.sticker}
                                headerExtra={isPlanOutline ? (
                                  <span data-testid="recap-todo-status" className="inline-flex items-center text-caption2 font-medium text-muted-foreground/60 bg-foreground/[0.04] px-1.5 py-0.5 rounded-full">
                                    {t('recap.missed')}
                                  </span>
                                ) : todo.is_completed ? (
                                  <span data-testid="recap-todo-status" className="inline-flex items-center gap-0.5 text-caption2 font-medium text-primary/70 bg-primary/8 px-1.5 py-0.5 rounded-full">
                                    <RecapDoneMark />
                                  </span>
                                ) : isSavedSession ? (
                                  <span data-testid="recap-todo-status" className="inline-flex items-center gap-0.5 text-caption2 font-medium text-primary/70 bg-primary/8 px-1.5 py-0.5 rounded-full">
                                    <Timer size={8} strokeWidth={2.2} /> <span className="hidden sm:inline">saved</span>
                                  </span>
                                ) : undefined}
                              >
                                <div className="group/card relative">
                                  <div className={cn("flex min-w-0 items-start gap-2", isPlanOutline && "opacity-50")}>
                                    {editingTodoId === todo.id && !isPlanOutline ? (
                                      // The one task editor: title and (when there is none yet) the note,
                                      // saved together when focus leaves both.
                                      <div
                                        className="min-w-0 flex-1"
                                        onBlur={(e) => {
                                          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                                          const nextTitle = editingTodoTitle.trim();
                                          const patch: { title?: string; note?: string } = {};
                                          if (nextTitle && nextTitle !== todo.title) patch.title = nextTitle;
                                          if (!todo.note && editingTodoNote.trim()) patch.note = editingTodoNote.trim();
                                          if (patch.title || patch.note) onUpdateTodo?.(todo.id, patch);
                                          setEditingTodoId(null);
                                        }}
                                      >
                                        <input
                                          autoFocus
                                          value={editingTodoTitle}
                                          onChange={e => setEditingTodoTitle(e.target.value)}
                                          onKeyDown={e => {
                                            if (e.key === 'Enter' && !isImeEnter(e.nativeEvent) && editingTodoTitle.trim()) {
                                              (e.currentTarget as HTMLInputElement).blur();
                                            }
                                            if (e.key === 'Escape') { setEditingTodoNote(''); setEditingTodoId(null); }
                                          }}
                                          className="w-full min-w-0 bg-transparent font-serif font-medium focus:outline-none border-b border-primary/30"
                                          style={{ fontSize: '16px' }}
                                        />
                                        {!todo.note && (
                                          <textarea
                                            data-testid="recap-todo-note-input"
                                            value={editingTodoNote}
                                            onChange={e => setEditingTodoNote(e.target.value)}
                                            onKeyDown={e => { if (e.key === 'Escape') { setEditingTodoNote(''); setEditingTodoId(null); } }}
                                            rows={2}
                                            placeholder={lang === 'zh' ? '写点什么…' : 'Write a note…'}
                                            className="mt-1.5 block w-full resize-none border-0 bg-transparent p-0 font-handwriting leading-relaxed text-foreground/85 placeholder:text-muted-foreground/55 focus:outline-none"
                                            style={{ fontSize: '16px' }}
                                          />
                                        )}
                                      </div>
                                    ) : (
                                      <span
                                        data-recap-title
                                        className={cn(
                                          "min-w-0 flex-1 break-words whitespace-normal cursor-pointer font-serif text-subhead font-medium leading-[1.4] tracking-[-0.006em] transition-colors sm:text-body sm:font-semibold",
                                          isPlanOutline ? "text-muted-foreground" : "text-foreground hover:text-primary/80",
                                          !isPlanOutline && todo.is_completed && "text-foreground/80"
                                        )}
                                        onClick={() => { if (!isPlanOutline) { setEditingTodoId(todo.id); setEditingTodoTitle(todo.title); setEditingTodoNote(''); } }}
                                      >{todo.title}</span>
                                    )}
                                  </div>
                                  {hasProgress && (
                                    <div className="mt-1.5 flex items-center gap-1.5">
                                      <div className="relative h-1.5 w-16">
                                        <DoodleBar pct={todo.progress ?? 0} thickness={6} color="hsl(var(--primary) / 0.5)" trackColor="hsl(var(--muted))" seed={todo.id.charCodeAt(0) || 1} />
                                      </div>
                                      <span className="text-caption text-muted-foreground/60">{todo.progress}%</span>
                                    </div>
                                  )}
                                  {/* Meta row: duration. Notes are added in the task's one editor (tap the title). */}
                                  <div data-testid="recap-meta-row" className="flex items-center gap-x-2 gap-y-1 mt-1 flex-wrap">
                                    {!isPlanOutline && hasTime && durationMin > 0 && (
                                      <span className="text-footnote font-normal tabular-nums text-muted-foreground/65 sm:text-footnote">
                                        <DoodleEmoji emoji="⏱" className="mr-1" />{todoDurLabel}
                                      </span>
                                    )}
                                    {editingTodoId === todo.id && hasTime && durationMin > 0 && (
                                      <span className="tabular-nums text-footnote text-muted-foreground/45 sm:text-footnote">
                                        {format(parseISO(todo.timer_started_at!), 'HH:mm')} → {format(parseISO(todo.timer_ended_at!), 'HH:mm')}
                                      </span>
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
                                journal={isMobile}
                                key={`imported-${event.id}`}
                                entryId={event.id}
                                textLength={event.title.length}
                                editing={editingImportedEventId === event.id}
                                timeStr={timeStr}
                                color={item.dotColor}
                                sticker={item.sticker}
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
                                        data-recap-title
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
                                        <DoodleEmoji emoji="⏱" className="mr-1" />{durationLabel}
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
                          const keepsakeInfo = moment.photos.length > 0 ? keepsakePostmarkFor(moment, lang, formatDate) : null;
                          // The print's handwritten caption already names the place: don't repeat it in the text.
                          const printCaption = meta?.media && !keepsakeInfo ? placeCaptionFor(moment.location, lang) : undefined;
                          const hasTimer = moment.timer_started_at && moment.timer_ended_at;
                          const durationSec = moment.timer_seconds || 0;
                          const durationMin = Math.floor(durationSec / 60);
                          const momentDurLabel = durationMin >= 60
                            ? `${Math.floor(durationMin / 60)}h${durationMin % 60 > 0 ? `${durationMin % 60}m` : ''}`
                            : `${durationMin}m`;

                          return (
                            <StreamNode
                              journal={isMobile}
                              key={`moment-${moment.id}`}
                              entryId={moment.id}
                              textLength={subtitle.length + (detail?.length ?? 0)}
                              editing={editingMoment === moment.id}
                              fullWidth={editingMoment === moment.id}
                              tape={meta?.tape}
                              media={meta?.media ? (
                                <RecapPhotoCollage
                                  className="w-full"
                                  fill={isMobile}
                                  photos={moment.photos}
                                  // Long-press one print onto another to swap them; saved as one moments update.
                                  onReorder={!keepsakeInfo && onEditMoment ? (next) => onEditMoment(moment.id, { photos: next }) : undefined}
                                  alt={keepsakeInfo ? `${t('recap.keepAlt')}: ${[subtitle, keepsakeInfo.place, keepsakeInfo.date].filter(Boolean).join(', ')}` : `${subtitle || moment.emoji || 'Photo'} ${timeStr}`}
                                  onOpen={(i) => setLightboxPhotos({
                                    photos: moment.photos,
                                    index: i,
                                    kind: keepsakeInfo ? 'sticker' : 'photo',
                                    momentId: keepsakeInfo ? undefined : moment.id,
                                    postcard: moment.photos.length === 1
                                      ? { id: moment.id, photoSrc: moment.photos[0], isCutout: !!keepsakeInfo, ...postcardTextFor(moment, subtitle, lang, formatDate) }
                                      : undefined,
                                  })}
                                  kind={keepsakeInfo ? 'sticker' : 'photo'}
                                  postmark={keepsakeInfo ?? undefined}
                                  caption={printCaption}
                                />
                              ) : undefined}
                              mediaSide={meta?.side}
                              mediaBelow
                              // Phone: a photo always sits under its words and spans the column, so a short
                              // line never leaves an empty strip beside a half-width print (owner).
                              mediaStack={moment.photos.length > 1 || !!meta?.stack || (isMobile && !keepsakeInfo)}
                              collage={!!meta?.collage}
                              written={moment.links && moment.links.length > 0 ? false : undefined}
                              fresh={freshMomentIds.has(moment.id)}
                              stuck={moment.id === stuckMomentId}
                              // The sticker by the time still opens the full edit card, as the doodle did.
                              sticker={item.sticker}
                              stickerLabel={`${t('recap.editMoment')} · ${parseSubtitleDetail(moment.text).subtitle || timeStr}`}
                              onStickerClick={() => startEdit(moment)}
                              timeStr={timeStr}
                              color={item.dotColor}
                            >
                              {editingMoment === moment.id ? (
                                /* ── Inline edit mode ── */
                                /* ── Edit = the same composer used to write it ── */
                                <div ref={editRef} data-edit-popover="true">
                                  <Composer
                                    value={editText}
                                    onChange={setEditTitleText}
                                    onSubmit={saveEdit}
                                    canSubmit
                                    sendLabel={lang === 'zh' ? '保存' : 'Save'}
                                    sendIcon={<Check size={18} strokeWidth={2.6} />}
                                    autoFocus
                                    textareaRef={editTextareaRef}
                                    testId="moment-edit-text"
                                    ariaLabel={lang === 'zh' ? '编辑记录' : 'Edit moment'}
                                    placeholder={t('today.placeholder')}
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
                                    below={(
                                      <div className="space-y-2">
                                        {/* The note, always visible under the title: the same quiet "Write a note…" line as a task's editor. */}
                                        <textarea
                                          ref={editNoteRef}
                                          data-testid="moment-edit-note"
                                          value={editDetailText ?? ''}
                                          onChange={e => setEditDetailText(e.target.value)}
                                          onKeyDown={e => {
                                            if (e.key === 'Escape') { e.preventDefault(); setEditingMoment(null); }
                                            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); saveEdit(); }
                                          }}
                                          rows={1}
                                          aria-label={lang === 'zh' ? '备注' : 'Note'}
                                          placeholder={t('recap.notePlaceholder')}
                                          className="block w-full resize-none overflow-hidden break-words border-0 bg-transparent p-0 font-handwriting leading-relaxed text-foreground/85 placeholder:text-muted-foreground/55 focus:outline-none"
                                          style={{ fontSize: '16px' }}
                                        />
                                        {/* Same strip size as the view card's photo row. */}
                                        {editPhotos.length > 0 && (
                                          <SortablePhotoStrip photos={editPhotos} onReorder={setEditPhotos} onRemove={removeEditPhoto} size="lg" />
                                        )}
                                        {(editLocation || editTimeStart !== null || editTags.some(tag => tag !== KEEPSAKE_TAG)) && <div className="flex flex-wrap items-center gap-2">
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
                                          {editTags.map((tag, ti) => tag === KEEPSAKE_TAG ? null : (
                                            <span key={ti} className="flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-footnote text-primary">
                                              <DoodleTagLabel tag={tag} className="text-caption2" />
                                              <button type="button" onClick={() => setEditTags(prev => prev.filter((_, i) => i !== ti))} aria-label={lang === 'zh' ? '去掉标签' : 'Remove tag'}><X size={10} /></button>
                                            </span>
                                          ))}
                                        </div>}
                                      </div>
                                    )}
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
                                      mapCenter={editLocation}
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
                                      {subtitle && (
                                        <span data-recap-title={isDishSticker(item.sticker) ? undefined : true} className={cn(
                                          'min-w-0 flex-1 break-words whitespace-normal text-foreground',
                                          // A stuck dish is written by hand beside its sticker.
                                          isDishSticker(item.sticker)
                                            ? 'font-handwriting text-title3 font-normal leading-[1.3]'
                                            : 'font-serif text-subhead font-medium leading-[1.4] tracking-[-0.006em] sm:text-body sm:font-semibold',
                                        )}>
                                          {subtitle}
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

                                    {/* Meta row: duration, place, tags and "Add note" share one wrapping line. */}
                                    <div data-testid="recap-meta-row" className="flex items-center gap-x-2 gap-y-1 mt-1 flex-wrap">
                                      {hasTimer && durationMin > 0 && (
                                        <span className="text-footnote font-normal tabular-nums text-muted-foreground/65 sm:text-footnote">
                                          <DoodleEmoji emoji="⏱" className="mr-1" />{momentDurLabel}
                                        </span>
                                      )}
                                      {moment.location && !printCaption && (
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
                                            className="min-w-0 max-w-full font-handwriting text-footnote text-muted-foreground/80 underline-offset-4 transition-colors hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                            title={lang === 'zh' ? `换个地点·${displayPlaceName(moment.location.name, lang).text}` : `Change place · ${displayPlaceName(moment.location.name, lang).text}`}
                                          >
                                            <span className={cn('block break-words text-left', displayPlaceName(moment.location.name, lang).unnamed && 'italic text-muted-foreground/55')}>{displayPlaceName(moment.location.name, lang).text}</span>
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
</div>

                                    {/* Expandable notes/detail */}
                                    {detail ? (
                                      <NoteCard
                                        content={detail}
                                        onOpen={() => startEdit(moment, 'notes')}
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

                                  </div>
                              )}
                            </StreamNode>
                          );
                          };
                          const renderEntry = (item: TaggedItem, ii: number) => {
                            const mergeGroup = mergeMembers.get(item);
                            if (!mergeGroup) return renderSegment(item, ii);
                            const mergeKey = (mergeGroup[0].data as { id: string }).id;
                            const mergeOpen = expandedMergeIds.has(mergeKey);
                            const summary = summarizeRecapSegments(mergeGroup.map(m => m.type === 'todo'
                              ? { start: m.time, end: m.endTime, seconds: (m.data as Todo).timer_seconds || 0, photos: [], tags: (m.data as Todo).tags || [], notes: (m.data as Todo).note ? [(m.data as Todo).note as string] : [] }
                              : { start: m.time, end: m.endTime, seconds: (m.data as Moment).timer_seconds || 0, photos: (m.data as Moment).photos || [], tags: getMomentDisplayTags((m.data as Moment).tags), notes: [parseSubtitleDetail((m.data as Moment).text).detail || ''] }));
                            return (
                              <Fragment key={`merge-${item.type}-${mergeKey}`}>
                                <StreamNode
                                  journal={isMobile}
                                  entryId={mergeKey}
                                  textLength={item.title.length}
                                  fullWidth
                                  timeStr={format(summary.start, 'HH:mm')}
                                  color={item.dotColor}
                                  sticker={item.sticker}
                                >
                                  <MergedRecapSummary
                                    title={item.title}
                                    start={summary.start}
                                    end={summary.end}
                                    count={summary.count}
                                    seconds={summary.seconds}
                                    tags={summary.tags}
                                    notes={summary.notes}
                                    photos={summary.photos}
                                    expanded={mergeOpen}
                                    onToggle={() => toggleMergeExpand(mergeKey)}
                                    onOpenPhoto={(i) => setLightboxPhotos({ photos: summary.photos, index: i })}
                                  />
                                </StreamNode>
                                {mergeOpen && mergeGroup.map((m, k) => renderSegment(m, ii + k))}
                              </Fragment>
                            );
                          };
                          const rulerLabels = rulerHours(thread.startTime.getHours(), threads[sectionIdx[sectionIdx.length - 1]].endTime.getHours());
                          return (
                            <div className="flex items-stretch gap-1">
                              {/* flex: so the ruler stretches to the section's height and its marks spread down it (not stack at the top). */}
                              {/* Phone (layout C) writes each time in the margin of its line, so the hour ruler would say it twice. */}
                              {!isMobile && <div data-testid="recap-ruler-wrap" className={cn('flex', colMode && 'lg:hidden')}><RecapHourRuler hours={rulerLabels} /></div>}
                              {/* Phone: rows stacked. Wide: the blocks flow down masonry columns (two, or one in a packed section), packed tight. */}
                              <div data-testid="recap-page" className={cn('flex min-w-0 flex-1 flex-col lg:block', isMobile ? 'gap-y-1' : 'gap-y-5', colMode ? 'lg:columns-1' : 'lg:columns-2 lg:gap-x-6')}>
                                {rows.map(row => {
                                  const rowInserts = row.cells.flatMap(bi => {
                                    const blk = blocks[bi];
                                    const its = blk.kind === 'card' ? [sectionItems[blk.index]] : blk.indices.map(k => sectionItems[k]);
                                    return its.flatMap(it => (insertFor.has(it) ? [<div key={`gap-${itemId(it)}`} className="lg:mb-8 lg:break-inside-avoid">{insertFor.get(it)}</div>] : []));
                                  });
                                  const pairShort = row.kind === 'pair' && row.cells.every(bi => blockInput[bi].short);
                                  // Phone (layout C) never puts two entries side by side.
                                  const twoUp = !isMobile && (pairShort || isTwoUp(row));
                                  const left = row.side === 'left';
                                  const cellClass = (ci: number, isPhoto: boolean, bi: number) => {
                                    const base = 'min-w-0 lg:mb-8 lg:break-inside-avoid';
                                    // Phone (layout C): a print tucks up under the print before it; one entry per line, no columns.
                                    if (isMobile) return cn(base, isPhoto && (cascadeOf(bi).overlap ? '-mt-6' : 'mt-3'), isPhoto && 'mb-1');
                                    // Slips stuck on the page: every other small note sits a touch to the side.
                                    const slip = !isPhoto && !colMode && bi % 2 === 1 && 'lg:translate-x-3';
                                    switch (row.kind) {
                                      case 'mixed': return cn(base, slip, !isPhoto && (left ? 'max-lg:self-start max-lg:ml-3' : 'max-lg:self-end max-lg:mr-3'));
                                      case 'duo': return cn(base, slip, twoUp && ci === 1 && 'max-lg:mt-10');
                                      case 'pair': return cn(base, slip, ci === 1 && (twoUp ? !pairShort && 'max-lg:mt-6' : 'max-lg:self-end'));
                                      default: return cn(base, slip, row.kind === 'small' && !left && 'max-lg:self-end');
                                    }
                                  };
                                  return (
                                    <Fragment key={`row-${row.cells.map(bi => { const blk = blocks[bi]; return itemId(sectionItems[blk.kind === 'card' ? blk.index : blk.indices[0]]); }).join('+')}`}>
                                      {rowInserts}
                                      <div
                                        data-testid="recap-row"
                                        data-kind={row.kind}
                                        className={cn(twoUp ? 'grid grid-cols-2 items-start gap-x-3' : cn('flex flex-col', isMobile ? 'gap-y-1' : 'gap-y-4'), 'lg:contents')}
                                      >
                                        {row.cells.map((bi, ci) => {
                                          const block = blocks[bi];
                                          const cls = cellClass(ci, blockInput[bi].photo, bi);
                                          if (block.kind === 'card') {
                                            const cardItem = sectionItems[block.index];
                                            return <div key={itemId(cardItem)} className={cls}>{renderEntry(cardItem, block.index)}</div>;
                                          }
                                          const entries: MiniEntry[] = block.indices.map(k => sectionItems[k]).map(it => {
                                            const min = toLayoutInput(it).durationMin;
                                            const clock = format(it.time, 'HH:mm');
                                            return {
                                              id: itemId(it),
                                              sticker: it.sticker,
                                              color: it.dotColor,
                                              title: it.title || (lang === 'zh' ? '记录' : 'Moment'),
                                              time: clock,
                                              duration: min > 0 ? formatMinutes(min) : undefined,
                                              label: `${clock} ${it.title || ''}${min > 0 ? ` · ${formatMinutes(min)}` : ''}`.trim(),
                                              faded: !!it.isPlanOutline,
                                            };
                                          });
                                          return (
                                            <div key={`mini-${entries[0].id}`} className={cls}>
                                              <RecapMiniRun journal={isMobile} className={cn('col-span-1 px-0 sm:grid-cols-2', colMode && 'lg:grid-cols-1')} entries={entries} onOpen={(id) => setLiftedMiniIds(prev => new Set(prev).add(id))} />
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </Fragment>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    );
                  }))}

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

function NoteCard({ content, onSave, onCollapse, onOpen }: {
  content?: string | null;
  onSave?: (v: string) => void;
  onCollapse?: () => void;
  /** Hand editing to the host (moments type the note in place on the card). */
  onOpen?: () => void;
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
