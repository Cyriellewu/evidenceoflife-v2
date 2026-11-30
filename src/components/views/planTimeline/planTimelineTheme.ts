import { TIMELINE_CANVAS_LIGHT } from './planTimelinePrimitives';

/** Dark/light colour tokens for the Plan timeline canvas, ghost previews and suggestion toolbar. */
export function getTimelineTheme(isDarkMode: boolean) {
  const timelineCanvasBg = isDarkMode ? 'hsl(240 5% 6%)' : TIMELINE_CANVAS_LIGHT;
  const timelineHourLineColor = isDarkMode ? 'hsl(240 4% 100% / 0.10)' : 'rgba(55, 55, 62, 0.065)';
  const timelineHalfHourLineColor = isDarkMode ? 'hsl(240 4% 100% / 0.045)' : 'rgba(55, 55, 62, 0.028)';
  const timelineRailLabelColor = isDarkMode ? 'hsl(240 5% 86% / 0.42)' : 'rgba(75, 75, 80, 0.38)';
  const timelinePastTint = isDarkMode ? 'hsl(240 4% 100% / 0.018)' : 'rgba(15, 23, 42, 0.014)';
  // Ghost auto-plan preview — half-real placements. Warm primary tint, dashed so it
  // reads as "proposed, not committed". Focus = solid dash; background = softer dots.
  const ghostFocusBg = isDarkMode ? 'hsl(24 46% 58% / 0.14)' : 'hsl(24 55% 48% / 0.10)';
  const ghostFocusEdge = isDarkMode ? 'hsl(24 50% 68% / 0.55)' : 'hsl(24 55% 46% / 0.50)';
  const ghostBgBg = isDarkMode ? 'hsl(150 22% 52% / 0.12)' : 'hsl(150 28% 40% / 0.09)';
  const ghostBgEdge = isDarkMode ? 'hsl(150 26% 62% / 0.45)' : 'hsl(150 30% 40% / 0.42)';
  const suggestionToolbarBg = isDarkMode ? 'hsl(240 4% 8% / 0.80)' : 'hsl(0 0% 100% / 0.78)';
  const suggestionToolbarBorder = isDarkMode ? 'hsl(0 0% 100% / 0.08)' : 'hsl(24 12% 40% / 0.12)';
  const suggestionToolbarLabelBg = isDarkMode ? 'hsl(24 46% 58% / 0.16)' : 'hsl(24 55% 48% / 0.12)';
  const suggestionToolbarLabelFg = isDarkMode ? 'hsl(24 58% 76%)' : 'hsl(24 46% 34%)';
  const suggestionToolbarActionBg = isDarkMode ? 'hsl(0 0% 0% / 0.18)' : 'hsl(0 0% 100% / 0.58)';
  const suggestionToolbarActionBorder = isDarkMode ? 'hsl(0 0% 100% / 0.08)' : 'hsl(24 12% 40% / 0.12)';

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
