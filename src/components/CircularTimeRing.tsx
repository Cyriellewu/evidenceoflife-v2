import { useRef, useState, useCallback, useEffect, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { BLOB_PATHS } from '@/components/DoodleCircle';
import { DoodleMoon, DoodleSun } from '@/components/DoodleIcons';
import { formatClockHM } from '@/lib/timeFormat';
import { SIZE, CX, CY, RADIUS, timeToAngle, angleToTime, polarToXY, wobblyArc } from '@/lib/timeRing';

interface CircularTimeRingProps {
  wakeHour: number;
  wakeMinute: number;
  bedtimeHour: number;
  bedtimeMinute: number;
  lang?: 'zh' | 'en';
  onWakeChange: (h: number, m: number) => void;
  onBedtimeChange: (h: number, m: number) => void;
  /** Fired once when a drag (or a run of key presses) ends. */
  onCommit?: () => void;
}

const HIT_R = 22;
const HANDLE_BOX = 32;
const GLYPH = 16;
const SEED = 3;

function pad(n: number) {
  return String(n).padStart(2, '0');
}

type Which = 'wake' | 'bedtime';

const TICKS = [
  { deg: -90, label: (zh: boolean) => (zh ? '7' : '7a') },
  { deg: 0, label: (zh: boolean) => (zh ? '13' : '1p') },
  { deg: 90, label: (zh: boolean) => (zh ? '19' : '7p') },
  { deg: 180, label: (zh: boolean) => (zh ? '1' : '1a') },
];

export function CircularTimeRing({
  wakeHour, wakeMinute, bedtimeHour, bedtimeMinute,
  lang = 'zh', onWakeChange, onBedtimeChange, onCommit,
}: CircularTimeRingProps) {
  const zh = lang === 'zh';
  const svgRef = useRef<SVGSVGElement>(null);
  const [dragging, setDragging] = useState<Which | null>(null);

  const wakeAngle = timeToAngle(wakeHour, wakeMinute);
  const bedAngle = timeToAngle(bedtimeHour, bedtimeMinute);
  const wakePos = polarToXY(wakeAngle, RADIUS);
  const bedPos = polarToXY(bedAngle, RADIUS);

  const getAngleFromEvent = useCallback((e: PointerEvent) => {
    if (!svgRef.current) return 0;
    const rect = svgRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left - CX * (rect.width / SIZE);
    const y = e.clientY - rect.top - CY * (rect.height / SIZE);
    return (Math.atan2(y, x) * 180) / Math.PI;
  }, []);

  const emit = useCallback((which: Which, h: number, m: number) => {
    if (which === 'wake') onWakeChange(h, m);
    else onBedtimeChange(h, m);
  }, [onWakeChange, onBedtimeChange]);

  const handleMove = useCallback((e: PointerEvent) => {
    if (!dragging) return;
    e.preventDefault();
    const { h, m } = angleToTime(getAngleFromEvent(e));
    emit(dragging, h, m);
  }, [dragging, getAngleFromEvent, emit]);

  const handleUp = useCallback(() => {
    setDragging(null);
    onCommit?.();
  }, [onCommit]);

  useEffect(() => {
    if (!dragging) return;
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [dragging, handleMove, handleUp]);

  const start = (which: Which) => (e: ReactPointerEvent) => {
    e.preventDefault();
    setDragging(which);
  };

  const nudge = (which: Which, h: number, m: number) => (e: ReactKeyboardEvent) => {
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const total = (((h * 60 + m + dir * 5) % 1440) + 1440) % 1440;
    emit(which, Math.floor(total / 60), total % 60);
  };

  const wakeTotal = wakeHour * 60 + wakeMinute;
  const bedTotal = bedtimeHour * 60 + bedtimeMinute;
  let awakeMins = bedTotal - wakeTotal;
  if (awakeMins < 0) awakeMins += 24 * 60;
  const awakeHrs = Math.floor(awakeMins / 60);
  const awakeMinsRem = awakeMins % 60;

  const handle = (which: Which, pos: { x: number; y: number }, h: number, m: number) => {
    const isWake = which === 'wake';
    const Glyph = isWake ? DoodleSun : DoodleMoon;
    const scale = HANDLE_BOX / 40;
    return (
      <g
        role="slider"
        tabIndex={0}
        aria-label={isWake ? (zh ? '起床时间' : 'Wake up') : (zh ? '睡觉时间' : 'Bedtime')}
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={1435}
        aria-valuenow={h * 60 + m}
        aria-valuetext={formatClockHM(h, m)}
        data-testid={`ring-handle-${which}`}
        className="cursor-grab outline-none focus-visible:[&>path]:stroke-primary active:cursor-grabbing"
        onPointerDown={start(which)}
        onKeyDown={nudge(which, h, m)}
        onKeyUp={e => { if (e.key.startsWith('Arrow')) onCommit?.(); }}
      >
        <path
          d={BLOB_PATHS[isWake ? 0 : 2]}
          transform={`translate(${pos.x - HANDLE_BOX / 2} ${pos.y - HANDLE_BOX / 2}) scale(${scale})`}
          fill="hsl(var(--card))"
          stroke="hsl(var(--foreground))"
          strokeWidth={1.6}
          vectorEffect="non-scaling-stroke"
          strokeLinejoin="round"
        />
        <svg x={pos.x - GLYPH / 2} y={pos.y - GLYPH / 2} width={GLYPH} height={GLYPH} className="pointer-events-none text-foreground" overflow="visible">
          <Glyph size={GLYPH} strokeWidth={1.6} />
        </svg>
        <circle data-testid={`ring-hit-${which}`} cx={pos.x} cy={pos.y} r={HIT_R} fill="transparent" />
      </g>
    );
  };

  return (
    <div className="flex justify-center">
      <svg
        ref={svgRef}
        width={SIZE}
        height={SIZE}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="touch-none"
      >
        {/* Hand-drawn track: thin dashed ink, not draggable */}
        <path
          data-testid="ring-track"
          d={wobblyArc(-90, 270, SEED)}
          fill="none"
          stroke="hsl(var(--muted-foreground))"
          strokeWidth={1.4}
          strokeDasharray="2 5"
          strokeLinecap="round"
          opacity={0.6}
        />

        {/* Hour ticks + labels */}
        {TICKS.map(t => {
          const a = polarToXY(t.deg, RADIUS + 12);
          const b = polarToXY(t.deg, RADIUS + 18);
          const l = polarToXY(t.deg, RADIUS + 27);
          return (
            <g key={t.deg} className="pointer-events-none">
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="hsl(var(--muted-foreground))" strokeWidth={1.4} strokeLinecap="round" opacity={0.6} />
              <text x={l.x} y={l.y} textAnchor="middle" dominantBaseline="central" className="fill-muted-foreground text-caption2">{t.label(zh)}</text>
            </g>
          );
        })}

        {/* Awake arc: same wobble as the track so they overlap */}
        <path
          data-testid="ring-awake"
          d={wobblyArc(wakeAngle, bedAngle, SEED)}
          fill="none"
          stroke="hsl(var(--primary))"
          strokeWidth={5.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {handle('wake', wakePos, wakeHour, wakeMinute)}
        {handle('bedtime', bedPos, bedtimeHour, bedtimeMinute)}

        {/* Center: awake duration */}
        <text
          x={CX} y={CY - 10}
          textAnchor="middle" dominantBaseline="central"
          data-testid="awake-duration"
          className="fill-foreground text-title1"
        >
          {awakeHrs}h{awakeMinsRem > 0 ? pad(awakeMinsRem) : ''}
        </text>
        <text
          x={CX} y={CY + 15}
          textAnchor="middle" dominantBaseline="central"
          data-testid="awake-label"
          className="fill-muted-foreground text-caption"
        >
          {zh ? '清醒时长' : 'awake'}
        </text>
      </svg>
    </div>
  );
}
