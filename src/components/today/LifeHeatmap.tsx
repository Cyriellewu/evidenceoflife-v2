import { useEffect, useMemo, useRef, useState } from 'react';
import { format, subDays, addDays, getDay } from 'date-fns';
import { orderWeekdayLabels, weekStartOf } from '@/lib/weekStart';
import { Moment } from '@/types';
import { Todo } from '@/hooks/useTodos';
import { DoodleHeatCell } from '@/components/DoodleHeat';
import { useLanguage } from '@/hooks/useLanguage';

interface LifeHeatmapProps {
  allMoments: Moment[];
  allTodos?: Todo[];
  mode?: 'activity' | 'focus';
  /** Hide the built-in title row when the parent already titles the card. */
  showHeader?: boolean;
  /** Last day shown (defaults to the real today; the demo passes its pinned day). */
  today?: Date;
}

/** Minimum weeks between two month labels (a label is ~3 cells wide). */
const MIN_LABEL_WEEKS = 3;

/** Where each month name goes: the week its first column falls in, minus labels too close to a neighbour. */
export function monthLabelsFor(weekStarts: Date[], zh = false): { label: string; weekIdx: number }[] {
  const starts: { label: string; weekIdx: number }[] = [];
  let lastMonth = -1;
  weekStarts.forEach((date, wi) => {
    const month = date.getMonth();
    if (month !== lastMonth) {
      lastMonth = month;
      starts.push({ label: zh ? `${month + 1}月` : format(date, 'MMM'), weekIdx: wi });
    }
  });
  return starts.filter((l, i) => {
    const next = starts[i + 1]?.weekIdx ?? weekStarts.length;
    return next - l.weekIdx >= MIN_LABEL_WEEKS || (i === starts.length - 1 && next - l.weekIdx >= 2);
  });
}

