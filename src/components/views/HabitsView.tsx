import { Composer } from '@/components/composer/Composer';
import { useState, useMemo, useRef, useEffect, useId, type ReactNode } from 'react';
import { format, subDays } from 'date-fns';
import { Trash2 } from 'lucide-react';
import { DoodleFlame } from '@/components/doodles';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useDues, type DueWithStats } from '@/hooks/useDues';
import { useDueReminders } from '@/hooks/useDueReminders';
import { useLanguage } from '@/hooks/useLanguage';
import { cn } from '@/lib/utils';
import { showUndoToast } from '@/lib/undoToast';
import { DoodleHabit } from '@/components/DoodleIcons';
import { SheetHeader } from '@/components/sheet/SheetShell';
import { DueCard } from '@/components/views/dues/DueCard';
import { DoodleNode, DoodleTick } from '@/components/DoodleCircle';
import { DoodleDivider } from '@/components/DoodleDivider';
import { sketchBlock } from '@/components/views/today/DayDistributionChart';

const HUES = ['peach', 'sage', 'cream', 'lavender', 'rose', 'dusty'] as const;
type Hue = typeof HUES[number];

const CATEGORY_HUE: Record<string, Hue> = {
  Health: 'sage',
  Learning: 'cream',
  Life: 'rose',
  Uncategorized: 'lavender',
};

const HUE_CLASSES: Record<Hue, { metBg: string; metBorder: string; ring: string; doneBar: string }> = {
  peach: {
    metBg: 'bg-[hsl(var(--habit-hue-peach)/0.12)]',
    metBorder: 'border-[hsl(var(--habit-hue-peach)/0.30)]',
    ring: 'ring-[hsl(var(--habit-hue-peach)/0.55)]',
    doneBar: 'bg-[hsl(var(--habit-hue-peach)/0.70)]',
  },
  sage: {
    metBg: 'bg-[hsl(var(--habit-hue-sage)/0.12)]',
    metBorder: 'border-[hsl(var(--habit-hue-sage)/0.30)]',
    ring: 'ring-[hsl(var(--habit-hue-sage)/0.55)]',
    doneBar: 'bg-[hsl(var(--habit-hue-sage)/0.70)]',
  },
  cream: {
    metBg: 'bg-[hsl(var(--habit-hue-cream)/0.12)]',
    metBorder: 'border-[hsl(var(--habit-hue-cream)/0.30)]',
    ring: 'ring-[hsl(var(--habit-hue-cream)/0.55)]',
    doneBar: 'bg-[hsl(var(--habit-hue-cream)/0.70)]',
  },
  lavender: {
    metBg: 'bg-[hsl(var(--habit-hue-lavender)/0.12)]',
    metBorder: 'border-[hsl(var(--habit-hue-lavender)/0.30)]',
    ring: 'ring-[hsl(var(--habit-hue-lavender)/0.55)]',
    doneBar: 'bg-[hsl(var(--habit-hue-lavender)/0.70)]',
  },
  rose: {
    metBg: 'bg-[hsl(var(--habit-hue-rose)/0.12)]',
    metBorder: 'border-[hsl(var(--habit-hue-rose)/0.30)]',
    ring: 'ring-[hsl(var(--habit-hue-rose)/0.55)]',
    doneBar: 'bg-[hsl(var(--habit-hue-rose)/0.70)]',
  },
  dusty: {
    metBg: 'bg-[hsl(var(--habit-hue-dusty)/0.12)]',
    metBorder: 'border-[hsl(var(--habit-hue-dusty)/0.30)]',
    ring: 'ring-[hsl(var(--habit-hue-dusty)/0.55)]',
    doneBar: 'bg-[hsl(var(--habit-hue-dusty)/0.70)]',
  },
};

function hueFor(cat: string | null): Hue {
  if (!cat) return 'lavender';
  const preset = CATEGORY_HUE[cat];
  if (preset) return preset;
  let h = 0;
  for (let i = 0; i < cat.length; i++) h = (h * 31 + cat.charCodeAt(i)) >>> 0;
  return HUES[h % HUES.length];
}

