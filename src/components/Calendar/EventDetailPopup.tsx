import { useEffect, useState, useMemo } from 'react';
import { format, parseISO } from 'date-fns';
import { X, MapPin, Pencil, Trash2, Check, Bell, Link, Plus } from 'lucide-react';
import { cn, isImeEnter } from '@/lib/utils';
import { useLanguage } from '@/hooks/useLanguage';
import { useReminders } from '@/hooks/useReminders';
import { useWorkTypes } from '@/hooks/useWorkTypes';
import { WorkType, WORK_TYPE_META, workTypeLabel } from '@/lib/workType';
import { StorageImage } from "@/components/StorageImage";
import { formatClockTime, formatShortDate } from '@/lib/timeFormat';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Dialog, DialogOverlay, DialogPortal } from '@/components/ui/dialog';
import { SheetShell } from '@/components/sheet/SheetShell';
import { DUR } from '@/lib/motion';

export interface CalendarEvent {
  id: string;
  title: string;
  startHour: number;
  startMinute: number;
  durationMinutes: number;
  type: 'moment' | 'todo' | 'imported';
  emoji?: string;
  photos?: string[];
  location?: string;
  description?: string;
  tags?: string[];
}

interface EventDetailPopupProps {
  /** The event to show. Null (or `open` false) closes the card with its exit animation. */
  event: CalendarEvent | null;
  /** Defaults to `event != null`. */
  open?: boolean;
  eventDate?: string; // 'yyyy-MM-dd' — needed for absolute reminder times
  onClose: () => void;
  onDelete?: (id: string, type: 'moment' | 'todo' | 'imported') => void;
  onRename?: (id: string, type: 'moment' | 'todo' | 'imported', newTitle: string) => void;
  /** When given, tapping a thumbnail hands the photos to the caller's viewer instead of the popup's own. */
  onOpenPhoto?: (photos: string[], index: number) => void;
}

