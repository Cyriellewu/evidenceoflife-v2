import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { DoodleEmoji, DoodleTagLabel } from '@/components/DoodleEmoji';
import { format, parseISO } from 'date-fns';
import { Check, Clock, Clock3, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DoodleCheck } from '@/components/DoodleCircle';
import { useLanguage } from '@/hooks/useLanguage';
import { Moment } from '@/types';
import { StorageImage } from '@/components/StorageImage';
import { ReplayDoodle } from './RecapSticker';
import { ImportedEvent } from '@/hooks/useImportedEvents';
import { supabase } from '@/integrations/supabase/client';
import {
  buildTimerSpanISO,
  getImportedEventEffectiveStart,
  getImportedEventEffectiveEnd,
  parseSubtitleDetail,
  buildLocalLifeReplay,
  buildReplayEvents,
  pickReplayLang,
  replayStoryMatchesLang,
  sortReplayEvents,
} from './todayHelpers';

/** The small hand-drawn tick on a completed task in the Recap stream. */
export function RecapDoneMark() {
  return <DoodleCheck animate={false} strokeWidth={2.6} className="h-[10px] w-[10px]" />;
}

export const recapTimeInputClassName = "min-h-8 w-[84px] rounded-lg border border-border/35 bg-[hsl(var(--surface-soft))] px-2 py-1 text-center tabular-nums text-subhead tracking-[-0.03em] text-foreground shadow-[inset_0_1px_0_hsl(var(--surface-contrast)/0.65)] focus:outline-none focus:ring-1 focus:ring-primary/35 [&::-webkit-calendar-picker-indicator]:hidden";

/* ── Moment Timer Summary ── */
export function MomentTimerSummary({ title, elapsed, startedAt, onConfirm, onCancel }: {
  title: string;
  elapsed: number;
  startedAt: string;
  onConfirm: (data: { startTime: string; endTime: string }) => void;
  onCancel: () => void;
}) {
  const { lang } = useLanguage();
  const startDate = new Date(startedAt);
  const endDate = new Date();
  const [startTime, setStartTime] = useState(format(startDate, 'HH:mm'));
  const [endTime, setEndTime] = useState(format(endDate, 'HH:mm'));
  const hrs = Math.floor(elapsed / 3600);
  const mins = Math.floor((elapsed % 3600) / 60);
  const secs = elapsed % 60;
  const pad = (n: number) => String(n).padStart(2, '0');

  return (
    <div className="fixed inset-0 z-50 bg-background/95 backdrop-blur-sm flex items-center justify-center animate-fade-in">
      <div className="w-[320px] bg-card border border-border rounded-2xl p-6 space-y-5 shadow-xl">
        <div className="text-center space-y-1">
          <p className="text-xs text-muted-foreground/60">{lang === 'zh' ? '本段完成' : 'Session complete'}</p>
          <p className="text-base font-medium text-foreground">{title}</p>
        </div>
        <div className="text-center">
          <span className="text-3xl tabular-nums font-light text-foreground/40">
            {hrs > 0 ? `${pad(hrs)}:` : ''}{pad(mins)}:{pad(secs)}
          </span>
        </div>
        <div className="flex items-center justify-center gap-3">
          <input type="time" value={startTime} onChange={e => setStartTime(e.target.value)} className="bg-secondary rounded-lg px-2 py-1 text-sm tabular-nums text-center w-24 focus:outline-none focus:ring-1 focus:ring-primary" />
          <span className="text-muted-foreground text-sm">→</span>
          <input type="time" value={endTime} onChange={e => setEndTime(e.target.value)} className="bg-secondary rounded-lg px-2 py-1 text-sm tabular-nums text-center w-24 focus:outline-none focus:ring-1 focus:ring-primary" />
        </div>
        <div className="flex items-center gap-3 justify-center pt-1">
          <button onClick={onCancel} aria-label={lang === 'zh' ? '放弃' : 'Discard'} className="w-12 h-12 rounded-full border border-border/50 flex items-center justify-center text-muted-foreground hover:text-destructive transition-colors"><X size={20} /></button>
          <button onClick={() => onConfirm({ startTime, endTime })} aria-label={lang === 'zh' ? '确认' : 'Confirm'} className="w-12 h-12 rounded-full bg-primary text-primary-foreground flex items-center justify-center hover:opacity-90 transition-opacity"><Check size={20} /></button>
        </div>
      </div>
    </div>
  );
}