export function HabitsView({ titleSlot }: { titleSlot?: ReactNode } = {}) {
  const { lang, t } = useLanguage();
  const {
    dues,
    addDue,
    addToToday,
    deleteDue,
    updateDue,
    addStep,
    toggleStep,
    deleteStep,
    incrementHabitCount,
    setHabitCount,
    refetch,
  } = useDues();
  const { getRemindersForDue, upsertReminder, removeReminder, toggleReminder } = useDueReminders();

  const [draft, setDraft] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const draftRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') refetch();
    }, 60000);
    return () => clearInterval(interval);
  }, [refetch]);

  const habits = useMemo(
    () => dues.filter(d => d.habit_category !== null && !d.is_completed),
    [dues],
  );

  const todayKey = format(new Date(), 'yyyy-MM-dd');
  const doneToday = habits.filter(h => (h.dailyCounts?.[todayKey] || 0) >= Math.max(1, h.targetCount || 1)).length;
  const weekBars = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const key = format(subDays(new Date(), 6 - i), 'yyyy-MM-dd');
      const total = habits.length || 1;
      const done = habits.filter(h => (h.dailyCounts?.[key] || 0) >= Math.max(1, h.targetCount || 1)).length;
      return { key, ratio: done / total, isToday: i === 6 };
    });
  }, [habits, todayKey]);

  const getRemindersForDueTree = (due: DueWithStats) => {
    const ids = [due.id, ...due.steps.map(s => s.id)];
    return ids.flatMap(id => getRemindersForDue(id));
  };

  const handleAdd = async () => {
    const title = draft.trim();
    if (!title) return;
    setDraft('');
    await addDue(title, undefined, 'Uncategorized');
    draftRef.current?.focus();
  };

  const handleDelete = (due: DueWithStats) => {
    deleteDue(due.id);
    setDetailId(null);
    setEditing(false);
    setConfirmDeleteId(null);
    showUndoToast({
      description: lang === 'zh' ? `已删除“${due.title}”` : `Deleted "${due.title}"`,
      undoLabel: lang === 'zh' ? '撤销' : 'Undo',
      onUndo: () => {
        void addDue(due.title, undefined, due.habit_category || 'Uncategorized');
      },
    });
  };

  const detail = detailId ? habits.find(h => h.id === detailId) ?? null : null;

  const undoToday = async (habit: DueWithStats) => {
    const count = habit.dailyCounts?.[todayKey] || 0;
    if (count > 0) await setHabitCount(habit.id, count - 1);
  };

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      <SheetHeader
        title={titleSlot ?? (lang === 'zh' ? '习惯' : 'Habits')}
        subtitle={
          habits.length === 0
            ? undefined
            : lang === 'zh'
              ? `今日 ${doneToday} / ${habits.length}`
              : `${doneToday} of ${habits.length} today`
        }
      />

      <div className="flex-1 overflow-y-auto px-5 pb-4 pt-4">
        {habits.length === 0 ? (
          <div data-testid="upcoming-empty" className="flex h-full flex-col items-center justify-center gap-3 px-6 pb-16 text-center">
            <DoodleHabit size={32} strokeWidth={1.5} className="text-muted-foreground/60" />
            <p className="max-w-[18rem] text-balance font-handwriting text-subhead text-muted-foreground">{t('dues.emptyHabits')}</p>
          </div>
        ) : (
          <>
            <SummaryHero
              lang={lang}
              doneToday={doneToday}
              total={habits.length}
              weekBars={weekBars}
            />

            <div className="mt-3 grid grid-cols-2 gap-2.5">
              {habits.map(habit => (
                <HabitTile
                  key={habit.id}
                  habit={habit}
                  hue={hueFor(habit.habit_category)}
                  lang={lang}
                  onOpen={() => { setEditing(false); setDetailId(habit.id); }}
                  onCheckIn={() => { void incrementHabitCount(habit.id); }}
                  onUndo={() => { void undoToday(habit); }}
                />
              ))}
            </div>

          </>
        )}
      </div>

      {/* Safe-area inset: kept once, by the main scroll area (Index <main>). */}
      <div className="flex-shrink-0 px-4 pb-1 pt-3 md:pb-4">
        <Composer
          value={draft}
          onChange={setDraft}
          onSubmit={() => { void handleAdd(); }}
          textareaRef={draftRef}
          placeholder={lang === 'zh' ? '新习惯…' : 'New habit…'}
          sendLabel={lang === 'zh' ? '添加习惯' : 'Add habit'}
        />
      </div>

      <HabitDetailsDialog
        habit={detail}
        lang={lang}
        editing={editing}
        onToggleEditing={() => setEditing(v => !v)}
        onClose={() => { setDetailId(null); setEditing(false); }}
        onCheckIn={() => { if (detail) void incrementHabitCount(detail.id); }}
        onUndo={() => { if (detail) void undoToday(detail); }}
        onAskDelete={() => { if (detail) setConfirmDeleteId(detail.id); }}
        editCard={detail ? (
          <DueCard
            due={detail}
            bare
            onUpdate={updateDue}
            onDelete={() => setConfirmDeleteId(detail.id)}
            onAddToToday={addToToday}
            justAdded={false}
            dueReminders={getRemindersForDueTree(detail)}
            onUpsertReminder={upsertReminder}
            onRemoveReminder={removeReminder}
            onToggleReminder={toggleReminder}
            onAddStep={addStep}
            onToggleStep={toggleStep}
            onDeleteStep={deleteStep}
            onIncrementHabitCount={incrementHabitCount}
            onSetHabitCount={setHabitCount}
          />
        ) : null}
      />

      <AlertDialog open={confirmDeleteId !== null} onOpenChange={open => { if (!open) setConfirmDeleteId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{lang === 'zh' ? '删除整个习惯?' : 'Delete this habit?'}</AlertDialogTitle>
            <AlertDialogDescription>
              {lang === 'zh'
                ? '这会删除习惯及其全部打卡记录。只想撤销今天的打卡,请返回并点“撤销打卡”。'
                : 'This removes the habit and all its check-ins. To only undo today, go back and tap Undo check-in.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{lang === 'zh' ? '取消' : 'Cancel'}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                const target = habits.find(h => h.id === confirmDeleteId);
                if (target) handleDelete(target);
              }}
            >
              {lang === 'zh' ? '删除习惯' : 'Delete habit'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function SummaryHero({
  lang,
  doneToday,
  total,
  weekBars,
}: {
  lang: 'zh' | 'en';
  doneToday: number;
  total: number;
  weekBars: { key: string; ratio: number; isToday: boolean }[];
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-border/60 bg-[hsl(var(--surface-soft))] px-5 py-4">
      <div className="min-w-0 shrink-0">
        <div className="flex items-baseline gap-1.5 whitespace-nowrap leading-none">
          <span className="text-[34px] font-semibold tabular-nums tracking-[-0.03em] text-foreground">
            {doneToday}
          </span>
          <span className="text-footnote font-medium text-muted-foreground">
            / {total} {lang === 'zh' ? '已打卡' : 'today'}
          </span>
        </div>
        <p className="mt-1.5 text-caption2 font-semibold text-muted-foreground/70">
          {lang === 'zh' ? '本周节奏' : 'This week'}
        </p>
      </div>
      <WeekBars weekBars={weekBars} />
    </div>
  );
}

const WEEK_COL_W = 10;
const WEEK_H = 44;

/** Seven slightly off-square inked bars; today's is hatched. Decorative, static. */
function WeekBars({ weekBars }: { weekBars: { key: string; ratio: number; isToday: boolean }[] }) {
  const hatchId = `wk-hatch-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <svg
      aria-hidden
      data-testid="habit-week-bars"
      viewBox={`0 0 ${weekBars.length * WEEK_COL_W} ${WEEK_H}`}
      preserveAspectRatio="none"
      fill="none"
      className="h-11 w-32 min-w-0 overflow-visible"
    >
      <defs>
        <pattern id={hatchId} width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
          <line x1="0" y1="0" x2="0" y2="3" stroke="hsl(var(--background))" strokeWidth="0.8" strokeOpacity="0.6" />
        </pattern>
      </defs>
      {weekBars.map(({ key, ratio, isToday }, i) => {
        const h = Math.max(0.12, ratio) * WEEK_H;
        const d = sketchBlock(i, 0, i * WEEK_COL_W + 1.5, i * WEEK_COL_W + WEEK_COL_W - 1.5, WEEK_H - h, WEEK_H);
        const ink = isToday ? 'hsl(var(--habit-hue-peach))' : 'hsl(var(--foreground))';
        return (
          <g key={key} data-testid="habit-week-bar" data-today={isToday ? 'true' : 'false'}>
            <path d={d} fill={ink} fillOpacity={isToday ? 0.75 : 0.12} stroke={ink} strokeOpacity={isToday ? 0.9 : 0.35} strokeWidth={1.1} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            {isToday && <path d={d} data-testid="habit-week-bar-hatch" fill={`url(#${hatchId})`} />}
          </g>
        );
      })}
    </svg>
  );
}

