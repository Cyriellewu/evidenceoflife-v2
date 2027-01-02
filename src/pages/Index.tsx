import { PageTitleInTopBarContext } from '@/components/sheet/SheetShell';
import { useTimerPillCovered } from '@/lib/timerPillCover';
import { useIsMobile } from '@/hooks/use-mobile';
import { isRouteRecordingEnabled, startRouteRecorder } from '@/lib/routeRecorder';
import { stickOnToday as stickDishOnToday } from '@/lib/stickOnToday';
import { useState, useCallback, useEffect, useMemo, useRef, Component, type ErrorInfo, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { STICKER_LAB_PATH, tabForSheet, type SheetKey } from '@/components/navConfig';
import { toast } from 'sonner';
import { anchoredTodayStr } from '@/lib/demoAnchor';
import { useDues } from '@/hooks/useDues';
import { pickUpcoming, dueDayKeys, dueTitlesByDay } from '@/lib/upcomingGlance';
import { DueNotifications } from '@/components/DueNotifications';
import { usePlaces } from '@/hooks/usePlaces';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/hooks/useLanguage';
import { format, isSameDay, parseISO, subDays } from 'date-fns';
import { SideNav } from '@/components/SideNav';
import { SheetSwitcher } from '@/components/sheet/SheetSwitcher';
import { MobileNavChrome } from '@/components/MobileNavChrome';
import { PlanPaneSwitcher, writePlanMobilePane, readPlanMobilePane, PLAN_MOBILE_PANE_EVENT, type PlanMobilePane, type TodayPane } from '@/components/PlanPaneSwitcher';
import { TodaySwitcherDock } from '@/components/TodaySwitcherDock';
import { useTextEntryFocus } from '@/hooks/useTextEntryFocus';
import { useScrollDirectionState } from '@/hooks/useScrollDirectionState';
import { useTodayPaneSwipe } from '@/hooks/useTodayPaneSwipe';
import { useFollowToday } from '@/hooks/useFollowToday';
import { useLongAwayReturn } from '@/hooks/useLongAwayReturn';
import { markPaneDirection } from '@/lib/todayPaneSwipe';
import { useAuth } from '@/hooks/useAuth';
import { useTabNavigation } from '@/hooks/useTabNavigation';
import { useBackToClose } from '@/hooks/useBackToClose';
import { SubPageBack } from '@/components/SubPageBack';
import { dismissFirstRunGuide, getFirstRunFunnelEvents, getFirstRunSteps, isFirstRunAccount, isFirstRunGuideDismissed } from '@/lib/firstRun';
import { trackEvent, trackOncePerUser } from '@/lib/analytics';
import { reportClientError } from '@/lib/errorReporting';
import { trackRecapViewed } from '@/lib/coreLoop';
import { TodayView } from '@/components/views/TodayView';
import { PlanView } from '@/components/views/PlanView';

import { CalendarView } from '@/components/views/CalendarView';
import { MapView } from '@/components/views/MapView';
import { DuesView } from '@/components/views/DuesView';
import { HabitsView } from '@/components/views/HabitsView';
import { FoodDrawSheet } from '@/components/views/FoodDrawSheet';
import { PostmarkAlbumView } from '@/components/views/PostmarkAlbumView';
import { ProfileView } from '@/components/views/ProfileView';
import { StickyNotesView } from '@/components/views/StickyNotesView';
import { VoiceInputSheet } from '@/components/VoiceInputSheet';
import { buildVocabulary } from '@/lib/voiceSmartSplit';
import { useMoments } from '@/hooks/useMoments';
import { useTodos, type Todo } from '@/hooks/useTodos';
import { collectRunningSteps, collectRunningTodos } from '@/lib/focusTimer';
import { onPauseChange, pauseStates as sharedPauseStates } from '@/lib/pauseStore';
import { usePrevDayTodos } from '@/hooks/usePrevDayTodos';
import { useImportedEvents } from '@/hooks/useImportedEvents';
import { useGoogleCalendarEvents } from '@/hooks/useGoogleCalendarEvents';
import { mergeGoogleWithImported } from '@/lib/googleCalendarTimeline';
import { useProfile } from '@/hooks/useProfile';
import { Moment, TabType, TodayMode } from '@/types';
import { showUndoToast } from '@/lib/undoToast';
import { useFocusTimer } from '@/hooks/useFocusTimer';
import { useTimerAutoStop } from '@/hooks/useTimerAutoStop';
import { FocusTimerOverlay, FloatingTimer } from '@/components/FocusTimerOverlay';
import { FocusRecapPrompt, type FocusRecapDraft } from '@/components/FocusRecapPrompt';
import { getTimerLayout } from '@/lib/timerLayout';
import { focusSavedText, saveFocusNote } from '@/lib/focusNote';
import { useTimerPillReserve } from '@/lib/timerPillReserve';
import { useComposerLift } from '@/lib/composerLift';
import { scrollToTask } from '@/lib/scrollToTask';
import { momentTitle } from '@/components/views/today/todayHelpers';
import { isPhotoReorderOnly } from '@/components/composer/photoReorder';
import { buildPlaceOptions } from '@/components/PlaceChipPicker';
import { setKnownPlaces } from '@/lib/knownPlaces';

function safeTimeLabel(value: string | null | undefined) {
  if (!value) return null;
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) return null;
  return format(parsed, 'HH:mm');
}

class AppSectionErrorBoundary extends Component<
  { children: ReactNode; label: string },
  { hasError: boolean; message: string | null }
> {
  state = { hasError: false, message: null as string | null };

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unknown error' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[AppSectionErrorBoundary:${this.props.label}]`, error, info);
    reportClientError(error, { kind: 'boundary', boundary: this.props.label });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="m-4 rounded-[28px] border border-destructive/20 bg-card px-6 py-5">
          <p className="text-base font-semibold text-foreground">
            {this.props.label} crashed
          </p>
          <p className="mt-2 text-sm leading-6 text-muted-foreground/75">
            {this.state.message || 'Unknown render error'}
          </p>
        </div>
      );
    }

    return this.props.children;
  }
}

/** The "‹ Day" word on a sub-page names the page Back returns to. */
const PARENT_LABEL_KEY: Partial<Record<TabType, string>> = {
  today: 'nav.today', calendar: 'nav.calendar', map: 'nav.places', profile: 'nav.profile',
};