/* ── Moment time editor (start/end times) ── */
export function MomentTimeEditor({ moment, onEditMoment }: { moment: Moment; onEditMoment?: (id: string, data: Partial<Moment>) => void }) {
  const { lang } = useLanguage();
  const [isEditing, setIsEditing] = useState(false);
  const [editStart, setEditStart] = useState('');
  const [editEnd, setEditEnd] = useState('');

  const handleStartEdit = () => {
    const now = format(new Date(), 'HH:mm');
    const start = moment.timer_started_at ? format(parseISO(moment.timer_started_at), 'HH:mm') : now;
    const end = moment.timer_ended_at ? format(parseISO(moment.timer_ended_at), 'HH:mm') : now;
    setEditStart(start);
    setEditEnd(end);
    setIsEditing(true);
  };

  const handleSave = () => {
    if (!onEditMoment) return;
    const span = buildTimerSpanISO(editStart, editEnd, {
      anchorISO: moment.timer_started_at,
      fallbackDateStr: format(parseISO(moment.date || moment.createdAt), 'yyyy-MM-dd'),
    });
    if (!span) return;
    onEditMoment(moment.id, { timer_started_at: span.startISO, timer_ended_at: span.endISO, timer_seconds: span.seconds } as Partial<Moment>);
    setIsEditing(false);
  };

  if (isEditing) {
    return (
      <div className="flex items-center gap-1.5" onClick={e => e.stopPropagation()}>
        <input type="time" value={editStart} onChange={e => e.target.value && setEditStart(e.target.value)} className={recapTimeInputClassName} aria-label={lang === 'zh' ? '开始时间' : 'Start time'} />
        <span className="text-muted-foreground text-xs">→</span>
        <input type="time" value={editEnd} onChange={e => e.target.value && setEditEnd(e.target.value)} className={recapTimeInputClassName} aria-label={lang === 'zh' ? '结束时间' : 'End time'} />
        <button onClick={handleSave} aria-label={lang === 'zh' ? '保存' : 'Save'} className="text-primary hover:text-primary/80"><Check size={12} /></button>
        <button onClick={() => setIsEditing(false)} aria-label={lang === 'zh' ? '取消' : 'Cancel'} className="text-muted-foreground hover:text-destructive"><X size={12} /></button>
      </div>
    );
  }

  if (moment.timer_started_at && moment.timer_ended_at) {
    return (
      <span
        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-secondary/40 px-2.5 text-footnote tabular-nums text-muted-foreground cursor-pointer hover:text-foreground transition-colors"
        onClick={handleStartEdit}
      >
        <Clock size={13} className="flex-shrink-0" />
        {format(parseISO(moment.timer_started_at), 'HH:mm')} → {format(parseISO(moment.timer_ended_at), 'HH:mm')}
        {moment.timer_seconds != null && moment.timer_seconds > 0 && ` (${Math.floor(moment.timer_seconds / 60)}m)`}
      </span>
    );
  }

  if (moment.timer_started_at && !moment.timer_ended_at) {
    return (
      <span
        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-secondary/40 px-2.5 text-footnote tabular-nums text-muted-foreground cursor-pointer hover:text-foreground transition-colors"
        onClick={handleStartEdit}
      >
        <Clock size={13} className="flex-shrink-0" />
        {format(parseISO(moment.timer_started_at), 'HH:mm')}
      </span>
    );
  }

  return null;
}

