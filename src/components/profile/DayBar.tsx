import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { formatClockHM } from '@/lib/timeFormat';
import { DoodleSunrise, DoodleZzz } from '@/components/doodles';

/**
 * A day drawn as one bar from 4 AM to 4 AM: a dotted track, the awake stretch
 * inked in --primary, and two handles (sunrise = wake up, zzz = bedtime).
 * Times snap to 5 minutes. The host saves once when a drag or a run of key
 * presses ends (onCommit). Exact times are shown by the host next to it.
 */
const DAY_START = 4 * 60;
const DAY_MINUTES = 24 * 60;
const STEP = 5;
const VIEW_W = 320;
const MID = 16;

type Which = 'wake' | 'bedtime';
export interface DayTime { hour: number; minute: number }

const toFraction = (t: DayTime) => ((((t.hour * 60 + t.minute - DAY_START) % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES) / DAY_MINUTES;
const fromFraction = (f: number): DayTime => {
  const clamped = Math.min(Math.max(f, 0), 0.9999);
  const snapped = Math.round((clamped * DAY_MINUTES) / STEP) * STEP;
  const total = (snapped + DAY_START) % DAY_MINUTES;
  return { hour: Math.floor(total / 60), minute: total % 60 };
};

/** A slightly uneven horizontal stroke, so the bar reads as drawn by hand. */
function wobble(x1: number, x2: number): string {
  if (x2 - x1 < 1) return `M ${x1} ${MID} L ${x2} ${MID}`;
  const n = Math.max(2, Math.round((x2 - x1) / 40));
  const seg = (x2 - x1) / n;
  let d = `M ${x1} ${MID}`;
  for (let i = 1; i <= n; i++) d += ` Q ${x1 + seg * (i - 0.5)} ${MID + (i % 2 ? -1.6 : 1.6)} ${x1 + seg * i} ${MID}`;
  return d;
}

const TICKS: { f: number; zh: string; en: string }[] = [
  { f: 2 / 24, zh: '6 点', en: '6 AM' },
  { f: 8 / 24, zh: '12 点', en: '12 PM' },
  { f: 14 / 24, zh: '18 点', en: '6 PM' },
  { f: 20 / 24, zh: '0 点', en: '12 AM' },
];

export function DayBar({ wake, bedtime, zh, onWakeChange, onBedtimeChange, onCommit }: {
  wake: DayTime;
  bedtime: DayTime;
  zh: boolean;
  onWakeChange: (t: DayTime) => void;
  onBedtimeChange: (t: DayTime) => void;
  /** Fired once when a drag (or a run of key presses) ends. */
  onCommit?: () => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<Which | null>(null);

  const emit = useCallback((which: Which, t: DayTime) => {
    if (which === 'wake') onWakeChange(t); else onBedtimeChange(t);
  }, [onWakeChange, onBedtimeChange]);

  useEffect(() => {
    if (!dragging) return;
    const move = (e: PointerEvent) => {
      const el = trackRef.current;
      if (!el) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      emit(dragging, fromFraction((e.clientX - rect.left) / (rect.width || 1)));
    };
    const up = () => { setDragging(null); onCommit?.(); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [dragging, emit, onCommit]);

  const nudge = (which: Which, t: DayTime) => (e: ReactKeyboardEvent) => {
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const total = (((t.hour * 60 + t.minute + dir * STEP) % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
    emit(which, { hour: Math.floor(total / 60), minute: total % 60 });
  };

  const wf = toFraction(wake);
  const bf = toFraction(bedtime);
  const x = (f: number) => f * VIEW_W;
  // Bedtime before wake (a late night): the awake stretch wraps around the bar end.
  const awakePath = bf >= wf ? wobble(x(wf), x(bf)) : `${wobble(x(wf), VIEW_W)} ${wobble(0, x(bf))}`;

  const awakeMins = ((bedtime.hour * 60 + bedtime.minute - (wake.hour * 60 + wake.minute)) % DAY_MINUTES + DAY_MINUTES) % DAY_MINUTES;
  const awakeText = zh
    ? `清醒 ${Math.floor(awakeMins / 60)} 小时${awakeMins % 60 ? ` ${awakeMins % 60} 分` : ''}`
    : `Awake ${Math.floor(awakeMins / 60)}h${awakeMins % 60 ? ` ${String(awakeMins % 60).padStart(2, '0')}m` : ''}`;

  const handle = (which: Which, t: DayTime, f: number) => {
    const isWake = which === 'wake';
    const Glyph = isWake ? DoodleSunrise : DoodleZzz;
    return (
      <div
        key={which}
        role="slider"
        tabIndex={0}
        aria-label={isWake ? (zh ? '起床时间' : 'Wake up') : (zh ? '睡觉时间' : 'Bedtime')}
        aria-valuemin={0}
        aria-valuemax={1435}
        aria-valuenow={t.hour * 60 + t.minute}
        aria-valuetext={formatClockHM(t.hour, t.minute)}
        data-testid={`day-handle-${which}`}
        onPointerDown={(e: ReactPointerEvent) => { e.preventDefault(); setDragging(which); }}
        onKeyDown={nudge(which, t)}
        onKeyUp={e => { if (e.key.startsWith('Arrow')) onCommit?.(); }}
        style={{ left: `${f * 100}%` }}
        className="absolute top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none items-center justify-center outline-none active:cursor-grabbing focus-visible:[&>span]:ring-2 focus-visible:[&>span]:ring-primary"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full border border-foreground/70 bg-card text-foreground shadow-sm">
          <Glyph size={18} strokeWidth={1.6} />
        </span>
      </div>
    );
  };

  return (
    <div className="px-4 pb-4 pt-2" data-testid="day-bar">
      <div ref={trackRef} className="relative mx-5 h-11">
        <svg viewBox={`0 0 ${VIEW_W} ${MID * 2}`} preserveAspectRatio="none" className="absolute inset-x-0 top-1/2 h-8 w-full -translate-y-1/2 overflow-visible" aria-hidden="true">
          <path d={wobble(0, VIEW_W)} fill="none" stroke="hsl(var(--muted-foreground))" strokeOpacity={0.6} strokeWidth={1.4} strokeDasharray="2 5" strokeLinecap="round" vectorEffect="non-scaling-stroke" data-testid="day-track" />
          <path d={awakePath} fill="none" stroke="hsl(var(--primary))" strokeWidth={5} strokeLinecap="round" vectorEffect="non-scaling-stroke" data-testid="day-awake" />
        </svg>
        {handle('wake', wake, wf)}
        {handle('bedtime', bedtime, bf)}
      </div>
      <div className="relative mx-5 h-5" aria-hidden="true">
        {TICKS.map(t => (
          <span key={t.en} style={{ left: `${t.f * 100}%` }} className="absolute top-0 -translate-x-1/2 whitespace-nowrap text-caption2 text-muted-foreground">
            {zh ? t.zh : t.en}
          </span>
        ))}
      </div>
      <p className="mt-1 text-center text-footnote text-muted-foreground" data-testid="day-awake-text">{awakeText}</p>
    </div>
  );
}
