import type { CSSProperties, ReactNode } from 'react';
import { SketchOutline, sketchRadiusCss } from '@/components/doodles/SketchOutline';
import { DoodleCrayonOverlay, DoodleHatchOverlay } from '@/components/DoodleCircle';
import { BLOCK_CORNER_PX, TIMELINE_CANVAS_LIGHT, timelineBlockShell } from '@/components/views/planTimeline/planTimelinePrimitives';
import {
  BLOCK_OUTLINE_ALPHA_DARK,
  BLOCK_OUTLINE_ALPHA_LIGHT,
  BLOCK_OUTLINE_WIDTH,
  LOGGED_GRAIN_ALPHA_DARK,
  LOGGED_GRAIN_ALPHA_LIGHT,
} from '@/components/views/planTimeline/planTimelineConstants';

/** done = finished task (pencil hatch); logged = happened (crayon grain); future = not yet. */
export type CalendarBlockState = 'done' | 'logged' | 'future';

/**
 * Calendar Day / Week blocks painted exactly like Plan › Timeline blocks
 * (pm audit #7): the same solid restrained fill (`timelineBlockShell`), the
 * same 2px colour edge in dark, the same hatch / grain and pencilled outline,
 * the same white title. One visual language for the same day.
 */
export function calendarBlockPaint(id: string, accent: string, isDarkMode: boolean, state: CalendarBlockState): {
  /** Fill, edge and corners for the block's own element. */
  style: CSSProperties;
  /** Hatch / grain texture: render inside the filled element. */
  texture: ReactNode;
  /** Pencilled outline: render beside the filled element (it draws just past the edge). */
  outline: ReactNode;
  titleStyle: CSSProperties;
  /** Secondary text (time, duration), as Plan draws it. */
  metaClassName: string;
} {
  const intensity = state === 'done' ? 'done' : state === 'logged' ? 'actual' : 'ghost';
  const shell = timelineBlockShell(isDarkMode, isDarkMode ? 'hsl(240 5% 15%)' : TIMELINE_CANVAS_LIGHT, accent, intensity);
  const radius = isDarkMode ? BLOCK_CORNER_PX : 6;
  const corner = sketchRadiusCss(id, radius);
  const alpha = (a: number) => `color-mix(in srgb, ${accent} ${Math.round(Math.min(1, a) * 100)}%, transparent)`;
  const edge = (a: number) => (isDarkMode ? Math.min(1, a * 1.15) : a * 1.08);
  return {
    style: {
      borderRadius: corner,
      background: shell.background,
      borderLeft: isDarkMode ? `2px solid ${alpha(edge(state === 'done' ? 0.34 : state === 'future' ? 0.18 : 0.38))}` : 'none',
      boxShadow: shell.shadow,
    },
    texture: state === 'done'
      ? <DoodleHatchOverlay color={alpha(isDarkMode ? edge(0.4) : 0.3)} radius={corner} />
      : state === 'logged'
        ? <DoodleCrayonOverlay color={alpha(isDarkMode ? LOGGED_GRAIN_ALPHA_DARK : LOGGED_GRAIN_ALPHA_LIGHT)} radius={corner} />
        : null,
    outline: (
        <SketchOutline
          seed={id}
          color={alpha(edge(isDarkMode ? BLOCK_OUTLINE_ALPHA_DARK : BLOCK_OUTLINE_ALPHA_LIGHT))}
          radius={radius}
          width={BLOCK_OUTLINE_WIDTH}
        />
    ),
    titleStyle: {
      fontWeight: 500,
      color: isDarkMode ? 'hsl(0 0% 100% / 0.95)' : 'hsl(var(--foreground))',
      textShadow: isDarkMode ? '0 1px 1.5px rgba(0,0,0,0.30)' : undefined,
    },
    metaClassName: 'tabular-nums text-muted-foreground/70',
  };
}