export function ImportedEventTimeEditor({ event, onUpdate }: { event: ImportedEvent; onUpdate?: (id: string, data: Partial<ImportedEvent>) => void }) {
  const { lang } = useLanguage();
  const [isEditing, setIsEditing] = useState(false);
  const [editStart, setEditStart] = useState('');
  const [editEnd, setEditEnd] = useState('');
  const start = parseISO(getImportedEventEffectiveStart(event));
  const endIso = getImportedEventEffectiveEnd(event);
  const end = endIso ? parseISO(endIso) : null;

  const handleStartEdit = () => {
    setEditStart(format(start, 'HH:mm'));
    setEditEnd(end ? format(end, 'HH:mm') : format(start, 'HH:mm'));
    setIsEditing(true);
  };

  const handleSave = () => {
    if (!onUpdate) return;
    const effectiveStart = getImportedEventEffectiveStart(event);
    const span = buildTimerSpanISO(editStart, editEnd, {
      anchorISO: effectiveStart,
      fallbackDateStr: format(start, 'yyyy-MM-dd'),
    });
    if (!span) return;
    const hasTimerOverride = Boolean(event.timer_started_at || event.timer_ended_at || (event.timer_seconds ?? 0) > 0);
    if (hasTimerOverride) {
      onUpdate(event.id, {
        timer_started_at: span.startISO,
        timer_ended_at: span.endISO,
        timer_seconds: span.seconds,
      });
    } else {
      onUpdate(event.id, { start_time: span.startISO, end_time: span.endISO });
    }
    setIsEditing(false);
  };

  if (isEditing) {
    return (
      <div className="flex items-center gap-1.5" onClick={e => e.stopPropagation()}>
        <input type="time" value={editStart} onChange={e => e.target.value && setEditStart(e.target.value)} className={recapTimeInputClassName} aria-label={lang === 'zh' ? '开始时间' : 'Start time'} />
        <span className="text-muted-foreground text-xs">→</span>
        <input type="time" value={editEnd} onChange={e => e.target.value && setEditEnd(e.target.value)} className={recapTimeInputClassName} aria-label={lang === 'zh' ? '结束时间' : 'End time'} />
        <button onClick={handleSave} aria-label={lang === 'zh' ? '保存' : 'Save'} className="text-primary hover:text-primary/80"><Check size={12} /></button>
        <button onClick={() => setIsEditing(false)} aria-label={lang === 'zh' ? '取消' : 'Cancel'} className="text-muted-foreground hover:text-destructive"><X size={12} /></button>
      </div>
    );
  }

  return (
    <button
      aria-label={lang === 'zh' ? '修改时间' : 'Edit event time'}
      className="inline-flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground/40 transition-colors hover:bg-muted/50 hover:text-muted-foreground"
      onClick={handleStartEdit}
      title={lang === 'zh' ? '修改时间' : 'Edit event time'}
    >
      <Clock3 size={12} />
    </button>
  );
}

