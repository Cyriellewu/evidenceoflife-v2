// Horizontal swipe between the phone Today panes (Tasks / Timeline / Recap).
// Pure helpers so thresholds are unit tested; the hook lives in
// src/hooks/useTodayPaneSwipe.ts.

import type { TodayPane } from '@/components/PlanPaneSwitcher';

/** Touches starting this close to the left edge belong to the nav drawer. */
export const EDGE_GUARD_PX = 28;
/** Movement (px) before a gesture commits to an axis. */
export const SWIPE_LOCK_PX = 10;
/** Horizontal distance (px) that commits a swipe on release. */
export const SWIPE_DISTANCE_PX = 56;
/** Speed (px/ms) that commits a shorter swipe. */
export const SWIPE_FLICK_VELOCITY = 0.35;
/** A press that waits this long (ms) before moving is a drag-and-drop hold, not a swipe. */
export const SWIPE_HOLD_MS = 350;

export const TODAY_PANES: readonly TodayPane[] = ['list', 'timeline', 'recap'];

/** Pane reached by a swipe; `dx < 0` (finger moves left) goes to the next pane. */
export function nextPane(current: TodayPane, dx: number): TodayPane | null {
  const i = TODAY_PANES.indexOf(current);
  const j = dx < 0 ? i + 1 : i - 1;
  return j >= 0 && j < TODAY_PANES.length ? TODAY_PANES[j] : null;
}

/** Whether a finished horizontal drag should switch panes. */
export function shouldSwitch(dx: number, dy: number, dt: number): boolean {
  const ax = Math.abs(dx);
  if (ax < SWIPE_LOCK_PX || ax < Math.abs(dy) * 1.5) return false;
  const velocity = ax / Math.max(dt, 1);
  return ax >= SWIPE_DISTANCE_PX || (ax >= 32 && velocity >= SWIPE_FLICK_VELOCITY);
}

/** True when the touch starts somewhere a horizontal swipe must not be taken over. */
export function isSwipeBlocked(target: EventTarget | null): boolean {
  let el = target instanceof Element ? target : null;
  while (el && el !== document.body) {
    if (el.matches('input, textarea, select, [contenteditable="true"], [role="dialog"], [data-no-pane-swipe], [draggable="true"]')) return true;
    const style = getComputedStyle(el);
    if (style.touchAction === 'none') return true;
    if ((style.overflowX === 'auto' || style.overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 1) return true;
    el = el.parentElement;
  }
  return false;
}

let directionTimer: number | undefined;

/**
 * Tells CSS which way the incoming pane should slide (html[data-pane-dir],
 * see index.css). Cleared shortly after so unrelated pane changes stay static.
 */
export function markPaneDirection(from: TodayPane, to: TodayPane) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-pane-dir', TODAY_PANES.indexOf(to) > TODAY_PANES.indexOf(from) ? 'next' : 'prev');
  window.clearTimeout(directionTimer);
  directionTimer = window.setTimeout(() => root.removeAttribute('data-pane-dir'), 600);
}