function formatDuration(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? (m > 0 ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}

function isUrl(s: string) {
  return /^https?:\/\//i.test(s.trim());
}

const REMINDER_PRESETS = [
  { label: '10m', minutes: 10 },
  { label: '30m', minutes: 30 },
  { label: '1h', minutes: 60 },
  { label: '3h', minutes: 180 },
];

/** The card stays mounted this long after it closes, so the sheet / dialog can play its exit. */
const EXIT_HOLD_MS = DUR.sheetClose + 140;

/**
 * Keep the event card mounted through its close animation. Callers used to
 * render it only while an event was selected, so vaul / Radix never saw
 * open=false and the card vanished in one frame (smoothness audit #3). The last
 * event (and its date) is held until the exit has played.
 */
export function EventDetailPopup({ event, open = event != null, eventDate, ...rest }: EventDetailPopupProps) {
  const [held, setHeld] = useState<{ event: CalendarEvent; eventDate?: string } | null>(event ? { event, eventDate } : null);
  if (open && event && (held?.event !== event || held.eventDate !== eventDate)) setHeld({ event, eventDate });
  useEffect(() => {
    if (open) return;
    const timer = window.setTimeout(() => setHeld(null), EXIT_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [open]);
  if (!held) return null;
  return <EventDetailCard key={held.event.id} event={held.event} eventDate={held.eventDate} open={open && event != null} {...rest} />;
}

function EventDetailCard({ event, open, eventDate, onClose, onDelete, onRename, onOpenPhoto }: Omit<EventDetailPopupProps, 'event' | 'open'> & { event: CalendarEvent; open: boolean }) {
  const { lang } = useLanguage();
  // Back closes it through the shared sheet's root (useBackClosableRoot).
  const { reminders, addReminderAt, deleteReminder, toggleReminder } = useReminders();
  const { getWorkType, setWorkType } = useWorkTypes();
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(event.title);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showWorkTypeMenu, setShowWorkTypeMenu] = useState(false);
  const [showReminderPanel, setShowReminderPanel] = useState(false);
  const [customMinutes, setCustomMinutes] = useState('');
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null);

  const startTime = formatClockTime(new Date(2000, 0, 1, event.startHour, event.startMinute));
  const endMin = event.startHour * 60 + event.startMinute + event.durationMinutes;
  const endTime = event.durationMinutes > 0
    ? formatClockTime(new Date(2000, 0, 1, Math.floor(endMin / 60) % 24, endMin % 60))
    : null;

  const workType = event.type === 'imported'
    ? null
    : getWorkType({ entity: event.type, id: event.id, title: event.title, tags: event.tags });

  // Reminders associated with this event (by title)
  const eventReminders = useMemo(
    () => reminders.filter(r => r.title === event.title),
    [reminders, event.title]
  );

  const handleSave = () => {
    if (editTitle.trim() && editTitle.trim() !== event.title) {
      onRename?.(event.id, event.type, editTitle.trim());
    }
    setIsEditing(false);
  };

  const handleDelete = () => {
    onDelete?.(event.id, event.type);
    onClose();
  };

  const addReminderMinutesBefore = async (minutes: number) => {
    if (!eventDate) return;
    const eventStart = new Date(`${eventDate}T${String(event.startHour).padStart(2, '0')}:${String(event.startMinute).padStart(2, '0')}:00`);
    const at = new Date(eventStart.getTime() - minutes * 60 * 1000);
    if (at < new Date()) return; // already in the past
    await addReminderAt(event.title, at, `${minutes < 60 ? `${minutes}m` : `${minutes / 60}h`} before event`, 'browser');
  };

  const handleCustomAdd = async () => {
    const mins = parseInt(customMinutes, 10);
    if (!isNaN(mins) && mins > 0) {
      await addReminderMinutesBefore(mins);
      setCustomMinutes('');
    }
  };

  // Render description: if it looks like a URL, show as clickable link
  const renderDescription = (desc: string) => {
    const parts = desc.split(/(\s+)/);
    return parts.map((part, i) =>
      isUrl(part) ? (
        <a
          key={i}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline underline-offset-2 break-all hover:opacity-80 transition-opacity"
          onClick={e => e.stopPropagation()}
        >
          {part}
        </a>
      ) : part
    );
  };

  return (
    // The shared sheet (pm audit #37): title + borderless ×, Esc / swipe down /
    // a tap outside close it, focus stays inside while it is open.
    <SheetShell
      open={open}
      onOpenChange={(o) => { if (!o) onClose(); }}
      testId="event-detail-popup"
      label={event.title}
      desktopWidthClassName="w-[min(400px,calc(100vw-2rem))]"
      title={isEditing ? (
        <span className="flex items-center gap-2">
          <input
            value={editTitle}
            onChange={e => setEditTitle(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !isImeEnter(e.nativeEvent)) handleSave();
              // Esc leaves the rename, not the sheet.
              if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setIsEditing(false); setEditTitle(event.title); }
            }}
            aria-label={lang === 'zh' ? '标题' : 'Title'}
            className="min-w-0 flex-1 rounded-lg bg-secondary/50 px-3 py-1.5 text-body font-normal focus:outline-none focus:ring-1 focus:ring-primary/30"
            autoFocus
          />
          <button type="button" onClick={handleSave} aria-label={lang === 'zh' ? '保存' : 'Save'} className="rounded-lg bg-primary p-1.5 text-primary-foreground transition-colors hover:bg-primary/90">
            <Check size={14} />
          </button>
        </span>
      ) : onRename ? (
        <button type="button" onClick={() => { setIsEditing(true); setEditTitle(event.title); }} className="text-left transition-colors hover:text-primary/80">
          {event.title}
        </button>
      ) : event.title}
    >
      <div className="space-y-3 px-5 pb-2">
        <div className="flex items-center gap-2">
          {event.emoji && <span className="text-xl">{event.emoji}</span>}
          <span className={cn(
            "text-xs px-2 py-0.5 rounded-full font-medium",
            event.type === 'todo' ? "bg-primary/15 text-primary" : event.type === 'imported' ? "bg-accent text-accent-foreground" : "bg-primary/10 text-primary/80"
          )}>
            {event.type === 'todo' ? (lang === 'zh' ? '任务' : 'Task') : event.type === 'imported' ? (lang === 'zh' ? '日历' : 'Calendar') : (lang === 'zh' ? '瞬间' : 'Moment')}
          </span>
        </div>

        {/* Time */}
        <p className="text-sm text-muted-foreground tabular-nums">
          {startTime}{endTime && ` – ${endTime}`}
          {event.durationMinutes > 0 && <span data-testid="event-duration">{` · ${formatDuration(event.durationMinutes)}`}</span>}
        </p>

        {workType && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowWorkTypeMenu(prev => !prev)}
              className="rounded-full px-3 py-1 text-xs font-medium transition-colors hover:brightness-[0.98]"
              style={{ color: WORK_TYPE_META[workType].color, backgroundColor: WORK_TYPE_META[workType].bg }}
            >
              {workTypeLabel(workType, lang)}
            </button>
            {showWorkTypeMenu && (
              <div className="mt-2 w-fit min-w-[180px] rounded-2xl border border-border bg-card p-2 shadow-xl">
                <p className="px-2 pb-1 text-caption text-muted-foreground/55">{lang === 'zh' ? '任务类型' : 'Task Type'}</p>
                <div className="space-y-1">
                  {(['deep', 'shallow', 'admin', 'errand', 'recovery'] as WorkType[]).map((type) => {
                    const meta = WORK_TYPE_META[type];
                    const active = workType === type;
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() => { setWorkType(event.type as 'todo' | 'moment', event.id, type); setShowWorkTypeMenu(false); }}
                        className={cn('flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition-colors', active ? 'bg-secondary/70' : 'hover:bg-secondary/50')}
                      >
                        <span className="font-medium" style={{ color: meta.color }}>{workTypeLabel(type, lang)}</span>
                        {active && <Check size={12} className="text-muted-foreground" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Location */}
        {event.location && (
          <p className="text-sm text-muted-foreground flex items-center gap-1">
            <MapPin size={12} />{event.location}
          </p>
        )}

        {/* Description / links */}
        {event.description && (
          <div className="text-sm text-muted-foreground leading-relaxed">
            {renderDescription(event.description)}
          </div>
        )}

        {/* Photos */}
        {event.photos && event.photos.length > 0 && (
          <div className="grid grid-cols-3 gap-1.5">
            {event.photos.map((photo, i) => (
              <button key={i} type="button" onClick={() => (onOpenPhoto ? onOpenPhoto(event.photos ?? [], i) : setSelectedPhoto(photo))} className="overflow-hidden rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30">
                <StorageImage src={photo} alt="" className="w-full aspect-square object-cover rounded-lg transition-transform hover:scale-[1.03]" />
              </button>
            ))}
          </div>
        )}

        {/* Reminders panel */}
        {showReminderPanel && (
          <div className="rounded-xl border border-border/60 bg-secondary/30 p-3 space-y-2.5">
            <p className="text-caption font-medium text-muted-foreground/70">
              {lang === 'zh' ? '提醒' : 'Reminders'}
            </p>

            {/* Existing reminders */}
            {eventReminders.length > 0 && (
              <div className="space-y-1.5">
                {eventReminders.map(r => (
                  <div key={r.id} className={cn("flex items-center justify-between gap-2 text-xs", !r.is_active && "opacity-55")}>
                    <div className="flex items-center gap-1.5 text-foreground/70 min-w-0">
                      <Bell size={10} className="flex-shrink-0 text-primary/60" />
                      <span className="truncate">{`${formatShortDate(parseISO(r.next_reminder_at), lang)}, ${formatClockTime(parseISO(r.next_reminder_at))}`}</span>
                      {r.description && <span className="text-muted-foreground/50 truncate">· {r.description}</span>}
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={r.is_active}
                      aria-label={r.is_active ? (lang === 'zh' ? '关闭提醒' : 'Disable reminder') : (lang === 'zh' ? '打开提醒' : 'Enable reminder')}
                      onClick={() => { void toggleReminder(r.id); }}
                      className={cn('relative h-4 w-7 shrink-0 rounded-full transition-colors', r.is_active ? 'bg-primary' : 'bg-muted')}
                    >
                      <span className={cn('absolute top-0.5 h-3 w-3 rounded-full bg-white shadow transition-transform', r.is_active ? 'translate-x-3' : 'translate-x-0.5')} />
                    </button>
                    <button
                      onClick={() => deleteReminder(r.id)}
                      className="flex-shrink-0 p-0.5 rounded text-muted-foreground/50 hover:text-destructive transition-colors"
                    >
                      <X size={11} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Add presets */}
            {eventDate ? (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {REMINDER_PRESETS.map(p => (
                    <button
                      key={p.minutes}
                      onClick={() => addReminderMinutesBefore(p.minutes)}
                      className="px-2.5 py-1 rounded-lg text-xs bg-card border border-border hover:bg-secondary transition-colors"
                    >
                      {p.label} {lang === 'zh' ? '前' : 'before'}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min="1"
                    placeholder={lang === 'zh' ? '自定义分钟' : 'custom min'}
                    value={customMinutes}
                    onChange={e => setCustomMinutes(e.target.value)}
                    onKeyDown={e => { if ((e.key === 'Enter' && !isImeEnter(e.nativeEvent))) handleCustomAdd(); }}
                    className="flex-1 text-xs px-2.5 py-1.5 rounded-lg bg-card border border-border focus:outline-none focus:ring-1 focus:ring-primary/30 min-w-0"
                  />
                  <button
                    onClick={handleCustomAdd}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs bg-primary/10 text-primary hover:bg-primary/20 transition-colors flex-shrink-0"
                  >
                    <Plus size={11} />
                    {lang === 'zh' ? '添加' : 'Add'}
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground/50">{lang === 'zh' ? '无法确定事件日期' : 'Event date unknown — open from calendar view'}</p>
            )}
          </div>
        )}

        {/* Action buttons */}
        <div className="flex items-center gap-2 pt-2 border-t border-border/30 flex-wrap">
          {onRename && !isEditing && (
            <button
              onClick={() => { setIsEditing(true); setEditTitle(event.title); }}
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
            >
              <Pencil size={12} />
              {lang === 'zh' ? '编辑' : 'Edit'}
            </button>
          )}

          {/* Reminder toggle */}
          <button
            onClick={() => setShowReminderPanel(p => !p)}
            className={cn(
              "flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg transition-colors",
              (showReminderPanel || eventReminders.some(r => r.is_active))
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-secondary hover:text-foreground"
            )}
          >
            <Bell size={12} />
            {eventReminders.some(r => r.is_active)
              ? `${eventReminders.filter(r => r.is_active).length} ${lang === 'zh' ? '个提醒' : 'reminder' + (eventReminders.filter(r => r.is_active).length > 1 ? 's' : '')}`
              : (lang === 'zh' ? '提醒' : 'Remind')}
          </button>

          {/* Open link shortcut */}
          {event.description && isUrl(event.description.split(/\s/)[0]) && (
            <a
              href={event.description.split(/\s/)[0]}
              target="_blank"
              rel="noopener noreferrer"
              onClick={e => e.stopPropagation()}
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
            >
              <Link size={12} />
              {lang === 'zh' ? '打开链接' : 'Open link'}
            </a>
          )}

          {onDelete && (
            showDeleteConfirm ? (
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-destructive">{lang === 'zh' ? '确认删除？' : 'Delete?'}</span>
                <button onClick={handleDelete} className="text-xs px-2 py-1 rounded-md bg-destructive text-destructive-foreground hover:bg-destructive/90 transition-colors">
                  {lang === 'zh' ? '确认' : 'Yes'}
                </button>
                <button onClick={() => setShowDeleteConfirm(false)} className="text-xs px-2 py-1 rounded-md text-muted-foreground hover:bg-secondary transition-colors">
                  {lang === 'zh' ? '取消' : 'No'}
                </button>
              </div>
            ) : (
              <button
                onClick={() => setShowDeleteConfirm(true)}
                className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg text-destructive/70 hover:bg-destructive/10 hover:text-destructive transition-colors"
              >
                <Trash2 size={12} />
                {lang === 'zh' ? '删除' : 'Delete'}
              </button>
            )
          )}
        </div>
      </div>

      {/* The photo opens in its own layer above the sheet; Esc or Back closes only the photo. */}
      <Dialog open={!!selectedPhoto} onOpenChange={(o) => { if (!o) setSelectedPhoto(null); }}>
        <DialogPortal>
          <DialogOverlay className="z-[220] bg-black/72 backdrop-blur-none" />
          <DialogPrimitive.Content
            aria-label={lang === 'zh' ? '照片' : 'Photo'}
            aria-describedby={undefined}
            className="fixed inset-0 z-[221] flex items-center justify-center p-6 outline-none"
            onClick={() => setSelectedPhoto(null)}
          >
            <DialogPrimitive.Title className="sr-only">{lang === 'zh' ? '照片' : 'Photo'}</DialogPrimitive.Title>
            <button type="button" onClick={() => setSelectedPhoto(null)} aria-label={lang === 'zh' ? '关闭照片' : 'Close photo'} className="absolute right-5 top-5 rounded-full bg-white/12 p-2 text-white/90 transition-colors hover:bg-white/20">
              <X size={18} />
            </button>
            {selectedPhoto && <StorageImage src={selectedPhoto} alt="" className="max-h-[88vh] max-w-[88vw] rounded-2xl object-contain shadow-2xl" onClick={(e) => e.stopPropagation()} />}
          </DialogPrimitive.Content>
        </DialogPortal>
      </Dialog>
    </SheetShell>
  );
}
