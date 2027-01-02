import { useState, useEffect, useRef } from 'react';
import { parseISO } from 'date-fns';
import { MAX_PHOTO_PICK_BYTES } from '@/lib/photoValidation';
import { Plus, Calendar, Trash2, CalendarPlus, Check, Pencil, Hash, X, Link, Target, Camera, Bell, BellOff, Mail } from 'lucide-react';
import { cn, isImeComposing, isImeEnter } from '@/lib/utils';
import {
  normalizeUrl,
  getDomain as getSiteFallback,
  isUrlLike,
} from '@/lib/linkUtils';
import { DueWithStats, DueLink } from '@/hooks/useDues';
import { DueReminder } from '@/hooks/useDueReminders';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useAnchoredNow } from '@/hooks/useAnchoredNow';
import { useLanguage } from '@/hooks/useLanguage';
import { useDateLocale } from '@/hooks/useDateLocale';
import { DoodleCheckbox } from '@/components/DoodleCircle';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { hasRichPreview } from '@/components/views/dues/DueLinkItems';
import { HabitPunchCard } from '@/components/views/dues/DueCards';
import { deadlineDateWord } from '@/lib/deadlineDisplay';
import { formatElapsedShort } from '@/lib/timerLayout';
import { toast } from 'sonner';
import { StorageImage } from "@/components/StorageImage";

/* ── Due Card: the opened deadline / habit details ── */
function ReminderActiveSwitch({ active, onToggle, label }: { active: boolean; onToggle: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={active}
      aria-label={label}
      onClick={onToggle}
      className={cn('relative h-5 w-9 shrink-0 rounded-full transition-colors', active ? 'bg-primary' : 'bg-muted')}
    >
      <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform', active ? 'translate-x-[18px]' : 'translate-x-0.5')} />
    </button>
  );
}

