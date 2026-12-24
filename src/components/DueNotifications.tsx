import { useState, useEffect, useMemo, useCallback } from 'react';
import { X, Clock } from 'lucide-react';
import { format, differenceInHours, differenceInCalendarDays, isPast, parseISO } from 'date-fns';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/hooks/useLanguage';
import { DueWithStats } from '@/hooks/useDues';

interface DueNotification {
  id: string;
  title: string;
  dueDate: string;
  type: 'today' | 'tomorrow';
  timeLabel: string;
  dateLabel: string;
}

interface DueNotificationsProps {
  dues: DueWithStats[];
  onNavigateToDues: () => void;
}

const DISMISSED_KEY = 'due-notifications-dismissed';

function getDismissedIds(): Set<string> {
  try {
    const raw = localStorage.getItem(DISMISSED_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    const now = Date.now();
    const valid = Object.entries(parsed).filter(([, ts]) => now - (ts as number) < 12 * 60 * 60 * 1000);
    return new Set(valid.map(([id]) => id));
  } catch {
    return new Set();
  }
}

function dismissId(id: string) {
  try {
    const raw = localStorage.getItem(DISMISSED_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    parsed[id] = Date.now();
    localStorage.setItem(DISMISSED_KEY, JSON.stringify(parsed));
  } catch {
    return;
  }
}

export function DueNotifications({ dues, onNavigateToDues }: DueNotificationsProps) {
  const { lang } = useLanguage();
  const [dismissed, setDismissed] = useState<Set<string>>(getDismissedIds);
  const [visible, setVisible] = useState(false);

  const notifications = useMemo<DueNotification[]>(() => {
    const now = new Date();
    const result: DueNotification[] = [];

    for (const due of dues) {
      if (due.is_completed) continue;
      if (!due.due_date) continue;

      const dueDate = parseISO(due.due_date);
      if (!Number.isFinite(dueDate.getTime())) continue;
      // No-shame rule: a past deadline never pops a toast. Only what is due
      // today or tomorrow, in neutral colours.
      if (isPast(dueDate)) continue;
      const hoursUntil = differenceInHours(dueDate, now);
      const daysUntil = differenceInCalendarDays(dueDate, now);
      const dateLabel = format(dueDate, 'M/d');

      if (daysUntil === 0) {
        result.push({
          id: due.id, title: due.title, dueDate: due.due_date, type: 'today',
          timeLabel: hoursUntil < 1
            ? (lang === 'zh' ? '<1小时' : '<1 hr')
            : (lang === 'zh' ? `${hoursUntil}小时后` : `${hoursUntil}h left`),
          dateLabel,
        });
      } else if (daysUntil === 1) {
        result.push({
          id: due.id, title: due.title, dueDate: due.due_date, type: 'tomorrow',
          timeLabel: lang === 'zh' ? '明天' : 'Tomorrow',
          dateLabel,
        });
      }
    }

    const order = { today: 0, tomorrow: 1 };
    result.sort((a, b) => order[a.type] - order[b.type]);
    return result;
  }, [dues, lang]);

  const activeNotifications = useMemo(
    () => notifications.filter(n => !dismissed.has(n.id)).slice(0, 2),
    [notifications, dismissed]
  );

  useEffect(() => {
    if (activeNotifications.length === 0) { setVisible(false); return; }
    const timer = setTimeout(() => setVisible(true), 400);
    return () => clearTimeout(timer);
  }, [activeNotifications.length]);

  const handleDismiss = useCallback((id: string) => {
    dismissId(id);
    setDismissed(prev => new Set([...prev, id]));
  }, []);

  if (activeNotifications.length === 0) return null;

  const notif = activeNotifications[0];

  const accent = 'text-muted-foreground';
  const iconBg = 'bg-muted/60';

  return (
    <div
      className={cn(
        'fixed top-3 right-3 z-40 transition-all duration-400 ease-out',
        visible ? 'translate-y-0 opacity-100' : '-translate-y-2 opacity-0 pointer-events-none'
      )}
    >
      <div
        className="flex items-center gap-2.5 bg-card/95 backdrop-blur-xl border border-border/50 rounded-2xl shadow-lg px-3 py-2.5 cursor-pointer max-w-[260px]"
        onClick={onNavigateToDues}
      >
        <div className={cn('shrink-0 w-7 h-7 rounded-full flex items-center justify-center', iconBg, accent)}>
          <Clock size={13} />
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-footnote font-semibold truncate text-foreground leading-tight">
            {notif.title}
          </p>
          <p className={cn('text-caption leading-tight mt-0.5', accent)}>
            {notif.timeLabel}
            <span className="text-muted-foreground/60 ml-1">· {notif.dateLabel}</span>
          </p>
        </div>

        <button
          onClick={e => { e.stopPropagation(); handleDismiss(notif.id); }}
          className="shrink-0 w-5 h-5 rounded-full bg-muted/60 flex items-center justify-center text-muted-foreground hover:bg-muted transition-colors"
        >
          <X size={10} />
        </button>
      </div>

      {activeNotifications.length > 1 && (
        <div className="mt-1.5 flex items-center gap-2 bg-card/90 backdrop-blur-xl border border-border/40 rounded-2xl shadow px-3 py-2 cursor-pointer max-w-[260px]"
          onClick={onNavigateToDues}>
          <div className={cn('shrink-0 w-7 h-7 rounded-full flex items-center justify-center', iconBg, accent)}>
            <Clock size={13} />
          </div>
          <p className="flex-1 text-footnote font-medium truncate text-foreground">{activeNotifications[1].title}</p>
          <button
            onClick={e => { e.stopPropagation(); handleDismiss(activeNotifications[1].id); }}
            className="shrink-0 w-5 h-5 rounded-full bg-muted/60 flex items-center justify-center text-muted-foreground hover:bg-muted transition-colors"
          >
            <X size={10} />
          </button>
        </div>
      )}
    </div>
  );
}
