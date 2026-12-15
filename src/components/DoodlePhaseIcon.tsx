import { cn } from '@/lib/utils';

/**
 * Small hand-drawn icons for the day-phase headings (Morning / Midday /
 * Afternoon / Evening / Night / Anytime). Same style as DoodleEmoji: 24 grid,
 * 1.6 stroke, round caps, `currentColor`, faint pencil shade. Decorative: the
 * heading text carries the meaning, so the svg is aria-hidden.
 */
export type DoodlePhase = 'morning' | 'midday' | 'afternoon' | 'evening' | 'night' | 'anytime';

interface PhaseDoodle {
  shade?: string;
  d: string;
}

const PHASES: Record<DoodlePhase, PhaseDoodle> = {
  // Half sun on the horizon with short rays.
  morning: {
    shade: 'M7 17a5 5 0 0 1 10 0z',
    d: 'M7 17a5 5 0 0 1 10 0 M3 17.2h2.4 M18.6 17.2H21 M5.2 20.6h13.6 M12 6.2v2.2 M5.9 9.6l1.5 1.4 M18.1 9.6l-1.5 1.4',
  },
  // Full sun, rays all round.
  midday: {
    shade: 'M12 8.4a3.6 3.6 0 1 1-.1 7.2 3.6 3.6 0 0 1 .1-7.2z',
    d: 'M12 8.4a3.6 3.6 0 1 1-.1 7.2 3.6 3.6 0 0 1 .1-7.2z M12 2.8v2.4 M12 18.8v2.4 M2.8 12h2.4 M18.8 12h2.4 M5.5 5.6l1.7 1.6 M16.8 16.8l1.7 1.6 M5.5 18.4l1.7-1.6 M16.8 7.2l1.7-1.6',
  },
  // Sun sitting low over the horizon.
  afternoon: {
    shade: 'M14 7.1a3.4 3.4 0 1 1-.1 6.8 3.4 3.4 0 0 1 .1-6.8z',
    d: 'M14 7.1a3.4 3.4 0 1 1-.1 6.8 3.4 3.4 0 0 1 .1-6.8z M14 2.6v1.4 M8.6 5.1l1 1 M19.4 5.1l-1 1 M6.6 10.5H8 M20 10.5h1.4 M3.5 17.6h17 M7.4 20.8h9.2',
  },
  // Crescent moon.
  evening: {
    shade: 'M19.6 14.6A8 8 0 1 1 9.4 4.4a6.4 6.4 0 0 0 10.2 10.2z',
    d: 'M19.6 14.6A8 8 0 1 1 9.4 4.4a6.4 6.4 0 0 0 10.2 10.2z',
  },
  // Smaller crescent with stars.
  night: {
    shade: 'M16.6 15.4A6.6 6.6 0 1 1 8.6 7.4a5.4 5.4 0 0 0 8 8z',
    d: 'M16.6 15.4A6.6 6.6 0 1 1 8.6 7.4a5.4 5.4 0 0 0 8 8z M17.6 3.6v3 M16.1 5.1h3 M20.4 10.2v1.8 M19.5 11.1h1.8',
  },
  // A loose clock: no fixed hour.
  anytime: {
    shade: 'M12 3.6a8.4 8.4 0 1 1-.1 16.8A8.4 8.4 0 0 1 12 3.6z',
    d: 'M12 3.6a8.4 8.4 0 1 1-.1 16.8A8.4 8.4 0 0 1 12 3.6z M12 7.8V12l3 1.8',
  },
};

/** Phase for an hour of the day, matching the Recap headings. */
export function phaseForHour(hour: number): Exclude<DoodlePhase, 'anytime'> {
  // Small hours (00:00–04:59) are still the night before, not the morning.
  if (hour < 5) return 'night';
  if (hour < 12) return 'morning';
  if (hour < 14) return 'midday';
  if (hour < 17) return 'afternoon';
  if (hour < 20) return 'evening';
  return 'night';
}

export function DoodlePhaseIcon({ phase, className }: { phase: DoodlePhase; className?: string }) {
  const doodle = PHASES[phase];
  return (
    <svg
      data-testid="doodle-phase-icon"
      data-phase={phase}
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('inline-block h-4 w-4 shrink-0', className)}
    >
      {doodle.shade && <path d={doodle.shade} fill="currentColor" fillOpacity={0.16} stroke="none" />}
      <path d={doodle.d} />
    </svg>
  );
}