export function DueCard({ due, onUpdate, onDelete, onAddToToday, justAdded, dueReminders, onUpsertReminder, onRemoveReminder, onToggleReminder, onAddStep, onToggleStep, onDeleteStep, onIncrementHabitCount, onSetHabitCount, bare = false }: {
  due: DueWithStats;
  onUpdate: (id: string, updates: { title?: string; due_date?: string | null; links?: DueLink[]; is_completed?: boolean; photos?: string[]; habit_category?: string | null; show_in_recap_daily?: boolean }) => void;
  onDelete: (id: string) => void;
  onAddToToday: (id: string, stepTitle?: string) => void;
  justAdded: boolean;
  dueReminders: DueReminder[];
  onUpsertReminder: (dueId: string, type: 'browser' | 'email', beforeMinutes: number, isRecurring?: boolean, intervalDays?: number) => void;
  onRemoveReminder: (reminderId: string) => void;
  onToggleReminder: (reminderId: string) => void;
  onAddStep: (masterId: string, title: string) => void;
  onToggleStep: (stepId: string, completed: boolean) => void;
  onDeleteStep: (stepId: string) => void;
  onIncrementHabitCount: (masterId: string) => void;
  onSetHabitCount: (masterId: string, nextCount: number) => void;
  bare?: boolean;
}) {
  const { user } = useAuth();
  const { lang, t } = useLanguage();
  const { formatDate } = useDateLocale();
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editTitle, setEditTitle] = useState(due.title);
  const [isEditingDate, setIsEditingDate] = useState(false);
  const [editDate, setEditDate] = useState(due.due_date || '');
  const [showAddLink, setShowAddLink] = useState(false);
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [showReminderPopover, setShowReminderPopover] = useState(false);
  const [newStepTitle, setNewStepTitle] = useState('');
  const [showAddStep, setShowAddStep] = useState(false);
  const [isEditingCount, setIsEditingCount] = useState(false);
  const [countDraft, setCountDraft] = useState(String(due.totalCount || 0));
  const [optimisticHabitCount, setOptimisticHabitCount] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [linksCollapsed, setLinksCollapsed] = useState(true);
  const editDateInputRef = useRef<HTMLInputElement>(null);
  const [addingLink, setAddingLink] = useState(false);

  const REMINDER_PRESETS = [
    { label: t('dues.preset.1h'), minutes: 60 },
    { label: t('dues.preset.1d'), minutes: 1440 },
    { label: t('dues.preset.3d'), minutes: 4320 },
    { label: t('dues.preset.1w'), minutes: 10080 },
  ];
  const HABIT_PRESETS = [
    { label: t('dues.preset.daily'), days: 1 },
    { label: t('dues.preset.every3d'), days: 3 },
    { label: t('dues.preset.weekly'), days: 7 },
    { label: t('dues.preset.monthly'), days: 30 },
  ];

  const hasDeadline = !!due.due_date;
  const now = useAnchoredNow();
  // One date word ("yesterday", "Fri · 21:00", "Apr 3"), never a countdown or "due … ago" (no-shame rule).
  const dateWord = hasDeadline ? deadlineDateWord(due.due_date!, now, t, { withTime: 'always' }) : null;
  const timeStr = due.totalSeconds > 0 ? formatElapsedShort(due.totalSeconds, lang) : '';
  // The row above already says the date word; repeat it here only when this line adds
  // something (its 24h time, time spent, or the date of a done row, whose meta is empty).
  const rowDateWord = hasDeadline ? deadlineDateWord(due.due_date!, now, t) : null;
  const showDateLine = hasDeadline && (bare || due.is_completed || dateWord !== rowDateWord || !!timeStr);
  const openDateEditor = () => { setEditDate(due.due_date || ''); setIsEditingDate(true); };

  // Color theming: deadline follows the user's Settings accent color (--primary,
  // which useAccentColor overrides on <html> for both light and dark). Habit
  // keeps its own muted sage so the two categories stay visually distinct.
  // Kept as strings because they flow through inline `style` rules below.
  const isHabit = due.habit_category !== null;
  const accentColor = !isHabit ? 'hsl(var(--primary))' : '#5fa48d';
  const trackedLinkCountTotal = (due.links || []).reduce((sum, link) => sum + (link.count || 0), 0);
  const hasPerLinkCounts = isHabit && (due.links || []).length > 0;
  const displayedHabitCount = optimisticHabitCount ?? (hasPerLinkCounts ? trackedLinkCountTotal : due.totalCount);
  const cardReminders = dueReminders.filter(r => r.due_id === due.id);
  const stepRemindersFor = (stepId: string) => dueReminders.filter(r => r.due_id === stepId);
  const hasActiveReminder = cardReminders.some(r => r.is_active);
  const formatReminderText = (reminder: DueReminder) => {
    if (reminder.is_recurring) return t('dues.reminderEvery').replace('{n}', String(reminder.recurring_interval_days));
    if (reminder.remind_before_minutes >= 1440) return t('dues.reminderDaysBefore').replace('{n}', String(Math.round(reminder.remind_before_minutes / 1440)));
    if (reminder.remind_before_minutes >= 60) return t('dues.reminderHoursBefore').replace('{n}', String(Math.round(reminder.remind_before_minutes / 60)));
    return t('dues.reminderMinBefore').replace('{n}', String(reminder.remind_before_minutes));
  };

  const handleSaveTitle = () => {
    if (editTitle.trim() && editTitle.trim() !== due.title) onUpdate(due.id, { title: editTitle.trim() });
    else setEditTitle(due.title);
    setIsEditingTitle(false);
  };

  useEffect(() => {
    setCountDraft(String(due.totalCount || 0));
  }, [due.totalCount]);

  useEffect(() => {
    setOptimisticHabitCount(null);
  }, [due.totalCount, trackedLinkCountTotal]);

  const updateHabitLinkCount = (index: number, nextCount: number) => {
    onUpdate(due.id, {
      links: (due.links || []).map((link, i) => i === index ? { ...link, count: Math.max(0, Math.floor(nextCount)) } : link),
    });
  };

  const incrementHabitLinkCount = (index: number) => {
    updateHabitLinkCount(index, ((due.links || [])[index]?.count || 0) + 1);
  };

  const handleSaveDate = () => {
    if (editDate && editDate !== due.due_date) onUpdate(due.id, { due_date: editDate });
    setIsEditingDate(false);
  };

  const handleAddLink = async () => {
    const url = normalizeUrl(newLinkUrl);
    if (!url) {
      toast.error('Invalid link');
      return;
    }
    const existingLink = (due.links || []).find(link => link.url === url);
    if (existingLink && hasRichPreview(existingLink)) {
      setShowAddLink(false);
      setNewLinkUrl('');
      setNewLinkLabel('');
      return;
    }

    setAddingLink(true);
    try {
      const siteFallback = getSiteFallback(url);
      if (!existingLink) {
        onUpdate(due.id, {
          links: [
            ...(due.links || []),
            { url, label: newLinkLabel.trim() || siteFallback, title: siteFallback, siteName: siteFallback },
          ],
        });
      }
      setNewLinkUrl('');
      setNewLinkLabel('');
      setShowAddLink(false);

      const { data, error } = await supabase.functions.invoke('link-preview', { body: { url } });
      if (error) {
        console.error('Due link preview failed:', error);
        toast.warning('Preview unavailable, link added anyway');
        return;
      }
      onUpdate(due.id, {
        links: (due.links || []).concat({
          url,
          label: newLinkLabel.trim() || data?.title || data?.siteName || siteFallback,
          title: typeof data?.title === 'string' ? data.title : undefined,
          description: typeof data?.description === 'string' ? data.description : undefined,
          image: typeof data?.image === 'string' ? data.image : undefined,
          siteName: typeof data?.siteName === 'string' ? data.siteName : undefined,
        }).reduce<DueLink[]>((acc, link) => {
          const existingIndex = acc.findIndex(item => item.url === link.url);
          if (existingIndex >= 0) acc[existingIndex] = { ...acc[existingIndex], ...link };
          else acc.push(link);
          return acc;
        }, []),
      });
    } catch (err) {
      console.error('Due link preview exception:', err);
      toast.warning('Preview unavailable, link added anyway');
    } finally {
      setAddingLink(false);
    }
  };

  const handleRemoveLink = (index: number) => onUpdate(due.id, { links: (due.links || []).filter((_, i) => i !== index) });

  const appendPhotoFiles = async (files: File[]) => {
    if (!files || !user) return;
    const { uploadMomentPhotoObject } = await import('@/lib/momentPhotos');
    const newPhotos = [...(due.photos || [])];
    for (const file of files) {
      if (file.size > MAX_PHOTO_PICK_BYTES) continue;
      const ext = file.name.split('.').pop() || 'jpg';
      const path = await uploadMomentPhotoObject(user.id, file, file.type || `image/${ext}`, ext);
      if (path) newPhotos.push(path);
    }
    onUpdate(due.id, { photos: newPhotos });
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    await appendPhotoFiles(Array.from(files));
    if (photoInputRef.current) photoInputRef.current.value = '';
  };

  const handleCardPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const imageFiles = Array.from(e.clipboardData.items)
      .filter(item => item.type.startsWith('image/'))
      .map(item => item.getAsFile())
      .filter((file): file is File => Boolean(file));
    if (imageFiles.length === 0) return;
    e.preventDefault();
    void appendPhotoFiles(imageFiles);
  };

  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const zh = lang === 'zh';
  const todayLabel = zh ? '今天' : 'Today';
  // Soft, not solid: one quiet rounded fill (owner taste), the same for every state.
  const todayPillClass = "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-primary/10 px-3.5 text-footnote font-medium text-primary transition-colors hover:bg-primary/15";
  const quietIconClass = "flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground/55 transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <div
      id={`due-card-${due.id}`}
      tabIndex={0}
      onPaste={handleCardPaste}
      // Open under its row (or inside the habit sheet): no card, no border, no fill.
      // The title and the complete ring live on the row / sheet header, so they are not repeated here.
      className={cn("group relative rounded-md focus-visible:outline-none", bare && "pt-1", due.is_completed && "opacity-55")}
    >
      <input ref={photoInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handlePhotoUpload} />
      

      {/* Rename: the title itself is on the row / sheet header; the pencil below opens this. */}
      {isEditingTitle && (
        <input value={editTitle} onChange={e => setEditTitle(e.target.value)} onBlur={handleSaveTitle}
          aria-label={zh ? '名称' : 'Title'}
          onKeyDown={e => {
            const ne = e.nativeEvent as KeyboardEvent;
            if ((e.key === 'Enter' && !isImeEnter(e.nativeEvent))) {
              if (isImeComposing(ne)) return;
              handleSaveTitle();
            }
            if (e.key === 'Escape') { setEditTitle(due.title); setIsEditingTitle(false); }
          }}
          className="mb-1.5 w-full border-b border-border bg-transparent font-serif text-subhead text-foreground focus:border-primary focus:outline-none" autoFocus />
      )}

      {/* Date word / habit label */}
      {hasDeadline ? (
        showDateLine && !isEditingDate && (
          <div className="flex flex-wrap items-center gap-x-1.5 py-0.5 font-handwriting text-footnote tabular-nums text-muted-foreground">
            <button
              type="button"
              data-testid="due-card-date"
              aria-label={zh ? `截止：${dateWord}，点按修改` : `Due ${dateWord}, tap to change`}
              className="rounded-md transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={openDateEditor}
            >
              {dateWord}
            </button>
            {timeStr && <span className="text-muted-foreground/60">· {timeStr}</span>}
          </div>
        )
      ) : (
        (isHabit || timeStr) && (
          <div className="flex items-center gap-2 text-footnote text-muted-foreground">
            {isHabit && (
              <span className="text-footnote tabular-nums text-muted-foreground/75">
                {due.habit_category || 'Habit'}
              </span>
            )}
            {isHabit && (
              <button
                onClick={() => onUpdate(due.id, { show_in_recap_daily: !due.show_in_recap_daily })}
                className={cn(
                  "text-footnote underline-offset-2 transition-colors",
                  due.show_in_recap_daily
                    ? "text-primary underline"
                    : "text-muted-foreground/65 hover:text-foreground"
                )}
              >
                {due.show_in_recap_daily ? 'In recap' : '+ recap'}
              </button>
            )}
            {timeStr && <span className="font-handwriting tabular-nums">{isHabit ? '· ' : ''}{timeStr}</span>}
          </div>
        )
      )}

      {/* Inline date editor */}
      {isEditingDate && (
        <div className="flex items-center gap-1.5 mt-2">
          <button
            type="button"
            onClick={() => {
              const input = editDateInputRef.current;
              if (!input) return;
              if (typeof input.showPicker === 'function') input.showPicker();
              else input.focus();
            }}
            className="text-muted-foreground transition-colors hover:text-foreground"
          >
            <Calendar size={14} />
          </button>
          <input ref={editDateInputRef} type="datetime-local" value={editDate} onChange={e => setEditDate(e.target.value)}
            className="datetime-input-iconless bg-secondary rounded-lg px-2 py-1 text-footnote tabular-nums focus:outline-none focus:ring-1 focus:ring-primary flex-1"autoFocus />
          <button onClick={handleSaveDate} aria-label="Save deadline" className="text-primary"><Check size={14} /></button>
          {hasDeadline && <button onClick={() => { onUpdate(due.id, { due_date: null }); setIsEditingDate(false); }} className="text-footnote text-muted-foreground hover:text-destructive">{t('dues.remove')}</button>}
          <button onClick={() => setIsEditingDate(false)} aria-label="Cancel editing deadline" className="text-muted-foreground"><X size={14} /></button>
        </div>
      )}

      {/* Steps — vertical node pipeline.
          Available for ANY non-habit due (with or without a deadline).
          Habits are intentionally excluded because they have a different
          completion model (per-day punch card + count), and stacking
          steps on top of that gets visually confusing. */}
      {!isHabit && (
        <div className="mt-0.5">
          {due.steps.map((step) => {
            const isCompleted = step.is_completed;
            const stepReminders = stepRemindersFor(step.id);
            const hasStepReminder = stepReminders.some(r => r.is_active);
            return (
              <div key={step.id} className="flex items-start gap-2 py-1 group/step">
                {/* The same small round ink ring as Plan subtasks: no filled disc, no rail. */}
                <button
                  type="button"
                  onClick={() => onToggleStep(step.id, !step.is_completed)}
                  aria-label={isCompleted ? (zh ? `把「${step.title}」标为未完成` : `Mark “${step.title}” not done`) : (zh ? `完成「${step.title}」` : `Complete “${step.title}”`)}
                  className="-m-1.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <DoodleCheckbox round checked={isCompleted} size={14} variant={step.id.charCodeAt(0) || 0} />
                </button>
                <div className="flex min-w-0 flex-1 items-start gap-2">
                  <span className={cn(
                    "min-w-0 flex-1 break-words text-footnote leading-snug",
                    isCompleted ? "text-muted-foreground/50" : "text-foreground/75"
                  )}>
                    {/* Wraps like the open steps; never cut with "…". A done step is the filled ring
                        plus faded text (no strike): the doodle strike was one stroke across a wrapped
                        block, and the app strikes no text with CSS (like the Day sticky's done lines). */}
                    <span data-testid={isCompleted ? 'due-step-done-text' : undefined}>{step.title}</span>
                  </span>
                  {/* Completion date — only when the step is done.
                      Useful for tasks without a deadline so you still
                      get a "when did this happen" anchor on the card. */}
                  {isCompleted && step.completed_at && (
                    <span
                      className="flex-shrink-0 text-caption2 tabular-nums text-muted-foreground/50"
                      title={formatDate(parseISO(step.completed_at), 'PPpp')}
                    >
                      {formatDate(parseISO(step.completed_at), zh ? 'M月d日' : 'MMM d')}
                    </span>
                  )}
                  <Popover>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        className={cn(
                          "rounded-full p-1.5 transition-all flex-shrink-0",
                          hasStepReminder
                            ? "text-primary bg-primary/10"
                            : "text-muted-foreground/30 opacity-0 group-hover/step:opacity-100 hover:bg-secondary hover:text-primary"
                        )}
                        title={t('dues.stepReminder')}
                      >
                        {hasStepReminder ? <Bell size={11} /> : <BellOff size={11} />}
                      </button>
                    </PopoverTrigger>
                    <PopoverContent className="w-56 p-3 space-y-2" align="end">
                      <div>
                        <p className="text-footnote font-medium text-foreground">{t('dues.stepReminder')}</p>
                        <p className="mt-0.5 line-clamp-2 text-caption text-muted-foreground/65">{step.title}</p>
                      </div>
                      {stepReminders.map(r => (
                        <div key={r.id} className={cn("flex items-center justify-between gap-2 rounded-lg bg-secondary/45 px-2 py-1.5 text-footnote", !r.is_active && "opacity-60")}>
                          <span className="flex min-w-0 items-center gap-1.5">
                            {r.reminder_type === 'email' ? <Mail size={11} /> : <Bell size={11} />}
                            <span className="truncate">{formatReminderText(r)}</span>
                          </span>
                          <ReminderActiveSwitch
                            active={r.is_active}
                            onToggle={() => onToggleReminder(r.id)}
                            label={r.is_active ? t('dues.reminderDisable') : t('dues.reminderEnable')}
                          />
                          <button onClick={() => onRemoveReminder(r.id)} aria-label={t('dues.reminderRemove')} className="text-muted-foreground/55 hover:text-destructive">
                            <X size={11} />
                          </button>
                        </div>
                      ))}
                      {hasDeadline ? (
                        <>
                          <p className="text-caption font-medium text-muted-foreground/70">{t('dues.reminderBrowser')}</p>
                          <div className="flex flex-wrap gap-1.5">
                            {REMINDER_PRESETS.map(p => (
                              <button
                                key={p.minutes}
                                onClick={() => onUpsertReminder(step.id, 'browser', p.minutes)}
                                className="rounded-lg bg-secondary px-2 py-1 text-footnote transition-colors hover:bg-secondary/80"
                              >
                                {p.label}
                              </button>
                            ))}
                          </div>
                          <p className="text-caption font-medium text-muted-foreground/70">{t('dues.reminderEmail')}</p>
                          <div className="flex flex-wrap gap-1.5">
                            {REMINDER_PRESETS.map(p => (
                              <button
                                key={p.minutes}
                                onClick={() => onUpsertReminder(step.id, 'email', p.minutes)}
                                className="rounded-lg bg-secondary px-2 py-1 text-footnote transition-colors hover:bg-secondary/80"
                              >
                                {p.label}
                              </button>
                            ))}
                          </div>
                        </>
                      ) : (
                        <p className="rounded-lg bg-secondary/45 px-2 py-1.5 text-footnote text-muted-foreground">
                          {t('dues.reminderNeedsDeadline')}
                        </p>
                      )}
                    </PopoverContent>
                  </Popover>
                  <button
                    onClick={() => onDeleteStep(step.id)}
                    className="opacity-0 group-hover/step:opacity-100 text-muted-foreground/30 hover:text-destructive transition-opacity p-1 flex-shrink-0"
                  >
                    <X size={10} />
                  </button>
                </div>
              </div>
            );
          })}

          {/* Add stage */}
          {showAddStep ? (
            <div className="flex gap-2 py-1">
              <span aria-hidden className="w-4 shrink-0" />
              <input
                value={newStepTitle}
                onChange={e => setNewStepTitle(e.target.value)}
                placeholder={due.steps.length === 0 ? "First stage..." : "Next stage..."}
                className="flex-1 text-footnote bg-transparent focus:outline-none text-foreground placeholder:text-muted-foreground/45"
                autoFocus
                onKeyDown={e => {
                  const ne = e.nativeEvent as KeyboardEvent;
                  if ((e.key === 'Enter' && !isImeEnter(e.nativeEvent))) {
                    if (isImeComposing(ne)) return;
                    if (newStepTitle.trim()) { onAddStep(due.id, newStepTitle.trim()); setNewStepTitle(''); }
                  }
                  if (e.key === 'Escape') { setShowAddStep(false); setNewStepTitle(''); }
                }}
                onPaste={async e => {
                  const pasted = e.clipboardData.getData('text/plain').trim();
                  if (!pasted || !isUrlLike(pasted)) return;
                  e.preventDefault();
                  const url = normalizeUrl(pasted);
                  if (!url) return;
                  setShowAddStep(false);
                  setNewStepTitle('');
                  const siteFallback = getSiteFallback(url);
                  // Optimistic: create the step with the domain as title and
                  // attach a lightweight link entry; once link-preview comes
                  // back we upgrade both the step title and the link metadata.
                  const optimisticTitle = siteFallback;
                  onAddStep(due.id, optimisticTitle);
                  const existingLink = (due.links || []).find(l => l.url === url);
                  if (!existingLink) {
                    onUpdate(due.id, {
                      links: [
                        ...(due.links || []),
                        { url, label: siteFallback, title: siteFallback, siteName: siteFallback },
                      ],
                    });
                  }
                  try {
                    const { data, error } = await supabase.functions.invoke('link-preview', { body: { url } });
                    if (error) throw error;
                    const previewTitle = typeof data?.title === 'string' && data.title.trim()
                      ? data.title.trim()
                      : null;
                    if (previewTitle) {
                      // Replace the just-added step (title = siteFallback) with
                      // the real page title. Pull fresh steps from `due` rather
                      // than relying on stale closure — the optimistic insert
                      // arrived via a separate state path.
                      const matching = due.steps
                        .filter(s => s.title === optimisticTitle)[0];
                      // No direct rename API on steps from this component; the
                      // optimistic siteFallback title is acceptable as fallback.
                      // We still upgrade the LINK's stored title/preview below.
                      void matching;
                    }
                    onUpdate(due.id, {
                      links: (due.links || [])
                        .filter(l => l.url !== url)
                        .concat({
                          url,
                          label: previewTitle || siteFallback,
                          title: typeof data?.title === 'string' ? data.title : undefined,
                          description: typeof data?.description === 'string' ? data.description : undefined,
                          image: typeof data?.image === 'string' ? data.image : undefined,
                          siteName: typeof data?.siteName === 'string' ? data.siteName : undefined,
                        }),
                    });
                  } catch (err) {
                    console.error('Step paste link preview failed:', err);
                  }
                }}
                onBlur={() => {
                  if (newStepTitle.trim()) { onAddStep(due.id, newStepTitle.trim()); setNewStepTitle(''); }
                  setShowAddStep(false);
                }}
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowAddStep(true)}
              className="py-1 text-footnote text-muted-foreground/70 transition-colors hover:text-foreground"
            >
              {t('dues.addStep')}
            </button>
          )}
        </div>
      )}

      {/* Habit punch card — only for actual habits.
          Previously gated on `!hasDeadline`, which meant every plain
          deadline-less task (e.g. "Apply for RA positions") got a
          28-cell grid that looked like a habit tracker but tracked
          nothing useful. Restrict to `isHabit` so the grid only shows
          where it has meaning. */}
      {isHabit && (
        <div className="mt-2.5">
          <HabitPunchCard dueId={due.id} totalCount={due.totalCount} />
        </div>
      )}

      {/* Resources: links — inline favicon-pill list. Click pill = open link
          (and increment count for habit links); ✕ removes. "expand" toggle
          only appears when >5 links to keep the row tight. */}
      {(due.links || []).length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {(due.links || []).slice(0, linksCollapsed ? 5 : undefined).map((link, i) => (
            <a
              key={`${link.url}-${i}`}
              href={link.url}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => {
                if (isHabit) {
                  e.preventDefault();
                  incrementHabitLinkCount(i);
                  window.open(link.url, '_blank', 'noreferrer');
                }
              }}
              className="group/lp inline-flex max-w-[200px] items-center gap-1.5 rounded-full bg-secondary/60 px-2.5 py-1 text-footnote text-foreground/85 transition-colors hover:bg-secondary hover:text-foreground"
            >
              <img
                src={`https://www.google.com/s2/favicons?sz=64&domain_url=${encodeURIComponent(link.url)}`}
                alt=""
                className="h-3.5 w-3.5 flex-shrink-0 rounded-sm"
                onError={(e) => { (e.currentTarget as HTMLImageElement).style.visibility = 'hidden'; }}
              />
              <span className="truncate">{link.label || link.title || getSiteFallback(link.url)}</span>
              {isHabit && (
                <span className="text-caption tabular-nums text-muted-foreground/65">{link.count || 0}</span>
              )}
              <button
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleRemoveLink(i); }}
                aria-label="Remove link"
                className="text-muted-foreground/40 opacity-0 transition-opacity hover:text-destructive group-hover/lp:opacity-100"
              >
                <X size={10} />
              </button>
            </a>
          ))}
          {(due.links || []).length > 5 && (
            <button
              onClick={() => setLinksCollapsed(c => !c)}
              className="text-footnote text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              {linksCollapsed ? `+${due.links.length - 5} more` : 'Show less'}
            </button>
          )}
        </div>
      )}

      {/* Photos inline — clickable to open full size */}
      {(due.photos || []).length > 0 && (
        <div className="flex gap-2 flex-wrap mt-2.5">
          {due.photos.map((photo, i) => (
            <button
              key={i}
              type="button"
              className="relative group/photo w-16 h-16 rounded-xl overflow-hidden focus:outline-none focus:ring-2 focus:ring-primary/40"
              onClick={(e) => { e.stopPropagation(); setPreviewImage(photo); }}
            >
              <StorageImage src={photo} alt="" className="w-full h-full object-cover" onClick={(e) => { e.stopPropagation(); setPreviewImage(photo); }} />
              <span className="absolute left-1 bottom-1 text-caption px-1 py-0.5 rounded-full bg-black/45 text-white opacity-0 group-hover/photo:opacity-100 transition-opacity">
                View
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdate(due.id, { photos: due.photos.filter((_, idx) => idx !== i) });
                }}
                className="absolute top-0 right-0 bg-black/55 text-white p-0.5 rounded-bl opacity-0 group-hover/photo:opacity-100"
              >
                <X size={8} />
              </button>
            </button>
          ))}
        </div>
      )}

      {/* Photo preview lightbox */}
      {previewImage && (
        <div
          className="fixed inset-0 z-[100] bg-black/70 flex items-center justify-center p-4"
          onClick={() => setPreviewImage(null)}
        >
          <button
            className="absolute top-4 right-4 text-white"
            onClick={(e) => { e.stopPropagation(); setPreviewImage(null); }}
          >
            <X size={20} />
          </button>
          <StorageImage
            src={previewImage}
            alt=""
            className="max-w-[90vw] max-h-[85vh] object-contain rounded-lg shadow-xl bg-white"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {/* Add link inline */}
      {showAddLink && (
        <div className="mt-2.5 space-y-1.5">
          <input value={newLinkUrl} onChange={e => setNewLinkUrl(e.target.value)} placeholder="https://..."
            className="w-full bg-secondary rounded-lg px-3 py-1.5 text-footnote focus:outline-none focus:ring-1 focus:ring-primary" autoFocus
            onKeyDown={e => { const ne = e.nativeEvent as KeyboardEvent; if (e.key === 'Enter' && !isImeEnter(ne)) void handleAddLink(); if (e.key === 'Escape') setShowAddLink(false); }} />
          <input value={newLinkLabel} onChange={e => setNewLinkLabel(e.target.value)} placeholder="Label (optional)"
            className="w-full bg-secondary rounded-lg px-3 py-1.5 text-footnote focus:outline-none focus:ring-1 focus:ring-primary"
            onKeyDown={e => { const ne = e.nativeEvent as KeyboardEvent; if (e.key === 'Enter' && !isImeEnter(ne)) void handleAddLink(); if (e.key === 'Escape') setShowAddLink(false); }} />
          <div className="flex gap-1.5">
            <button onClick={() => void handleAddLink()} className="text-primary" disabled={addingLink}><Check size={14} /></button>
            <button onClick={() => setShowAddLink(false)} className="text-muted-foreground"><X size={14} /></button>
          </div>
        </div>
      )}

      {/* Action buttons row — iOS-style: one bright primary (Today), the rest
          live as quiet ghost icons that only fade in on hover/focus. The goal
          is to STOP the card from looking like a button salad and let the
          title + primary CTA carry the visual weight. */}
      <div className="mt-2">
        <div className="flex items-center justify-between gap-2">
          {/* Left: primary CTA (Today / habit count) — the one thing the eye
              should land on. For non-habit dues this is the bright accent
              Today button; for habits it's the +1 counter. */}
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {isHabit ? (
              <>
                {isEditingCount ? (
                  <input
                    value={countDraft}
                    onChange={e => setCountDraft(e.target.value.replace(/[^\d]/g, ''))}
                    onBlur={() => {
                      if (!hasPerLinkCounts) {
                        setOptimisticHabitCount(Number(countDraft || 0));
                        void onSetHabitCount(due.id, Number(countDraft || 0));
                      }
                      setIsEditingCount(false);
                    }}
                    onKeyDown={e => {
                      if ((e.key === 'Enter' && !isImeEnter(e.nativeEvent))) {
                        if (!hasPerLinkCounts) {
                          setOptimisticHabitCount(Number(countDraft || 0));
                          void onSetHabitCount(due.id, Number(countDraft || 0));
                        }
                        setIsEditingCount(false);
                      }
                      if (e.key === 'Escape') {
                        setCountDraft(String(displayedHabitCount || 0));
                        setIsEditingCount(false);
                      }
                    }}
                    className="h-8 w-16 rounded-full bg-secondary px-3 text-footnote font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    autoFocus
                  />
                ) : (
                  !hasPerLinkCounts && (
                    <>
                      <button
                        onClick={() => {
                          setOptimisticHabitCount((optimisticHabitCount ?? due.totalCount) + 1);
                          void onIncrementHabitCount(due.id);
                        }}
                        className="h-8 px-3.5 rounded-full text-footnote font-semibold text-white shrink-0 transition-all hover:brightness-105 active:scale-[0.97]"
                        style={{
                          backgroundColor: accentColor,
                          boxShadow: `0 2px 8px ${accentColor}30`,
                        }}
                      >
                        +1 · {displayedHabitCount}
                      </button>
                      <button
                        onClick={() => { setCountDraft(String(displayedHabitCount || 0)); setIsEditingCount(true); }}
                        aria-label="Edit count"
                        className="h-7 w-7 rounded-full text-muted-foreground/45 hover:text-foreground hover:bg-secondary flex items-center justify-center transition-colors shrink-0 opacity-0 group-hover:opacity-100 focus:opacity-100"
                      >
                        {/* "#", not a second pencil: the pencil on the right renames. */}
                        <Hash size={12} />
                      </button>
                    </>
                  )
                )}
              </>
            ) : due.is_completed ? (
              /* Done: the row's ring brings it back; no second "Completed" control here. */
              null
            ) : justAdded ? (
              <span className={cn(todayPillClass, 'cursor-default')}>
                <Check size={13} strokeWidth={2.5} />
                {t('dues.addedToToday')}
              </span>
            ) : due.steps.length > 0 && due.steps.some(s => !s.is_completed) ? (
              <Popover>
                <PopoverTrigger asChild>
                  <button type="button" className={todayPillClass}>
                    <CalendarPlus size={13} strokeWidth={2.2} />
                    {todayLabel}
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-60 p-2 space-y-1" align="start">
                  <button onClick={() => onAddToToday(due.id)}
                    className="w-full flex items-center gap-2 px-2 py-2 rounded-lg text-footnote hover:bg-secondary transition-colors text-foreground font-medium">
                    <Target size={13} className="text-muted-foreground" />{due.title}
                  </button>
                  <div className="border-t border-border/50 my-1" />
                  <p className="text-caption text-muted-foreground/50 px-2 py-0.5">{t('dues.steps')}</p>
                  {due.steps.filter(s => !s.is_completed).map(step => (
                    <button key={step.id} onClick={() => onAddToToday(due.id, step.title)}
                      className="w-full flex items-center gap-2 px-2 py-2 rounded-lg text-footnote hover:bg-secondary transition-colors text-muted-foreground">
                      <div className="w-2.5 h-2.5 rounded-full border-2 flex-shrink-0" style={{ borderColor: accentColor }} />
                      {step.title}
                    </button>
                  ))}
                </PopoverContent>
              </Popover>
            ) : (
              <button type="button" onClick={() => onAddToToday(due.id)} className={todayPillClass}>
                <CalendarPlus size={13} strokeWidth={2.2} />
                {todayLabel}
              </button>
            )}
            {/* Completing lives on the row's round ring only: no second (square) checkbox here. */}
          </div>

          {/* Right: quiet utility cluster. Default state = nearly invisible
              (just opacity-30 ghosted icons). Hover/focus brings them up to
              full visibility. This is the iOS / macOS Finder pattern —
              secondary actions exist but never compete with the primary CTA. */}
          <div className="flex shrink-0 items-center gap-1">
            {confirmDelete ? (
              <div className="flex items-center gap-2.5">
                <span className="text-footnote text-muted-foreground">{zh ? '删除？' : 'Delete?'}</span>
                <button type="button" onClick={() => onDelete(due.id)} className="text-footnote font-medium text-destructive">{zh ? '删除' : 'Delete'}</button>
                <button type="button" onClick={() => setConfirmDelete(false)} className="text-footnote text-muted-foreground hover:text-foreground">{zh ? '取消' : 'Cancel'}</button>
              </div>
            ) : (
              <>
                {/* Reminder bell — quiet unless ACTIVE, in which case it pops out
                    of the hover-only group with a primary tint. */}
                <Popover open={showReminderPopover} onOpenChange={setShowReminderPopover}>
                  <PopoverTrigger asChild>
                    <button
                      aria-label={t('dues.reminders')}
                      className={cn(
                        quietIconClass,
                        hasActiveReminder && "text-primary hover:text-primary"
                      )}
                    >
                      {hasActiveReminder ? <Bell size={14} /> : <BellOff size={14} />}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-56 p-3 space-y-2" align="end">
                    <p className="text-footnote font-medium text-foreground mb-1">{t('dues.reminders')}</p>
                    {cardReminders.map(r => (
                      <div key={r.id} className={cn("flex items-center justify-between gap-2 text-footnote", !r.is_active && "opacity-60")}>
                        <span className="flex min-w-0 items-center gap-1.5">
                          {r.reminder_type === 'email' ? <Mail size={12} /> : <Bell size={12} />}
                          <span className="truncate">{formatReminderText(r)}</span>
                        </span>
                        <ReminderActiveSwitch
                          active={r.is_active}
                          onToggle={() => onToggleReminder(r.id)}
                          label={r.is_active ? t('dues.reminderDisable') : t('dues.reminderEnable')}
                        />
                        <button onClick={() => onRemoveReminder(r.id)} aria-label={t('dues.reminderRemove')} className="text-muted-foreground hover:text-destructive"><X size={12} /></button>
                      </div>
                    ))}
                    {hasDeadline ? (
                      <>
                        <p className="text-footnote text-muted-foreground">{t('dues.reminderBrowser')}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {REMINDER_PRESETS.map(p => (
                            <button key={p.minutes} onClick={() => { onUpsertReminder(due.id, 'browser', p.minutes); }}
                              className="px-2.5 py-1 rounded-lg text-footnote bg-secondary hover:bg-secondary/80 transition-colors">{p.label}</button>
                          ))}
                        </div>
                        <p className="text-footnote text-muted-foreground">{t('dues.reminderEmail')}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {REMINDER_PRESETS.map(p => (
                            <button key={p.minutes} onClick={() => { onUpsertReminder(due.id, 'email', p.minutes); }}
                              className="px-2.5 py-1 rounded-lg text-footnote bg-secondary hover:bg-secondary/80 transition-colors">{p.label}</button>
                          ))}
                        </div>
                      </>
                    ) : (
                      <>
                        <p className="text-footnote text-muted-foreground">{t('dues.reminderRecurring')}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {HABIT_PRESETS.map(p => (
                            <button key={p.days} onClick={() => { onUpsertReminder(due.id, 'browser', 0, true, p.days); }}
                              className="px-2.5 py-1 rounded-lg text-footnote bg-secondary hover:bg-secondary/80 transition-colors">{p.label}</button>
                          ))}
                        </div>
                      </>
                    )}
                  </PopoverContent>
                </Popover>

                {/* Date, rename, attach (+), delete: quiet muted icons, always there (a phone has no hover). */}
                {!isHabit && (
                  <button
                    type="button"
                    onClick={openDateEditor}
                    aria-label={hasDeadline ? (zh ? '修改日期' : 'Change date') : t('dues.addDeadline')}
                    className={quietIconClass}
                  >
                    <Calendar size={14} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => { setEditTitle(due.title); setIsEditingTitle(true); }}
                  aria-label={zh ? '重命名' : 'Rename'}
                  className={quietIconClass}
                >
                  <Pencil size={13} />
                </button>
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      aria-label="Add attachment"
                      className={quietIconClass}
                    >
                      <Plus size={15} strokeWidth={2.2} />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-52 p-1.5" align="end">
                    <button
                      onClick={() => setShowAddLink(true)}
                      className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-footnote text-foreground hover:bg-secondary transition-colors"
                    >
                      <Link size={14} className="text-muted-foreground" />
                      <span>{t('dues.link')}</span>
                    </button>
                    <button
                      onClick={() => photoInputRef.current?.click()}
                      className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-footnote text-foreground hover:bg-secondary transition-colors"
                    >
                      <Camera size={14} className="text-muted-foreground" />
                      <span>{t('dues.photo')}</span>
                    </button>
                  </PopoverContent>
                </Popover>

                {/* The habit sheet has its own "Delete habit" line: no second trash there. */}
                {!bare && (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    aria-label="Delete"
                    className={cn(quietIconClass, "hover:text-destructive")}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
