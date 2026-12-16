import { TIMELINE_CANVAS_LIGHT } from './planTimelinePrimitives';

/** Dark/light colour tokens for the Plan timeline canvas, ghost previews and suggestion toolbar. */
export function getTimelineTheme(isDarkMode: boolean) {
  const timelineCanvasBg = isDarkMode ? 'hsl(240 5% 6%)' : TIMELINE_CANVAS_LIGHT;
  const timelineHourLineColor = isDarkMode ? 'hsl(240 4% 100% / 0.10)' : 'rgba(55, 55, 62, 0.065)';
  const timelineHalfHourLineColor = isDarkMode ? 'hsl(240 4% 100% / 0.045)' : 'rgba(55, 55, 62, 0.028)';
  const timelineRailLabelColor = isDarkMode ? 'hsl(240 5% 86% / 0.42)' : 'rgba(75, 75, 80, 0.38)';
  const timelinePastTint = isDarkMode ? 'hsl(240 4% 100% / 0.018)' : 'rgba(15, 23, 42, 0.014)';
  // Ghost auto-plan preview: proposed, not committed. Everything follows the
  // user's accent (--primary), so a purple/plum accent never shows orange here.
  // Focus = dashed primary; background (parallel) = softer neutral dots.
  const ghostFocusBg = isDarkMode ? 'hsl(var(--primary) / 0.16)' : 'hsl(var(--primary) / 0.10)';
  const ghostFocusEdge = 'hsl(var(--primary) / 0.60)';
  const ghostBgBg = 'hsl(var(--foreground) / 0.05)';
  const ghostBgEdge = 'hsl(var(--foreground) / 0.32)';
  const suggestionToolbarBg = isDarkMode ? 'hsl(240 4% 8% / 0.80)' : 'hsl(0 0% 100% / 0.78)';
  const suggestionToolbarBorder = 'hsl(var(--border) / 0.7)';
  const suggestionToolbarLabelBg = 'hsl(var(--primary) / 0.14)';
  const suggestionToolbarLabelFg = 'hsl(var(--primary))';
  const suggestionToolbarActionBg = isDarkMode ? 'hsl(0 0% 0% / 0.18)' : 'hsl(0 0% 100% / 0.58)';
  const suggestionToolbarActionBorder = 'hsl(var(--border) / 0.7)';

  return {
    timelineCanvasBg,
    timelineHourLineColor,
    timelineHalfHourLineColor,
    timelineRailLabelColor,
    timelinePastTint,
    ghostFocusBg,
    ghostFocusEdge,
    ghostBgBg,
    ghostBgEdge,
    suggestionToolbarBg,
    suggestionToolbarBorder,
    suggestionToolbarLabelBg,
    suggestionToolbarLabelFg,
    suggestionToolbarActionBg,
    suggestionToolbarActionBorder,
  };
}