/* ── Life Replay: AI-generated daily narrative ── */
// localOnly builds the story on-device and never calls the life-replay edge
// function (used on mobile, where the card is new and shouldn't add AI cost).
export function LifeReplay({ items, lang, dateKey, localOnly = false, className = 'mb-4' }: { items: { type: string; time: Date; endTime?: Date; isPlanOutline?: boolean; data: { title?: string; text?: string | null; emoji?: string | null } }[]; lang: string; dateKey: string; localOnly?: boolean; className?: string }) {
  const { t } = useLanguage();
  const [story, setStory] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  // null = automatic (follows the UI language).
  const [storyLang, setStoryLang] = useState<'zh' | 'en' | null>(null);
  const lastDateKey = useRef(dateKey);
  const autoTriggered = useRef(false);

  // Reset story when switching dates
  useEffect(() => {
    if (dateKey !== lastDateKey.current) {
      setStory(null);
      setError(false);
      autoTriggered.current = false;
      lastDateKey.current = dateKey;
    }
  }, [dateKey]);

  // The story's language: the UI language, unless the person flipped the toggle. Moment titles stay as written.
  const replayLang = storyLang ?? pickReplayLang([], lang);
  const events = useMemo(() => buildReplayEvents(items, replayLang), [items, replayLang]);
  const localStory = useMemo(
    () => (localOnly ? buildLocalLifeReplay(events, lang, replayLang, dateKey) : null),
    [localOnly, events, lang, replayLang],
  );

  const generate = useCallback(async (target: 'zh' | 'en' = replayLang) => {
    if (localOnly || events.length < 3 || loading) return;
    const targetEvents = target === replayLang ? events : buildReplayEvents(items, target);
    setLoading(true);
    setError(false);
    try {
      const { data, error: fnError } = await supabase.functions.invoke('life-replay', {
        // Story language follows the UI language, unless the person switched
        // it with the translate toggle. Moment titles stay as written.
        body: { events: targetEvents, lang: target },
      });
      if (fnError) throw fnError;
      // A story in the other language (the model sometimes drifts) gives way to the one-language template.
      setStory(data?.story && replayStoryMatchesLang(data.story, target) ? data.story : buildLocalLifeReplay(targetEvents, lang, target, dateKey));
    } catch {
      const fallbackStory = buildLocalLifeReplay(targetEvents, lang, target, dateKey);
      if (fallbackStory) {
        setStory(fallbackStory);
        setError(false);
      } else {
        setError(true);
      }
    } finally {
      setLoading(false);
    }
  }, [events, items, lang, loading, localOnly, replayLang]);

  // Auto-generate when there are enough events
  useEffect(() => {
    if (localOnly) return;
    if (events.length >= 3 && !story && !loading && !error && !autoTriggered.current) {
      autoTriggered.current = true;
      generate();
    }
  }, [events.length, story, loading, error, localOnly]);

  if (events.length < 3) return null;
  if (localOnly && !localStory) return null;

  // The stamp on the note's last line: the day it is about, in the story's language.
  const [y, m, d] = dateKey.split('-').map(Number);
  const stamp = y && m && d ? (replayLang === 'zh' ? `${m}月${d}日` : format(new Date(y, m - 1, d), 'MMM d')) : '';
  const body = localOnly ? localStory : story && !loading ? story : null;

  return (
    <div
      className={cn(
        className,
        'note-tone note-cream note-paper relative -rotate-1 rounded-md bg-[color:var(--note-surface)] px-4 pb-2.5 pt-4 text-[color:var(--note-ink)] motion-reduce:rotate-0',
      )}
    >
      <span
        aria-hidden
        data-testid="life-replay-tape"
        className="pointer-events-none absolute -top-2 left-1/2 h-4 w-11 -translate-x-1/2 rotate-2 rounded-[2px] bg-primary/30 dark:bg-primary/40"
      />
      <div className="mb-1.5 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <ReplayDoodle size={16} />
          <p className="text-caption2 font-medium text-[color:var(--note-ink)] opacity-70">{t('recap.lifeReplay')}</p>
        </div>
        <div className="flex items-center gap-1">
          {(localOnly ? localStory : story) && !loading && (
            <button
              type="button"
              data-testid="life-replay-translate"
              onClick={() => {
                const next = replayLang === 'zh' ? 'en' : 'zh';
                setStoryLang(next);
                if (!localOnly) generate(next);
              }}
              aria-label={replayLang === 'zh' ? 'Show in English' : '显示中文'}
              className="rounded px-1 py-0.5 text-caption2 text-muted-foreground/60 transition-colors hover:bg-secondary/50 hover:text-muted-foreground"
            >
              {replayLang === 'zh' ? 'EN' : '中文'}
            </button>
          )}
          {story && !loading && !localOnly && (
            <button onClick={() => generate()} className="rounded px-1 py-0.5 text-caption2 text-muted-foreground/50 transition-colors hover:bg-secondary/50 hover:text-muted-foreground">
              ↻ {lang === 'zh' ? '重新生成' : 'Regenerate'}
            </button>
          )}
        </div>
      </div>
      {loading && (
        <div className="flex items-center gap-2 py-1.5">
          <div className="h-3 w-3 rounded-full border-2 border-primary/20 border-t-primary/60 animate-spin" />
          <span className="text-caption italic text-muted-foreground/60">
            {lang === 'zh' ? '正在回放你的一天...' : 'Replaying your day...'}
          </span>
        </div>
      )}
      {body && (
        <p data-testid="life-replay-story" className="font-handwriting text-subhead leading-relaxed">
          {body}
        </p>
      )}
      {error && !loading && (
        <div className="flex items-center gap-2">
          <p className="text-caption text-muted-foreground/60">{t('recap.generateFailed')}</p>
          <button onClick={() => generate()} className="text-caption2 text-primary/60 hover:text-primary">
            {lang === 'zh' ? '重试' : 'Retry'}
          </button>
        </div>
      )}
      {body && stamp && (
        <p data-testid="life-replay-date" className="mt-1.5 text-right font-caption text-caption2 opacity-60">{stamp}</p>
      )}
    </div>
  );
}

