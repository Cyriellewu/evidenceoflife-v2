import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';
import type { QuickTask } from '@/lib/quickDue';
import type { AddTodoOptions } from '@/hooks/useTodos';

const ZH_WEEKDAY = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
/** Planned length for a task typed with a clock time (the timeline's default block). */
export const QUICK_TASK_MINUTES = 30;

/**
 * The preview line for a typed day/time: "Thu · 15:00", "Today · 09:00",
 * "Nov 20". `viewedDay` is the day the task lands on when no day was typed.
 */
export function describeQuickTaskWhen(task: QuickTask, viewedDay: string, today: Date, lang: 'en' | 'zh'): string {
  const zh = lang === 'zh';
  const day = parseISO(task.date ?? viewedDay);
  const ahead = differenceInCalendarDays(day, today);
  const dayLabel = ahead === 0
    ? (zh ? '今天' : 'Today')
    : ahead > 0 && ahead <= 6
      ? (zh ? ZH_WEEKDAY[day.getDay()] : format(day, 'EEE'))
      : (zh ? format(day, 'M月d日') : format(day, 'MMM d'));
  return task.time ? `${dayLabel} · ${task.time}` : dayLabel;
}

/** addTodo options for a typed day/time: the day to file it on and a planned block. */
export function quickTaskPlan(task: QuickTask, viewedDay: string): Pick<AddTodoOptions, 'date' | 'plan_started_at' | 'plan_ended_at'> {
  const date = task.date ?? viewedDay;
  const plan: Pick<AddTodoOptions, 'date' | 'plan_started_at' | 'plan_ended_at'> = {};
  if (task.date && task.date !== viewedDay) plan.date = task.date;
  if (task.time) {
    const start = new Date(`${date}T${task.time}:00`);
    const end = new Date(start.getTime() + QUICK_TASK_MINUTES * 60_000);
    // A block never spills past midnight into the next day.
    const endOfDay = addDays(parseISO(date), 1);
    plan.plan_started_at = start.toISOString();
    plan.plan_ended_at = (end > endOfDay ? new Date(endOfDay.getTime() - 60_000) : end).toISOString();
  }
  return plan;
}