const Index = ({ publicDemo = false }: { publicDemo?: boolean }) => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { t, lang } = useLanguage();
  const isEmbeddedDemo = searchParams.get('embed') === '1';
  const forcedDemoStep = searchParams.get('demoStep');
  const landingDemoMode = publicDemo || (isEmbeddedDemo && !!forcedDemoStep);
  const demoFixedDate = useMemo(() => new Date('2026-04-08T12:00:00'), []);
  const [activeTab, setActiveTab] = useState<TabType>('today');
  const { user, isDemo } = useAuth();
  const isMobile = useIsMobile();
  // Day route: record location while the app is open, once the user turned it
  // on in Map → Day route. Points stay on this device (see routeRecorder).
  const [routeRecording, setRouteRecording] = useState(() => isRouteRecordingEnabled(user?.id));
  useEffect(() => {
    const sync = () => setRouteRecording(isRouteRecordingEnabled(user?.id));
    sync();
    window.addEventListener('eol:route-recording-change', sync);
    return () => window.removeEventListener('eol:route-recording-change', sync);
  }, [user?.id]);
  useEffect(() => {
    if (!routeRecording || !user?.id || isDemo || landingDemoMode) return;
    return startRouteRecorder(user.id);
  }, [routeRecording, user?.id, isDemo, landingDemoMode]);
  // Sync recorded points so other devices can show them: on open, every
  // 5 minutes and when the app goes to the background. Uploads read nothing back.
  useEffect(() => {
    const owner = user?.id;
    if (!owner || isDemo || landingDemoMode) return;
    let cancelled = false;
    const flush = () => {
      if (cancelled) return;
      void import('@/lib/routeSync').then(({ uploadRoutePoints }) => uploadRoutePoints(owner)).catch(() => {});
    };
    flush();
    const id = window.setInterval(flush, 5 * 60 * 1000);
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [user?.id, isDemo, landingDemoMode]);
  // New accounts (first 72h) start on Plan with a short guide instead of an
  // empty Recap. Decided once, synchronously, from account age — never from
  // "no data loaded", which a failed fetch would fake for existing users.
  const [isFirstRun] = useState(() => (
    !landingDemoMode && !isEmbeddedDemo && isFirstRunAccount({ isDemo, createdAt: user?.created_at })
  ));
  const [guideDismissed, setGuideDismissed] = useState(() => isFirstRunGuideDismissed(user?.id));
  // Owner: on a phone, Day opens on Recap ("手机版点进去先是recap页面"); desktop keeps Plan.
  const [todayMode, setTodayMode] = useState<TodayMode>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'recap' : 'plan',
  );
  const [voiceSheetOpen, setVoiceSheetOpen] = useState(false);
  // Words already dictated in a composer, handed to the smart sorter.
  const [voiceSeed, setVoiceSeed] = useState<string | null>(null);
  const openVoiceSheet = useCallback((seedText?: string) => {
    setVoiceSeed(seedText?.trim() ? seedText.trim() : null);
    setVoiceSheetOpen(true);
  }, []);
  // Phone navigation is a side drawer (MobileNavChrome): opened by the left-edge swipe (keyboard: a hidden Open menu button).
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  // Phone Today panes (Tasks | Timeline | Recap): the plan sub-pane lives in
  // localStorage + an event (PlanPaneSwitcher); mirror it here for swipes.
  const [planPane, setPlanPane] = useState<PlanMobilePane>(() => readPlanMobilePane());
  useEffect(() => {
    const onChange = (event: Event) => {
      const next = (event as CustomEvent<PlanMobilePane>).detail;
      if (next === 'list' || next === 'timeline') setPlanPane(next);
    };
    window.addEventListener(PLAN_MOBILE_PANE_EVENT, onChange);
    return () => window.removeEventListener(PLAN_MOBILE_PANE_EVENT, onChange);
  }, []);
  // Pending "focus this place on the map" request, carried into MapView when we jump there.
  const [mapFocus, setMapFocus] = useState<{ name: string; lat: number; lng: number; token: number } | null>(null);
  // Only one side sheet can be open at a time.
  const [activeSheet, setActiveSheet] = useState<SheetKey | null>(null);
  // Phone Today: the Tasks | Timeline | Recap switcher rests as a pill left of the composer (collapsed); tapping it expands the full control under the composer.
  // html[data-today-switcher] reserves its height for the fixed docks (index.css).
  const showTodaySwitcher = isMobile && activeTab === 'today' && !activeSheet && (publicDemo || !landingDemoMode);
  // While typing (keyboard open) the switcher is hidden so only the input shows,
  // and its reserved height is released.
  const typing = useTextEntryFocus(showTodaySwitcher);
  const currentTodayPane: TodayPane = todayMode === 'recap' ? 'recap' : planPane;
  // Collapsed by default (one pill left of the composer); only a tap on the pill expands it.
  const { state: switcherState, expand: expandSwitcher, collapse: collapseSwitcher } = useScrollDirectionState(showTodaySwitcher && !mobileNavOpen, currentTodayPane);
  // Reserves the dock's height (expanded) or the pill's width (collapsed) for the fixed composers (index.css).
  useEffect(() => {
    if (!showTodaySwitcher || typing) return;
    const root = document.documentElement;
    root.setAttribute('data-today-switcher', switcherState);
    return () => root.removeAttribute('data-today-switcher');
  }, [showTodaySwitcher, typing, switcherState]);
  // The composer's slide (index.css) only runs once the dock has rested: on first mount it
  // would otherwise slide out from under the pill and overlap it for ~250ms.
  useEffect(() => {
    if (!showTodaySwitcher || typing) return;
    const root = document.documentElement;
    const id = window.setTimeout(() => root.setAttribute('data-today-switcher-live', ''), 400);
    return () => { window.clearTimeout(id); root.removeAttribute('data-today-switcher-live'); };
  }, [showTodaySwitcher, typing]);
  useTodayPaneSwipe(
    isMobile && activeTab === 'today' && !activeSheet && !mobileNavOpen && !voiceSheetOpen,
    currentTodayPane,
    (pane) => {
      markPaneDirection(currentTodayPane, pane);
      if (pane === 'recap') { setTodayMode('recap'); return; }
      writePlanMobilePane(pane);
      setTodayMode('plan');
    },
  );
  const mainScrollRef = useRef<HTMLElement>(null);
  useTabNavigation({ activeTab, activeSheet, setActiveTab, scrollRef: mainScrollRef, enabled: !isEmbeddedDemo, onEdgeBack: () => setMobileNavOpen(true) });
  // Back (gesture or button) closes a sub-page instead of leaving the app.
  const closeSheet = useCallback(() => setActiveSheet(null), []);
  const upcomingOpen = activeSheet === 'dues' || activeSheet === 'habits';
  useBackToClose({ field: 'eolSheet', openKey: activeSheet, close: closeSheet, enabled: !isEmbeddedDemo, holdKey: activeTab });
  const openDues = useCallback(() => setActiveSheet('dues'), []);
  // Notes has no nav row: the sticky note on Day opens it, on that note's tab.
  const [notesCategory, setNotesCategory] = useState<string | undefined>(undefined);
  const openNotes = useCallback((category?: string) => { setNotesCategory(category); setActiveSheet('notes'); }, []);
  const upcomingSwitcher = (
    <SheetSwitcher<'dues' | 'habits'>
      options={[
        { key: 'dues', label: lang === 'zh' ? '截止' : 'Deadlines' },
        { key: 'habits', label: lang === 'zh' ? '习惯' : 'Habits' },
      ]}
      value={activeSheet === 'habits' ? 'habits' : 'dues'}
      onChange={setActiveSheet}
    />
  );
  
  const [selectedDate, setSelectedDate] = useState<Date>(() => (landingDemoMode ? demoFixedDate : new Date()));
  const [autoFollowToday, setAutoFollowToday] = useState(() => !landingDemoMode);
  const [timerTick, setTimerTick] = useState(0);

  // Global focus overlay state
  const [globalFocusId, setGlobalFocusId] = useState<string | null>(null);
  // The pill's Finish opens the timer straight on its finish step (bar at 100% + Done).
  const [globalFocusStep, setGlobalFocusStep] = useState<'running' | 'finish'>('running');
  const timerLayout = getTimerLayout();
  const shellTimerRef = useRef<HTMLDivElement>(null);
  // Recap prompt shown right after a focus session ends (natural capture trigger)
  const [focusRecap, setFocusRecap] = useState<{ momentId: string | null; title: string; workingSec: number; completed: boolean } | null>(null);
  // Same Map PlanView uses (src/lib/pauseStore.ts): one pause store, persisted.
  const pauseStatesRef = useRef(sharedPauseStates);
  const [pauseStateVersion, setPauseStateVersion] = useState(0);
  useEffect(() => onPauseChange(() => setPauseStateVersion(v => v + 1)), []);

  const {
    moments,
    allLocations,
    addMoment,
    editMoment,
    deleteMoment,
    restoreMoment,
    getMomentsForDate,
    getDayRecords,
    getStats,
  } = useMoments();
  const selectedDateStr = format(selectedDate, 'yyyy-MM-dd');
  const prevDateStr = format(subDays(selectedDate, 1), 'yyyy-MM-dd');
  const {
    todos, pastDayOpenTodos, stepsByParent, updateTodo: updateTodoBase, stopTimerGuarded: stopTimerGuardedBase, addTodo, deleteTodo, restoreTodo, toggleRecurring,
    addStep, toggleStep, deleteStep, startStepTimer, stopStepTimer, updateStepPlanTime, updateStepTitle, updateStepLink,
    refetch: refetchTodos,
  } = useTodos(selectedDateStr);
  const { todos: prevDayTodos, patch: patchPrevDayTodo } = usePrevDayTodos(prevDateStr);
  // Yesterday's todos are a separate read-only copy (cross-midnight tails). A
  // timer stopped while viewing today must stop there too, or the stale copy
  // keeps a "running" timer alive: a pill counting to 26h that can't be stopped.
  const updateTodo = useCallback(async (id: string, updates: Partial<Todo>) => {
    const saved = await updateTodoBase(id, updates);
    patchPrevDayTodo(id, updates);
    return saved;
  }, [updateTodoBase, patchPrevDayTodo]);
  const stopTimerGuarded = useCallback(async (id: string, snapStart: string, patch: Partial<Todo>) => {
    const result = await stopTimerGuardedBase(id, snapStart, patch);
    if (result === 'applied') patchPrevDayTodo(id, patch);
    return result;
  }, [stopTimerGuardedBase, patchPrevDayTodo]);
  const { events: importedEvents, updateEvent: updateImportedEvent } = useImportedEvents();
  const { profile } = useProfile();
  const { addDue, deleteDue, dues } = useDues();
  // Plan shows the next deadlines from the dues already loaded here (no extra query).
  const upcomingGlance = useMemo(() => pickUpcoming(dues), [dues]);
  const glanceNow = useMemo(() => (isDemo ? demoFixedDate : new Date()), [isDemo, demoFixedDate]);
  const dueMarks = useMemo(() => dueDayKeys(upcomingGlance), [upcomingGlance]);
  const monthDues = useMemo(() => dueTitlesByDay(upcomingGlance, glanceNow), [upcomingGlance, glanceNow]);
  const placesData = usePlaces();
  // The place picker matches these first and searches around them when there is no GPS fix (no extra query).
  useEffect(() => { setKnownPlaces(buildPlaceOptions(placesData.cities, moments)); }, [placesData.cities, moments]);
  const momentStats = useMemo(() => getStats(), [getStats]);
  const showFirstRunGuide = isFirstRun && !guideDismissed;
  const firstRunSteps = useMemo(() => getFirstRunSteps(todos, moments.length), [todos, moments.length]);
  const handleDismissFirstRunGuide = useCallback(() => {
    trackEvent('first_run_guide_dismissed', { steps_done: firstRunSteps.doneCount });
    dismissFirstRunGuide(user?.id);
    setGuideDismissed(true);
  }, [user?.id, firstRunSteps.doneCount]);

  // Funnel events for the first-run window (once per user, never in demo:
  // isFirstRun is false there). SQL in docs/metrics stays the source of truth.
  useEffect(() => {
    if (!isFirstRun || !user?.id) return;
    const created = Date.parse(user.created_at ?? '');
    const hoursSinceSignup = Number.isFinite(created) ? Math.round((Date.now() - created) / 3_600_000) : null;
    for (const event of getFirstRunFunnelEvents({ steps: firstRunSteps, guideVisible: showFirstRunGuide, hoursSinceSignup })) {
      trackOncePerUser(user.id, event.onceKey, event.name, event.properties);
    }
  }, [isFirstRun, user?.id, user?.created_at, firstRunSteps, showFirstRunGuide]);

  // recap_viewed: once per user per day, when the Today recap is on screen.
  useEffect(() => {
    if (user?.id && !isDemo && !landingDemoMode && activeTab === 'today' && todayMode === 'recap') trackRecapViewed(user.id);
  }, [user?.id, isDemo, landingDemoMode, activeTab, todayMode]);

  // Coming back to Day from another page starts on Recap again on a phone (its
  // Plan sub-pane resets to Tasks); switching panes while on Day is kept.
  useEffect(() => {
    if (activeTab === 'today') return;
    writePlanMobilePane('list');
    if (isMobile) setTodayMode('recap');
  }, [activeTab, isMobile]);

  // A first-run phone user must see the list pane (where the guide lives), even
  // if this device last used the timeline pane for another account.
  useEffect(() => {
    if (showFirstRunGuide) { writePlanMobilePane('list'); setTodayMode('plan'); }
    // Once, on mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const embedTourEnabled = isEmbeddedDemo && searchParams.get('tour') === '1';

  useEffect(() => {
    const onNavigateToDues = () => setActiveSheet('dues');
    window.addEventListener('navigate-to-dues', onNavigateToDues);
    return () => {
      window.removeEventListener('navigate-to-dues', onNavigateToDues);
    };
  }, []);

  useEffect(() => {
    if (!landingDemoMode) return;
    setSelectedDate(demoFixedDate);
  }, [landingDemoMode, demoFixedDate]);

  const syncSelectedDateToToday = useCallback(() => {
    const now = new Date();
    setSelectedDate(prev => (isSameDay(prev, now) ? prev : now));
    setAutoFollowToday(true);
  }, []);
  useFollowToday({ enabled: !landingDemoMode, following: autoFollowToday, onSync: syncSelectedDateToToday });

  const handleSelectedDateChange = useCallback((date: Date) => {
    setSelectedDate(date);
    setAutoFollowToday(isSameDay(date, new Date()));
  }, []);

  // Enhanced stats including todos
  const profileStats = useMemo(() => {
    // Count all unique dates with todos
    const allTodoDates = new Set<string>();
    // We only have current date todos, so we combine with moment dates
    todos.forEach(t => allTodoDates.add(t.date));
    
    const totalTasksDone = todos.filter(t => t.is_completed).length;
    
    return {
      daysRecorded: momentStats.daysRecorded,
      momentsCaptured: momentStats.momentsCaptured,
      placesVisited: momentStats.placesVisited,
      tasksDone: totalTasksDone,
    };
  }, [momentStats, todos]);

  useEffect(() => {
    if (activeTab === 'today') refetchTodos();
  }, [activeTab, refetchTodos]);

  useEffect(() => {
    if (forcedDemoStep) {
      switch (forcedDemoStep) {
        case 'plan':
          setActiveTab('today');
          setTodayMode('plan');
          return;
        case 'focus':
          setActiveTab('today');
          setTodayMode('plan');
          return;
        case 'recap':
          setActiveTab('today');
          setTodayMode('recap');
          return;
        case 'calendar':
          setActiveTab('calendar');
          return;
        case 'map':
          setActiveTab('map');
          return;
        case 'profile':
          setActiveTab('profile');
          return;
        default:
          break;
      }
    }
  }, [forcedDemoStep]);

  useEffect(() => {
    if (!embedTourEnabled) return;
    if (forcedDemoStep) return;

    const cycleMs = 18000;
    const tickMs = 250;
    const startedAt = Date.now();

    const applyTourStep = () => {
      const elapsed = (Date.now() - startedAt) % cycleMs;

      if (elapsed < 4000) {
        setActiveTab('today');
        setTodayMode('plan');
        return;
      }

      if (elapsed < 8000) {
        setActiveTab('today');
        setTodayMode('recap');
        return;
      }

      if (elapsed < 12000) {
        setActiveTab('calendar');
        return;
      }

      if (elapsed < 15000) {
        setActiveTab('map');
        return;
      }

      setActiveTab('profile');
    };

    applyTourStep();
    const intervalId = window.setInterval(applyTourStep, tickMs);
    return () => window.clearInterval(intervalId);
  }, [embedTourEnabled, forcedDemoStep]);

  const dayRecords = useMemo(() => getDayRecords(), [getDayRecords]);
  const todosDone = useMemo(() => todos.filter(t => t.is_completed).length, [todos]);
  const todosTotal = todos.length;
  const completedTodos = useMemo(() => todos.filter(t => t.is_completed), [todos]);
  const dateMoments = useMemo(() => getMomentsForDate(selectedDateStr), [getMomentsForDate, selectedDateStr]);
  // Voice sheet helpers, from data already loaded (no extra queries): words the
  // person uses, so smart-input can spell dictated English right, and where
  // they last were, to search a spoken place near it.
  const voiceVocabulary = useMemo(
    () => buildVocabulary([
      ...todos.map(t => t.title),
      ...pastDayOpenTodos.map(t => t.title),
      ...moments.slice(0, 200).flatMap(m => m.tags ?? []),
    ]),
    [todos, pastDayOpenTodos, moments],
  );
  const voicePlaceBias = useMemo(() => {
    const loc = allLocations[0]?.location;
    return loc && Number.isFinite(loc.lat) && Number.isFinite(loc.lng) ? { lat: loc.lat, lng: loc.lng } : null;
  }, [allLocations]);
  const prevDayMoments = useMemo(() => getMomentsForDate(prevDateStr), [getMomentsForDate, prevDateStr]);

  // Filter imported events for selected date (compare in local time, not UTC)
  const recordedDates = useMemo(() => new Set<string>(Array.from(dayRecords.keys())), [dayRecords]);
  const dateImportedEvents = useMemo(() => {
    return importedEvents.filter(e => {
      const parsed = new Date(e.start_time);
      if (!Number.isFinite(parsed.getTime())) return false;
      const localDate = format(parsed, 'yyyy-MM-dd');
      return localDate === selectedDateStr;
    });
  }, [importedEvents, selectedDateStr]);
  // Google Calendar events feed the Plan timeline; editable ones write back to Google.
  const {
    events: googleDayEvents,
    updateEvent: updateGoogleEvent,
    deleteEvent: deleteGoogleEvent,
  } = useGoogleCalendarEvents(selectedDateStr);
  const planImportedEvents = useMemo(
    () => mergeGoogleWithImported(dateImportedEvents, googleDayEvents),
    [dateImportedEvents, googleDayEvents],
  );
  // Running timers for the shell chip + overlay: this day's, plus any on a task
  // filed on an earlier day (carried over, or started yesterday) that is still going.
  const activeTimerTodos = useMemo(
    () => collectRunningTodos(todos, [...pastDayOpenTodos, ...(prevDayTodos || [])]),
    [todos, pastDayOpenTodos, prevDayTodos],
  );
  // Step timers aren't todos; give them a capsule too (tap opens Plan).
  const runningSteps = useMemo(() => collectRunningSteps(stepsByParent, todos), [stepsByParent, todos]);
  // /demo-app (publicDemo) runs real timers; only the scripted landing embeds don't.
  const showShellTimer = !landingDemoMode || publicDemo;
  const landingDemoFocusTodo = useMemo(() => {
    if (!landingDemoMode || forcedDemoStep !== 'focus') return null;
    return todos.find((todo) => todo.tags?.includes('focus')) || todos[0] || null;
  }, [forcedDemoStep, landingDemoMode, todos]);

  useEffect(() => {
    if (!showShellTimer) return;
    if (activeTimerTodos.length === 0) return;
    const interval = setInterval(() => setTimerTick(t => t + 1), 1000);
    return () => clearInterval(interval);
  }, [activeTimerTodos.length, showShellTimer]);

  // Force re-render every second when timers are active
  void timerTick;
  void pauseStateVersion;

  const handleAddMoment = useCallback(async (data: {
    text?: string;
    emoji?: string;
    photos: string[];
    links?: import('@/types').MomentLinkPreview[];
    tags?: string[];
    location?: { name: string; lat: number; lng: number; category?: 'restaurant' | 'coffee' | 'grocery' | 'park' | 'museum' | 'other' };
    isSpecial?: boolean;
    timer_started_at?: string | null;
    timer_ended_at?: string | null;
    timer_seconds?: number | null;
    date?: string;
    /** deterministic id (focus-session moments) so a retry hits one row */
    id?: string;
  }) => {
    const newMoment = await addMoment({
      date: selectedDateStr,
      ...data,
    });
    // Auto-create visit in places system when moment has location
    if (newMoment && data.location && data.location.lat && data.location.lng) {
      placesData.recordVisitFromMoment(data.location, newMoment.date || (data.date ?? selectedDateStr), newMoment.id, newMoment.photos);
    }
    return newMoment;
  }, [addMoment, selectedDateStr, placesData]);

  const { stop: stopFocus, togglePause: toggleFocusPause, setPause: setFocusPause } = useFocusTimer({
    viewedDate: selectedDateStr,
    isDemo,
    userId: user?.id,
    updateTodo,
    stopTimerGuarded,
    addMoment: handleAddMoment,
    onSaveFailed: () => toast.error(lang === 'zh'
      ? '这段计时没有完全保存，请检查网络后再看一下'
      : "This session didn't fully save. Check your connection and take a look."),
  });

  // Forgotten-timer guard: runs on every page, not only while Plan is mounted.
  const autoStopTodos = useMemo(() => {
    const prev = (prevDayTodos || []).filter(t => !todos.some(td => td.id === t.id));
    return [...todos, ...prev];
  }, [todos, prevDayTodos]);
  useTimerAutoStop({
    todos: autoStopTodos,
    isDemo,
    userId: user?.id,
    lang,
    updateTodo,
    addMoment: handleAddMoment,
  });

  // Multiple focus timers may run at the same time — the user often does several
  // things in parallel. Each running timer (todo / moment / imported event) keeps
  // ticking independently and shows up as its own floating widget. We deliberately
  // do NOT collapse to a single timer.

  const handleEditMoment = useCallback(async (
    id: string,
    updates: Partial<Omit<Moment, 'location'>> & { location?: Moment['location'] | null }
  ) => {
    const existing = moments.find(moment => moment.id === id);
    await editMoment(id, updates);

    const photosTouched = Object.prototype.hasOwnProperty.call(updates, 'photos');
    const locationTouched = Object.prototype.hasOwnProperty.call(updates, 'location');
    const textTouched = Object.prototype.hasOwnProperty.call(updates, 'text');

    if (!existing || (!photosTouched && !locationTouched && !textTouched)) return;
    // Choosing the main photo / swapping two prints only reorders: one moments update, no visit sync.
    if (isPhotoReorderOnly(existing.photos, updates)) return;

    const nextLocation = locationTouched ? updates.location : existing.location;
    const nextPhotos = photosTouched ? (updates.photos || []) : existing.photos;
    const nextText = textTouched ? updates.text : existing.text;

    await placesData.syncVisitFromMoment(
      nextLocation ?? null,
      existing.date,
      id,
      nextText,
      nextPhotos
    );
  }, [editMoment, moments, placesData]);
  // Delete a moment with the same instant-Undo pattern used for tasks.
  const handleDeleteMoment = useCallback((id: string) => {
    const snapshot = moments.find(m => m.id === id);
    deleteMoment(id);
    if (!snapshot) return;
    const label = snapshot.text?.trim() || snapshot.emoji || (lang === 'zh' ? '这条记录' : 'this moment');
    showUndoToast({
      description: lang === 'zh' ? `已删除“${label}”` : `Deleted “${label}”`,
      undoLabel: lang === 'zh' ? '撤销' : 'Undo',
      onUndo: () => { restoreMoment(snapshot); },
    });
  }, [moments, deleteMoment, restoreMoment, lang]);

  // A task deleted from its Recap editor: same Undo as a moment deleted there.
  const handleDeleteTodoFromRecap = useCallback((id: string) => {
    const snapshot = todos.find(t => t.id === id);
    void deleteTodo(id);
    if (!snapshot) return;
    showUndoToast({
      description: lang === 'zh' ? `已删除“${snapshot.title}”` : `Deleted “${snapshot.title}”`,
      undoLabel: lang === 'zh' ? '撤销' : 'Undo',
      onUndo: () => { void restoreTodo(snapshot); },
    });
  }, [todos, deleteTodo, restoreTodo, lang]);

  // Postmarks sheet, one home each: Profile's Collection opens Keepsakes only, the Map's stamp strip "See all" opens Travel only.
  const [postmarksTab, setPostmarksTab] = useState<'keepsakes' | 'travel'>('keepsakes');
  const travelAlbumOpen = activeSheet === 'postmarks' && postmarksTab === 'travel';
  const openPostmarks = useCallback((tab: 'keepsakes' | 'travel') => {
    setPostmarksTab(tab);
    setActiveSheet('postmarks');
  }, []);

  // Jump to the Map and focus the place behind a moment's location.
  const handleFocusLocationOnMap = useCallback((location: { name: string; lat: number; lng: number }) => {
    setMapFocus({ ...location, token: Date.now() });
    setActiveTab('map');
  }, []);

  // Navigation rule: the Today tab in the nav always means *today*. Opening a
  // past day (e.g. "View that day" from a map visit) is a detour; tapping Today
  // again brings the home page back to the real date and keeps following it.
  const goToTab = useCallback((tab: TabType) => {
    if (tab === 'today' && !landingDemoMode) {
      const now = new Date();
      setSelectedDate(prev => (isSameDay(prev, now) ? prev : now));
      setAutoFollowToday(true);
    }
    setActiveTab(tab);
  }, [landingDemoMode]);

  // "What to eat" is a card drawn over whatever page opened it (the Recap): no page change, nothing to go back from.
  const [foodOpen, setFoodOpen] = useState(false);

  // Reopening the app on a phone resumes the page as it was left (the JS state
  // survives), so a Recap left open came back as the "default". After a long
  // time away it is a fresh open: Day on the Recap pane (owner). A sub-page, the voice
  // sheet or the food card left open is kept (it may hold unsaved input).
  useLongAwayReturn({
    enabled: isMobile && !isEmbeddedDemo,
    onReturn: () => {
      if (activeSheet || voiceSheetOpen || foodOpen) return;
      setMobileNavOpen(false);
      writePlanMobilePane('list');
      setTodayMode('recap');
      goToTab('today');
    },
  });
  // Back closes the food card through its Drawer/Dialog (components/ui: one entry, see useBackToClose).

  // "Stick on today" always lands on today's page (the real date, or the demo's pinned day),
  // even while another day is being viewed, and then jumps straight to that Recap page.
  const [stuckMomentId, setStuckMomentId] = useState<string | null>(null);
  const showStuckInRecap = useCallback((id: string) => {
    setFoodOpen(false);
    setActiveSheet(null);
    goToTab('today');
    setTodayMode('recap');
    setStuckMomentId(id);
  }, [goToTab]);
  // The sticking-on animation and the scroll are one shot: forget the id once they have run.
  useEffect(() => {
    if (!stuckMomentId) return;
    const timer = window.setTimeout(() => setStuckMomentId(null), 1500);
    return () => window.clearTimeout(timer);
  }, [stuckMomentId]);
  const stickOnToday = useCallback(
    (draft: Parameters<typeof handleAddMoment>[0]) => stickDishOnToday(
      { text: draft.text ?? '', photos: draft.photos, tags: draft.tags ?? [] },
      { addMoment: handleAddMoment, landingDemoMode, showInRecap: showStuckInRecap },
    ),
    [handleAddMoment, landingDemoMode, showStuckInRecap],
  );

  // Jump from a map visit back to the day it happened (Today recap).
  const handleOpenDate = useCallback((dateStr: string) => {
    const parsed = parseISO(dateStr);
    if (Number.isNaN(parsed.getTime())) return;
    setAutoFollowToday(false);
    setSelectedDate(parsed);
    setTodayMode('recap');
    setActiveTab('today');
  }, []);

  // Steps aside while a sheet, dialog, drawer or the composer "+" row is open (pm audit #3).
  const pillCovered = useTimerPillCovered();
  // Mounted while a timer runs; hidden (fade, not unmount) while covered, so a pane or page
  // switch does not replay its slide-in (smoothness audit #7).
  const shellTimerMounted = showShellTimer && (activeTimerTodos.length > 0 || runningSteps.length > 0);
  const shellTimerVisible = shellTimerMounted && !pillCovered && !globalFocusId && !(activeTab === 'today' && todayMode === 'plan' && !activeSheet);
  // Scroll areas keep the pill's height free at the bottom (pm-05).
  useTimerPillReserve(shellTimerRef, shellTimerVisible);
  // Phone: a composer grown to several lines lifts the pill above it instead of sliding under it.
  const composerLift = useComposerLift(isMobile && shellTimerVisible);

  return (
    <div className="nav-shell relative h-screen flex overflow-hidden" data-nav-open={mobileNavOpen ? 'true' : 'false'}>
      <div aria-hidden className="app-ambient" />
      <div className="flex min-w-0 flex-1 h-full min-h-0">
        <AppSectionErrorBoundary label="SideNav">
          <SideNav
            activeTab={activeSheet ? tabForSheet(activeSheet, postmarksTab) : activeTab}
            activeSheet={activeSheet}
            onTabChange={(tab) => {
              if (tab === 'notes') { setActiveSheet('notes'); return; }
              setActiveSheet(null);
              goToTab(tab);
            }}
          />
        </AppSectionErrorBoundary>
        <main ref={mainScrollRef}
          className={cn(
            'flex-1 min-h-0 min-w-0 overflow-y-auto px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-3 md:pb-0 lg:px-4',
            // Upcoming fills exactly what is left under the top bar, so its composer
            // rests on the bottom edge (one safe-area inset, this padding) instead of
            // wherever a 100dvh guess ended (owner, 2026-12-24: "it floats").
            upcomingOpen && 'flex flex-col',
            // Pages that scroll in <main> keep the timer pill's height free at the end (pm audit #3).
            // Day, Calendar, Notes and Upcoming reserve it inside their own scroll areas.
            ((!activeSheet && (activeTab === 'map' || activeTab === 'profile')) || activeSheet === 'postmarks')
              && 'pb-[max(0.5rem,env(safe-area-inset-bottom),var(--timer-pill-reserve,0px))] md:pb-[var(--timer-pill-reserve,0px)]',
            // Desktop: the pill rests bottom-right, over the end of the Upcoming / Notes composer (its
            // send arrow); keep the same reserve free below the page so the composer sits above it.
            // The phone pill already floats above the composer.
            (upcomingOpen || activeSheet === 'notes') && 'md:pb-[var(--timer-pill-reserve,0px)]',
          )}
        >
          <AppSectionErrorBoundary label="MainContent">
          {(publicDemo || !landingDemoMode) && (
            <MobileNavChrome
              open={mobileNavOpen}
              onOpenChange={setMobileNavOpen}
              activeTab={activeSheet ? tabForSheet(activeSheet, postmarksTab) : activeTab}
              onTabChange={(tab) => {
                if (tab === 'notes') { setActiveSheet('notes'); return; }
                setActiveSheet(null);
                goToTab(tab);
              }}
              // Map has no top row either: the globe starts at the top edge (owner, 2026-12-17).
              // The Map's stamp album has no bar either: no title, no "‹ Map" (owner, 2026-12-21); it draws its own way back.
              hideBar={travelAlbumOpen || (!activeSheet && (activeTab === 'today' || activeTab === 'profile' || activeTab === 'map'))}
              centerSlot={
                activeSheet
                  ? (activeSheet === 'notes' || activeSheet === 'postmarks'
                    ? <span className="max-w-[42vw] truncate font-display text-headline text-foreground">{activeSheet === 'postmarks' ? t(postmarksTab === 'keepsakes' ? 'collection.title' : 'travel.title') : lang === 'zh' ? '笔记' : 'Notes'}</span>
                    : upcomingSwitcher)
                  : undefined
              }
            />
          )}
          {showTodaySwitcher && !voiceSheetOpen && (
            <TodaySwitcherDock
              state={switcherState}
              pane={currentTodayPane}
              todayMode={todayMode}
              onTodayModeChange={setTodayMode}
              onExpand={expandSwitcher}
              onCollapse={collapseSwitcher}
              typing={typing}
            />
          )}
          {!activeSheet && activeTab === 'today' && (
          <>
            <TodayView
              dueMarks={dueMarks}
              selectedDate={selectedDate}
              onSelectedDateChange={handleSelectedDateChange}
              recordedDates={recordedDates}
              getMomentsForDate={getMomentsForDate}
              onAddMoment={handleAddMoment}
              onEditMoment={handleEditMoment}
              onDeleteMoment={handleDeleteMoment}
              onFocusLocationOnMap={handleFocusLocationOnMap}
              savedPlaces={placesData.cities}
              todayMode={todayMode}
              onTodayModeChange={(mode) => {
                setTodayMode(mode);
              }}
              stuckMomentId={stuckMomentId}
              onOpenFood={() => setFoodOpen(true)}
              todosDone={todosDone}
              todosTotal={todosTotal}
              completedTodos={completedTodos}
              allTodos={todos}
              allMoments={dateMoments}
              historyMoments={moments}
              importedEvents={dateImportedEvents}
              onUpdateTodo={updateTodo}
              onDeleteTodo={handleDeleteTodoFromRecap}
              onUpdateImportedEvent={updateImportedEvent}
              wakeHour={profile?.wake_hour ?? 8}
              wakeMinute={profile?.wake_minute ?? 0}
              bedtimeHour={profile?.bedtime_hour ?? 23}
              bedtimeMinute={profile?.bedtime_minute ?? 30}
              homepageImageUrl={profile?.homepage_image_url ?? undefined}
              onOpenVoiceSheet={openVoiceSheet}
              voiceSheetOpen={voiceSheetOpen}
              vocabulary={voiceVocabulary}
            />
            {todayMode === 'plan' && (
              <PlanView
                onTodosChanged={refetchTodos}
                date={selectedDateStr}
                todos={todos}
                pastDayOpenTodos={pastDayOpenTodos}
                stepsByParent={stepsByParent}
                toggleRecurring={toggleRecurring}
                addTodo={addTodo}
                updateTodo={updateTodo}
                stopTimerGuarded={stopTimerGuarded}
                deleteTodo={deleteTodo}
                restoreTodo={restoreTodo}
                addStep={addStep}
                toggleStep={toggleStep}
                deleteStep={deleteStep}
                startStepTimer={startStepTimer}
                stopStepTimer={stopStepTimer}
                updateStepPlanTime={updateStepPlanTime}
                updateStepTitle={updateStepTitle}
                updateStepLink={updateStepLink}
                importedEvents={planImportedEvents}
                onUpdateGoogleEvent={updateGoogleEvent}
                onDeleteGoogleEvent={deleteGoogleEvent}
                prevDayTodos={prevDayTodos}
                prevDayMoments={prevDayMoments}
                onViewDues={openDues}
                onOpenNotes={openNotes}
                upcoming={upcomingGlance}
                upcomingNow={glanceNow}
                onOpenVoiceSheet={openVoiceSheet}
                voiceSheetOpen={voiceSheetOpen}
                vocabulary={voiceVocabulary}
                overlayOpen={!!activeSheet}
                onSwitchToRecap={() => setTodayMode('recap')}
                firstRunGuide={showFirstRunGuide ? { steps: firstRunSteps, onDismiss: handleDismissFirstRunGuide } : undefined}
                moments={dateMoments}
                onAddMoment={(data) => handleAddMoment(data)}
                onEditMoment={handleEditMoment}
                onDeleteMoment={handleDeleteMoment}
              />
            )}
          </>
          )}


          {!activeSheet && activeTab === 'calendar' && (
          <CalendarView
            dayRecords={dayRecords}
            getMomentsForDate={getMomentsForDate}
            onAddMoment={addMoment}
            onEditMoment={handleEditMoment}
            onDeleteMoment={handleDeleteMoment}
            onUpdateTodo={updateTodo}
            onDeleteTodo={deleteTodo}
            todos={todos}
            onViewDues={openDues}
            dueTitlesByDay={monthDues}
            initialDate={selectedDate}
            forcedViewMode={landingDemoMode && forcedDemoStep === 'calendar' ? 'week' : undefined}
          />
          )}



          {!activeSheet && activeTab === 'map' && (
          <AppSectionErrorBoundary label="MapView">
            <MapView
              moments={allLocations}
              placesData={placesData}
              focusPlace={mapFocus}
              onOpenDate={handleOpenDate}
              isDemo={isDemo}
              onOpenPostmarks={() => openPostmarks('travel')}
              onFocusLocation={handleFocusLocationOnMap}
            />
          </AppSectionErrorBoundary>
          )}

          {/* Notes and Upcoming (Deadlines · Habits) are pages
              like Today / Calendar / Map — same place, same transition on phone
              and desktop — not panels sliding in from the side. */}
          <PageTitleInTopBarContext.Provider value={isMobile}>
          {activeSheet && !travelAlbumOpen && (
            <SubPageBack
              key={activeSheet}
              label={t(PARENT_LABEL_KEY[activeTab] ?? 'nav.today')}
              onBack={closeSheet}
            />
          )}
          {activeSheet === 'notes' && (
            // Desktop: fill <main> (not a 100dvh guess), so the composer ends above main's pill reserve.
            <div className="mx-auto flex min-h-[calc(100dvh-4rem)] w-full max-w-[880px] flex-1 flex-col md:min-h-full [&>*]:flex-1">
              <StickyNotesView initialCategory={notesCategory} />
            </div>
          )}
          {activeSheet === 'postmarks' && (
            <div className="mx-auto flex min-h-[calc(100dvh-4rem)] w-full max-w-[880px] flex-1 flex-col md:min-h-[100dvh] [&>*]:flex-1">
              <PostmarkAlbumView
                key={postmarksTab}
                initialTab={postmarksTab}
                lockTab
                moments={moments}
                onOpenDate={(day) => { setActiveSheet(null); handleOpenDate(day); }}
                onMakeSticker={() => navigate(STICKER_LAB_PATH)}
                cities={placesData.cities}
                onClose={closeSheet}
                onOpenCity={(cityId, center) => {
                  const saved = placesData.cities.find((c) => c.id === cityId);
                  const target = center ?? (saved ? { name: saved.name, lat: saved.lat, lng: saved.lng } : null);
                  if (!target) return;
                  setActiveSheet(null);
                  handleFocusLocationOnMap(target);
                }}
              />
            </div>
          )}
          {upcomingOpen && (
            <div className="mx-auto flex min-h-0 w-full max-w-[880px] flex-1 flex-col [&>*]:min-h-0 [&>*]:flex-1">
              {activeSheet === 'habits'
                ? <HabitsView titleSlot={upcomingSwitcher} />
                : (
                  <DuesView
                    onBack={() => setActiveSheet(null)}
                    onOpenVoiceSheet={openVoiceSheet}
                    voiceSheetOpen={voiceSheetOpen}
                    initialMode="deadline"
                    lockedMode
                    titleSlot={upcomingSwitcher}
                  />
                )}
            </div>
          )}
          </PageTitleInTopBarContext.Provider>

          {!activeSheet && activeTab === 'profile' && (
          <ProfileView
            stats={profileStats}
            moments={moments}
            todos={todos}
            importedEvents={importedEvents}
            onOpenCollection={() => openPostmarks('keepsakes')}
          />
          )}
          </AppSectionErrorBoundary>
        </main>
      </div>

      <FoodDrawSheet open={foodOpen} onOpenChange={setFoodOpen} onStickToday={stickOnToday} />

      {/* Global Focus Overlay */}
      {globalFocusId && (() => {
        const focusTodo = activeTimerTodos.find(t => t.id === globalFocusId);
        if (!focusTodo) return null;
        return (
          <FocusTimerOverlay
            todo={focusTodo}
            pauseState={pauseStatesRef.current.get(focusTodo.id)}
            onPauseStateChange={(pauseState) => setFocusPause(focusTodo.id, pauseState)}
            onMinimize={() => setGlobalFocusId(null)}
            layout={timerLayout}
            initialStep={globalFocusStep}
            onComplete={async (workingSec, progress, note) => {
              setGlobalFocusId(null);
              const r = await stopFocus('complete', focusTodo, { workingSec, progress });
              await saveFocusNote({ note, title: focusTodo.title, todoId: focusTodo.id, existingNote: focusTodo.note, result: r, editMoment: handleEditMoment, updateTodo });
              // The focus card confirms with a toast; only classic asks "how did it feel" after.
              if (timerLayout === 'c' && workingSec > 0 && !r.stale) {
                setFocusRecap({ momentId: r.momentId, title: focusTodo.title, workingSec, completed: r.completed });
              } else if (r.saved && !r.stale) {
                toast(focusSavedText(workingSec, lang, r.completed));
              }
            }}
            onSaveAndContinue={async (workingSec, progress, note) => {
              // Close immediately — don't wait for the DB round-trip
              setGlobalFocusId(null);
              const r = await stopFocus('save_continue', focusTodo, { workingSec, progress });
              await saveFocusNote({ note, title: focusTodo.title, todoId: focusTodo.id, existingNote: focusTodo.note, result: r, editMoment: handleEditMoment, updateTodo });
              if (timerLayout === 'c' && workingSec > 0 && !r.stale) {
                setFocusRecap({ momentId: r.momentId, title: focusTodo.title, workingSec, completed: false });
              } else if (r.saved && !r.stale) {
                toast(focusSavedText(workingSec, lang, false));
              }
            }}
            onFinishAt={async (workingSec, progress, completed, endedAtISO, note, startedAtISO) => {
              setGlobalFocusId(null);
              const r = await stopFocus('finish_at', focusTodo, { workingSec, progress, completed, endedAtISO, startedAtISO });
              await saveFocusNote({ note, title: focusTodo.title, todoId: focusTodo.id, existingNote: focusTodo.note, result: r, editMoment: handleEditMoment, updateTodo });
              if (timerLayout !== 'c' && r.saved && !r.stale) toast(focusSavedText(workingSec, lang, r.completed));
            }}
            onCancel={async () => {
              setGlobalFocusId(null);
              await stopFocus('cancel', focusTodo, { workingSec: 0 });
            }}
            onUpdateStartTime={async (newStartedAt) => {
              await updateTodo(focusTodo.id, { timer_started_at: newStartedAt });
            }}
            onUpdateEndTime={async (newEndedAt) => {
              await updateTodo(focusTodo.id, { plan_ended_at: newEndedAt });
            }}
          />
        );
      })()}

      {focusRecap && (
        <FocusRecapPrompt
          title={focusRecap.title}
          workingSec={focusRecap.workingSec}
          completed={focusRecap.completed}
          onSkip={() => setFocusRecap(null)}
          onSave={async (draft: FocusRecapDraft) => {
            const recap = focusRecap;
            setFocusRecap(null);
            if (!recap) return;
            const recapText = draft.note ? `${recap.title} · ${draft.note}` : recap.title;
            try {
              if (recap.momentId) {
                await handleEditMoment(recap.momentId, {
                  text: recapText,
                  ...(draft.mood ? { emoji: draft.mood } : {}),
                });
              } else {
                const endedAtISO = new Date().toISOString();
                const startedAtISO = new Date(Date.now() - recap.workingSec * 1000).toISOString();
                await handleAddMoment({
                  text: recapText,
                  emoji: draft.mood || undefined,
                  photos: [],
                  tags: ['focus-session'],
                  timer_started_at: startedAtISO,
                  timer_ended_at: endedAtISO,
                  timer_seconds: recap.workingSec,
                });
              }
              toast.success(t('focusRecap.saved'));
            } catch {
              // best-effort capture
            }
          }}
        />
      )}

      {landingDemoFocusTodo && !globalFocusId && (
        <FocusTimerOverlay
          todo={landingDemoFocusTodo}
          layout="b"
          previewMode
          previewElapsedSec={24 * 60}
          onMinimize={() => {}}
          onComplete={() => {}}
          onSaveAndContinue={() => {}}
          onCancel={() => {}}
        />
      )}

      {/* Shell timer chip: the one floating timer for every page. The Plan view
          keeps its own draggable dock, so this steps aside only while that dock is visible
          (it hides itself while a side sheet is open). */}
      {shellTimerMounted && (
        <div
          ref={shellTimerRef}
          data-testid="shell-timer-chips"
          data-hidden={shellTimerVisible ? undefined : ''}
          aria-hidden={shellTimerVisible ? undefined : true}
          className="shell-timer-stack fixed right-4 z-[49] flex max-w-[calc(100vw-2rem)] flex-col items-end gap-2 md:bottom-6"
          style={{
            pointerEvents: shellTimerVisible ? 'auto' : 'none',
            // Phone: float just above the bottom dock / composer so neither is covered, and above a
            // composer that has grown to several lines (its measured top).
            ...(isMobile
              ? { bottom: `max(calc(max(4.75rem, calc(4.25rem + env(safe-area-inset-bottom))) + var(--today-switcher-h, 0px) + 0.5rem), ${composerLift}px)` }
              : {}),
          }}
        >
          {activeTimerTodos.map(t => (
            <FloatingTimer
              key={t.id}
              todo={t}
              isPaused={pauseStatesRef.current.get(t.id)?.pausedAt != null}
              pauseState={pauseStatesRef.current.get(t.id)}
              onClick={() => { scrollToTask(t.id); setGlobalFocusStep('running'); setGlobalFocusId(t.id); }}
              onTogglePause={() => toggleFocusPause(t.id)}
              onFinish={timerLayout === 'c' ? undefined : () => { setGlobalFocusStep('finish'); setGlobalFocusId(t.id); }}
            />
          ))}
          {runningSteps.map(rs => (
            <div key={rs.step.id} data-testid="step-timer-capsule" data-step-id={rs.step.id}>
              <FloatingTimer
                todo={rs.todo}
                isPaused={false}
                ariaLabel={rs.parentTitle ? `${rs.parentTitle} · ${rs.step.title}` : rs.step.title}
                pill
                onClick={() => { setActiveTab('today'); setTodayMode('plan'); }}
              />
            </div>
          ))}
        </div>
      )}

      {!landingDemoMode && activeTab !== 'map' && (
        <AppSectionErrorBoundary label="DueNotifications">
          <DueNotifications dues={dues} onNavigateToDues={openDues} />
        </AppSectionErrorBoundary>
      )}

      <AppSectionErrorBoundary label="VoiceInputSheet">
        <VoiceInputSheet
          open={voiceSheetOpen}
          onOpenChange={setVoiceSheetOpen}
          seedText={voiceSeed}
          vocabulary={voiceVocabulary}
          placeBias={voicePlaceBias}
          onAddMoment={handleAddMoment}
          onAddTodo={(title, seg, options) => addTodo(title, seg as Parameters<typeof addTodo>[1], undefined, options)}
          onAddDue={(title, dueDate, _isHabit) => addDue(title, _isHabit ? undefined : dueDate)}
          onDeleteMoment={deleteMoment}
          onDeleteTodo={deleteTodo}
          onDeleteDue={deleteDue}
          selectedDate={selectedDateStr}
          todayEvents={[
            ...completedTodos
              .map(t => ({
                time: safeTimeLabel(t.timer_started_at),
                title: t.title,
                duration: t.timer_seconds ? `${Math.floor(t.timer_seconds / 60)}m` : undefined,
              }))
              .filter((event): event is { time: string; title: string; duration: string | undefined } => Boolean(event.time))
              .map(event => ({
                time: event.time,
                title: event.title,
                duration: event.duration,
              })),
            ...dateMoments
              .map(m => ({
                time: safeTimeLabel(m.timer_started_at),
                title: momentTitle(m.text) || m.emoji || 'Moment',
                duration: m.timer_seconds ? `${Math.floor(m.timer_seconds / 60)}m` : undefined,
              }))
              .filter((event): event is { time: string; title: string; duration: string | undefined } => Boolean(event.time))
              .map(event => ({
                time: event.time,
                title: event.title,
                duration: event.duration,
              })),
          ]}
        />
      </AppSectionErrorBoundary>
    </div>
  );
};

export default Index;