export function LifeHeatmap({ allMoments, allTodos, mode = 'activity', showHeader = true, today: todayProp }: LifeHeatmapProps) {
  const { lang } = useLanguage();
  const todayKey = todayProp ? format(todayProp, 'yyyy-MM-dd') : null;
  const { weeks, maxVal, totalDays } = useMemo(() => {
    const today = todayKey ? new Date(`${todayKey}T12:00:00`) : new Date();
    // Go back ~26 weeks (half year)
    const numWeeks = 26;
    const endDate = today;
    const startDate = subDays(weekStartOf(endDate), (numWeeks - 1) * 7);

    // Build day → value map
    const dayMap = new Map<string, number>();

    if (mode === 'activity') {
      allMoments.forEach(m => {
        const d = m.date;
        dayMap.set(d, (dayMap.get(d) || 0) + 1);
      });
      // Add todos
      (allTodos || []).forEach(t => {
        if (t.is_completed) {
          dayMap.set(t.date, (dayMap.get(t.date) || 0) + 1);
        }
      });
    } else {
      // Focus mode: sum timer_seconds per day
      allMoments.forEach(m => {
        if (m.timer_seconds && m.timer_seconds > 0) {
          const d = m.date;
          dayMap.set(d, (dayMap.get(d) || 0) + m.timer_seconds / 3600);
        }
      });
      (allTodos || []).forEach(t => {
        if (t.is_completed && t.timer_seconds && t.timer_seconds > 0) {
          dayMap.set(t.date, (dayMap.get(t.date) || 0) + t.timer_seconds / 3600);
        }
      });
    }

    // Build weeks grid
    const weeks: { date: Date; dateStr: string; value: number }[][] = [];
    let currentWeekStart = weekStartOf(startDate);
    let maxVal = 0;
    let totalDays = 0;

    for (let w = 0; w < numWeeks; w++) {
      const week: { date: Date; dateStr: string; value: number }[] = [];
      for (let d = 0; d < 7; d++) {
        const date = addDays(currentWeekStart, d);
        const dateStr = format(date, 'yyyy-MM-dd');
        const value = dayMap.get(dateStr) || 0;
        if (value > maxVal) maxVal = value;
        if (value > 0) totalDays++;
        week.push({ date, dateStr, value });
      }
      weeks.push(week);
      currentWeekStart = addDays(currentWeekStart, 7);
    }

    return { weeks, maxVal, totalDays };
  }, [allMoments, allTodos, mode, todayKey]);

  const getLevel = (value: number): 0 | 1 | 2 | 3 | 4 => {
    if (value === 0) return 0;
    const intensity = maxVal > 0 ? value / maxVal : 0;
    if (intensity < 0.25) return 1;
    if (intensity < 0.5) return 2;
    if (intensity < 0.75) return 3;
    return 4;
  };
  const INK = 'hsl(var(--primary))';

  const getTooltip = (day: { dateStr: string; value: number }): string => {
    const label = mode === 'activity'
      ? `${Math.round(day.value)} activities`
      : `${day.value.toFixed(1)}h focus`;
    return `${day.dateStr}\n${label}`;
  };

  // Month labels. A month that is only a sliver at the left edge (or the end) has no room
  // for its name, so it goes unlabelled instead of colliding with its neighbour.
  const monthLabels = useMemo(() => monthLabelsFor(weeks.map(w => w[0].date), lang === 'zh'), [weeks, lang]);

  const CELL = 10;
  const GAP = 2;
  const LABEL_W = 18;
  const MONTH_ROW_H = 18;

  // On a phone the half-year grid is wider than the card: let it scroll
  // sideways and start at the most recent week.
  const scrollRef = useRef<HTMLDivElement>(null);
  // How far the weeks are scrolled: a month name the edge would cut ("ct" for Oct) is left out.
  const [scrollX, setScrollX] = useState(0);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollLeft = el.scrollWidth;
    setScrollX(el.scrollLeft);
  }, [weeks]);

  return (
    <div className="min-w-0">
      {showHeader && <div className="flex items-baseline justify-between gap-3 mb-2">
        <p className="text-footnote font-medium text-muted-foreground/70">
          {lang === 'zh' ? '生活热力图' : 'Life heatmap'}
        </p>
        <p className="text-caption tabular-nums text-muted-foreground/60">
          {totalDays} {lang === 'zh' ? '天有记录' : 'active days'}
        </p>
      </div>}

      <div className="flex">
        {/* Day letters stay put at the left edge; only the weeks scroll, so scrolling to "now" cannot cut them off. */}
        <div className="flex flex-shrink-0 flex-col" style={{ width: LABEL_W, marginTop: MONTH_ROW_H + 6, gap: GAP }} data-testid="life-heatmap-day-labels">
          {orderWeekdayLabels(lang === 'zh' ? ['', '一', '', '三', '', '五', ''] : ['', 'M', '', 'W', '', 'F', '']).map((label, i) => (
            <div key={i} className="flex items-center" style={{ height: CELL }}>
              <span className="text-caption2 tabular-nums text-muted-foreground/50">{label}</span>
            </div>
          ))}
        </div>

        <div ref={scrollRef} onScroll={(e) => setScrollX(e.currentTarget.scrollLeft)} className="min-w-0 flex-1 overflow-x-auto no-scrollbar" data-testid="life-heatmap-scroller">
          <div className="w-max pr-1">
            <div className="relative" style={{ height: MONTH_ROW_H }}>
              {monthLabels.filter(ml => ml.weekIdx * (CELL + GAP) >= scrollX - 1).map((ml, i) => (
                <span
                  key={i}
                  className="text-caption2 tabular-nums absolute top-0 whitespace-nowrap"
                  style={{
                    color: 'hsl(var(--muted-foreground) / 0.6)',
                    left: ml.weekIdx * (CELL + GAP),
                  }}
                >
                  {ml.label}
                </span>
              ))}
            </div>

            <div className="mt-1.5 flex" style={{ gap: GAP }}>
              {weeks.map((week, wi) => (
                <div key={wi} className="flex flex-col" style={{ gap: GAP }}>
                  {week.map((day, di) => (
                    <div
                      key={di}
                      className="cursor-default"
                      data-testid="life-heatmap-cell"
                      style={{ width: CELL, height: CELL }}
                      title={getTooltip(day)}
                    >
                      <DoodleHeatCell level={getLevel(day.value)} color={INK} variant={wi * 7 + di} />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="flex items-center gap-1 mt-2" style={{ paddingLeft: LABEL_W }}>
        <span className="text-caption2 text-muted-foreground/50">{lang === 'zh' ? '少' : 'Less'}</span>
        {[0, 0.25, 0.5, 0.75, 1].map((v, i) => (
          <div key={i} style={{ width: CELL, height: CELL }}>
            <DoodleHeatCell level={getLevel(v * (maxVal || 1))} color={INK} variant={i} />
          </div>
        ))}
        <span className="text-caption2 text-muted-foreground/50">{lang === 'zh' ? '多' : 'More'}</span>
      </div>
    </div>
  );
}