export function HabitTile({
  habit,
  hue,
  lang,
  onOpen,
  onCheckIn,
  onUndo,
}: {
  habit: DueWithStats;
  hue: Hue;
  lang: 'zh' | 'en';
  onOpen: () => void;
  onCheckIn: () => void;
  onUndo: () => void;
}) {
  const todayKey = format(new Date(), 'yyyy-MM-dd');
  const todayCount = habit.dailyCounts?.[todayKey] || 0;
  const targetCount = Math.max(1, habit.targetCount || 1);
  const met = todayCount >= targetCount;
  const streak = habit.currentStreak;

  const inkVar = `var(--habit-hue-${hue})`;
  const hueCls = HUE_CLASSES[hue];
  const bar = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const key = format(subDays(new Date(), 6 - i), 'yyyy-MM-dd');
      const done = (habit.dailyCounts?.[key] || 0) >= targetCount;
      return { key, done, isToday: i === 6 };
    });
  }, [habit.dailyCounts, targetCount]);

  const checkLabel = met
    ? (lang === 'zh' ? `撤销打卡:${habit.title}` : `Undo check-in: ${habit.title}`)
    : (lang === 'zh' ? `打卡:${habit.title}` : `Check in: ${habit.title}`);

  return (
    <div
      data-testid="habit-tile"
      onClick={onOpen}
      className={cn(
        'group relative flex min-h-[152px] cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border p-3.5 transition-colors',
        met
          ? `${hueCls.metBg} ${hueCls.metBorder}`
          : 'bg-[hsl(var(--surface-soft))] border-border/60 hover:border-border',
      )}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full opacity-25 blur-2xl"
        style={{ background: `hsl(${inkVar})` }}
      />

      {streak >= 2 && (
        <span
          className="absolute right-3 top-3 z-[1] inline-flex items-center gap-0.5 font-handwriting text-caption leading-none"
          style={{ color: `hsl(${inkVar})` }}
        >
          <DoodleFlame size={16} />
          {streak}d
        </span>
      )}

      <div className="relative min-w-0">
        <button
          type="button"
          aria-label={lang === 'zh' ? `详情:${habit.title}` : `Details: ${habit.title}`}
          className="absolute inset-0 -m-3.5 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={(e) => { e.stopPropagation(); onOpen(); }}
        />
        <p
          data-testid="habit-name"
          className="mt-5 line-clamp-2 min-w-0 break-words text-subhead font-semibold leading-tight tracking-[-0.005em] text-foreground"
        >
          {habit.title}
        </p>
        {habit.habit_category && habit.habit_category !== 'Uncategorized' && (
          <p className="mt-1 text-caption leading-none text-muted-foreground/70">
            {habit.habit_category}
          </p>
        )}
      </div>

      <div className="relative">
        <div className="flex items-center justify-between">
          <div className="flex items-baseline gap-0.5 leading-none">
            {met ? (
              <span
                className="text-[22px] font-semibold tabular-nums tracking-[-0.02em]"
                style={{ color: `hsl(${inkVar})` }}
              >
                ✓
              </span>
            ) : (
              <>
                <span className="text-[22px] font-semibold tabular-nums tracking-[-0.02em] text-foreground">
                  {todayCount}
                </span>
                {targetCount > 1 && (
                  <span className="text-footnote font-medium text-muted-foreground/70">
                    /{targetCount}
                  </span>
                )}
              </>
            )}
          </div>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); if (met) onUndo(); else onCheckIn(); }}
            aria-label={checkLabel}
            className={cn(
              'relative flex h-9 w-9 items-center justify-center rounded-full text-body font-semibold transition-transform',
              'hover:scale-[1.06] active:scale-[0.94]',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            )}
            style={{
              background: `hsl(${inkVar})`,
              color: 'hsl(var(--background))',
              boxShadow: `0 4px 14px hsl(${inkVar} / 0.28)`,
            }}
          >
            {met ? <DoodleTick done className="h-4 w-4" strokeWidth={2.6} color="hsl(var(--background))" /> : '+'}
          </button>
        </div>
        <div className="mt-2.5 flex h-[3px] items-center justify-between px-0.5" data-testid="habit-week-dots">
          {bar.map(({ key, done }, i) => (
            <DoodleNode
              key={key}
              variant={i}
              hollow={!done}
              color={`hsl(${inkVar})`}
              strokeWidth={1.2}
              className="h-2 w-2"
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function HabitDetailsDialog({
  habit,
  lang,
  editing,
  onToggleEditing,
  onClose,
  onCheckIn,
  onUndo,
  onAskDelete,
  editCard,
}: {
  habit: DueWithStats | null;
  lang: 'zh' | 'en';
  editing: boolean;
  onToggleEditing: () => void;
  onClose: () => void;
  onCheckIn: () => void;
  onUndo: () => void;
  onAskDelete: () => void;
  editCard: ReactNode;
}) {
  const todayKey = format(new Date(), 'yyyy-MM-dd');
  const todayCount = habit?.dailyCounts?.[todayKey] || 0;
  const target = Math.max(1, habit?.targetCount || 1);
  const zh = lang === 'zh';
  return (
    <Dialog open={habit !== null} onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="break-words pr-6">{habit?.title}</DialogTitle>
          <DialogDescription>
            {zh ? `今日 ${todayCount} / ${target}` : `${todayCount} of ${target} today`}
            {habit && habit.currentStreak >= 2 ? (zh ? ` · 连续 ${habit.currentStreak} 天` : ` · ${habit.currentStreak}-day streak`) : ''}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onCheckIn}
            className="h-9 rounded-full bg-primary px-4 text-footnote font-semibold text-primary-foreground"
          >
            {zh ? '打卡' : 'Check in'}
          </button>
          <button
            type="button"
            onClick={onUndo}
            disabled={todayCount === 0}
            className="h-9 rounded-full bg-secondary px-4 text-footnote font-semibold text-foreground disabled:opacity-40"
          >
            {zh ? '撤销打卡' : 'Undo check-in'}
          </button>
          <button
            type="button"
            onClick={onToggleEditing}
            className="h-9 rounded-full bg-secondary px-4 text-footnote font-semibold text-foreground"
          >
            {editing ? (zh ? '收起' : 'Hide details') : (zh ? '编辑详情' : 'Edit details')}
          </button>
        </div>
        {editing && editCard}
        <div className="relative border-t border-transparent pt-3">
          <DoodleDivider edge="top" className="text-border/40" seed={7} />
          <button
            type="button"
            onClick={onAskDelete}
            className="flex items-center gap-2 text-footnote font-medium text-destructive hover:underline"
          >
            <Trash2 size={14} />
            {zh ? '删除习惯' : 'Delete habit'}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