/* ── Merged row: back-to-back entries with the same name, shown once ── */
export function MergedRecapSummary({ title, icon, start, end, count, seconds, tags, notes, photos, expanded, onToggle, onOpenPhoto }: {
  title: string;
  icon?: string;
  start: Date;
  end?: Date;
  count: number;
  seconds: number;
  tags: string[];
  notes: string[];
  photos: string[];
  expanded: boolean;
  onToggle: () => void;
  onOpenPhoto?: (index: number) => void;
}) {
  const { lang } = useLanguage();
  const minutes = Math.floor(seconds / 60);
  const duration = minutes >= 60 ? `${Math.floor(minutes / 60)}h${minutes % 60 > 0 ? ` ${minutes % 60}m` : ''}` : `${minutes}m`;
  const range = end ? `${format(start, 'HH:mm')} → ${format(end, 'HH:mm')}` : format(start, 'HH:mm');
  const segmentsLabel = lang === 'zh' ? `${count} 段` : `${count} sessions`;
  return (
    <div data-testid="recap-merged-row" className="flex min-w-0 flex-col gap-1.5">
      <div className="flex min-w-0 items-start gap-2">
        {icon && <span className="flex-shrink-0 text-subhead leading-[1.4]"><DoodleEmoji emoji={icon} /></span>}
        <span className="min-w-0 flex-1 break-words font-serif text-subhead font-medium leading-[1.4] tracking-[-0.006em] text-foreground sm:text-body sm:font-semibold">{title}</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-footnote tabular-nums text-muted-foreground/65">
        <span>{range}</span>
        {minutes > 0 && <span><DoodleEmoji emoji="⏱" className="mr-1" />{duration}</span>}
        <button
          type="button"
          data-testid="recap-merged-toggle"
          aria-expanded={expanded}
          onClick={onToggle}
          className="rounded-full bg-secondary/40 px-2 py-0.5 text-caption text-muted-foreground transition-colors hover:text-foreground"
        >
          {segmentsLabel} {expanded ? '▴' : '▾'}
        </button>
      </div>
      {tags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          {tags.slice(0, 4).map(tag => (
            <span key={tag} className="inline-flex items-center rounded-full bg-foreground/[0.04] px-2 py-0.5 text-caption font-medium text-muted-foreground/70"><DoodleTagLabel tag={tag} className="text-caption2" /></span>
          ))}
        </div>
      )}
      {notes.length > 0 && (
        <div className="space-y-1">
          {notes.map((note, i) => (
            <p key={i} className="line-clamp-3 whitespace-pre-wrap break-words text-footnote text-foreground/70">{note}</p>
          ))}
        </div>
      )}
      {photos.length > 0 && (
        <div data-testid="recap-merged-photos" className="flex gap-2 overflow-x-auto pb-0.5 no-scrollbar">
          {photos.map((photo, i) => (
            <StorageImage
              key={photo}
              src={photo}
              alt=""
              draggable={false}
              onClick={onOpenPhoto ? () => onOpenPhoto(i) : undefined}
              className="h-14 w-14 flex-shrink-0 cursor-pointer rounded-lg border border-border/25 bg-muted/20 object-cover"
            />
          ))}
        </div>
      )}
    </div>
  );
}
