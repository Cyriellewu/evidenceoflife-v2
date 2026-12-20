import { useEffect, useRef } from 'react';
import {
  dropTargetFromElements,
  edgeScrollStep,
  touchDragPhase,
  type TaskDropTarget,
} from '@/lib/touchTaskDrag';

const IGNORE = 'button, input, textarea, a, select, [contenteditable="true"]';

/** Nearest ancestor that actually scrolls vertically (the list), else the page. */
export function scrollParent(el: Element): Element {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight + 1) return p;
  }
  return document.scrollingElement ?? document.documentElement;
}

let overZone: HTMLElement | null = null;
/**
 * Highlights the drop zone a dragged task would land in (`data-drop-over`, styled
 * where the zone is rendered); null clears it. Shared by mouse and touch drags.
 */
export function markDropZone(zone: HTMLElement | null) {
  if (zone === overZone) return;
  overZone?.removeAttribute('data-drop-over');
  overZone = zone;
  zone?.setAttribute('data-drop-over', '');
}

/** Scrolls `scroller` each frame while the dragged point sits near its visible top or bottom edge. */
export function edgeAutoScroll(scroller: Element) {
  let y: number | null = null;
  let raf: number | null = null;
  const tick = () => {
    raf = null;
    if (y == null) return;
    const isPage = scroller === document.scrollingElement || scroller === document.documentElement;
    const r = isPage ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();
    const step = edgeScrollStep(y, Math.max(0, r.top), Math.min(window.innerHeight, r.bottom));
    if (step) scroller.scrollTop += step;
    raf = requestAnimationFrame(tick);
  };
  return {
    move(nextY: number) { y = nextY; if (raf == null) raf = requestAnimationFrame(tick); },
    stop() { y = null; if (raf != null) cancelAnimationFrame(raf); raf = null; },
  };
}

/**
 * Mouse (HTML5) drag of a Plan task: scroll the list near its edges, and clear the
 * zone highlight off the zones and when the drag ends. `anchor` is any element inside the list.
 */
export function useMouseTaskDragAssist(active: boolean, anchor: () => Element | null) {
  const anchorRef = useRef(anchor);
  anchorRef.current = anchor;
  useEffect(() => {
    if (!active) return;
    const el = anchorRef.current();
    const scroller = el ? scrollParent(el) : null;
    const scroll = scroller ? edgeAutoScroll(scroller) : null;
    const onOver = (e: DragEvent) => {
      // Off every zone: drop the highlight (dragleave's relatedTarget is unreliable, so it would flicker).
      if (!(e.target instanceof Element && e.target.closest('[data-drop-segment],[data-drop-flat]'))) markDropZone(null);
      if (!scroller || !scroll) return;
      // Only while over the list's column: heading for the timeline beside it must not scroll the list.
      const r = scroller.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right) scroll.stop();
      else scroll.move(e.clientY);
    };
    const onEnd = () => { scroll?.stop(); markDropZone(null); };
    // Capture: zones (and the timeline) stop dragover from bubbling.
    document.addEventListener('dragover', onOver, true);
    document.addEventListener('dragend', onEnd);
    document.addEventListener('drop', onEnd);
    return () => {
      onEnd();
      document.removeEventListener('dragover', onOver, true);
      document.removeEventListener('dragend', onEnd);
      document.removeEventListener('drop', onEnd);
    };
  }, [active]);
}

/**
 * Press-and-hold, then drag a Plan task row with a finger. Rows carry
 * `data-task-row`; drop zones carry `data-drop-segment` / `data-drop-index` /
 * `data-drop-flat` (see dropTargetFromElements). A swipe that starts moving
 * before the hold is left to the browser, so the list still scrolls. A mouse
 * keeps using the rows' native HTML5 drag.
 */
export function useTouchTaskDrag(enabled: boolean, onDrop: (taskId: string, target: TaskDropTarget) => void) {
  const onDropRef = useRef(onDrop);
  onDropRef.current = onDrop;

  useEffect(() => {
    if (!enabled) return;
    type Gesture = {
      id: string; row: HTMLElement; x0: number; y0: number; t0: number;
      cancelled: boolean; dragging: boolean; ghost: HTMLElement | null; dx: number; dy: number;
      target: TaskDropTarget | null; scroll: ReturnType<typeof edgeAutoScroll> | null;
    };
    let g: Gesture | null = null;

    const finish = (drop: boolean) => {
      const cur = g;
      if (!cur) return;
      g = null;
      cur.scroll?.stop();
      cur.row.removeEventListener('touchmove', onRowMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onCancel);
      markDropZone(null);
      cur.ghost?.remove();
      cur.row.style.opacity = '';
      if (drop && cur.dragging && cur.target) onDropRef.current(cur.id, cur.target);
    };

    function onRowMove(e: TouchEvent) {
      if (!g || g.cancelled) return;
      const t = e.touches[0];
      const dist = Math.hypot(t.clientX - g.x0, t.clientY - g.y0);
      const phase = touchDragPhase(performance.now() - g.t0, dist, g.dragging);
      if (phase === 'cancelled') { g.cancelled = true; return; }
      if (phase === 'pending' || phase === 'armed') return;
      if (!g.dragging) {
        g.dragging = true;
        const r = g.row.getBoundingClientRect();
        const ghost = g.row.cloneNode(true) as HTMLElement;
        ghost.removeAttribute('data-task-row');
        ghost.removeAttribute('draggable');
        ghost.querySelectorAll('[draggable],[data-task-row]').forEach((n) => { n.removeAttribute('draggable'); n.removeAttribute('data-task-row'); });
        ghost.setAttribute('data-touch-drag-ghost', '');
        Object.assign(ghost.style, {
          position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`,
          margin: '0', zIndex: '9999', pointerEvents: 'none', opacity: '0.92',
          boxShadow: '0 10px 30px hsl(var(--foreground) / 0.18)', transition: 'none',
        });
        document.body.appendChild(ghost);
        g.ghost = ghost;
        g.dx = r.left - g.x0;
        g.dy = r.top - g.y0;
        g.row.style.opacity = '0.35';
        try { navigator.vibrate?.(8); } catch { /* not available (iOS) */ }
        g.scroll = edgeAutoScroll(scrollParent(g.row));
      }
      if (e.cancelable) e.preventDefault();
      g.scroll?.move(t.clientY);
      if (g.ghost) { g.ghost.style.left = `${t.clientX + g.dx}px`; g.ghost.style.top = `${t.clientY + g.dy}px`; }
      const under = document.elementsFromPoint(t.clientX, t.clientY);
      g.target = dropTargetFromElements(under);
      const zone = g.target
        ? (under.map((el) => el.closest<HTMLElement>('[data-drop-segment],[data-drop-flat]')).find(Boolean) ?? null)
        : null;
      markDropZone(zone);
    }
    function onEnd() { finish(true); }
    function onCancel() { finish(false); }

    const onStart = (e: TouchEvent) => {
      finish(false);
      const target = e.target instanceof Element ? e.target : null;
      const row = target?.closest<HTMLElement>('[data-task-row]');
      if (!row || e.touches.length !== 1 || target!.closest(IGNORE)) return;
      const t = e.touches[0];
      g = {
        id: row.dataset.taskRow!, row, x0: t.clientX, y0: t.clientY, t0: performance.now(),
        cancelled: false, dragging: false, ghost: null, dx: 0, dy: 0, target: null, scroll: null,
      };
      // Non-passive and on the row itself: iOS only honours preventDefault for a listener present when the touch began.
      row.addEventListener('touchmove', onRowMove, { passive: false });
      document.addEventListener('touchend', onEnd, { passive: true });
      document.addEventListener('touchcancel', onCancel, { passive: true });
    };
    // While a finger is down on a row, the OS long-press menu and native drag would fight this gesture.
    const suppress = (e: Event) => { if (g) { e.preventDefault(); e.stopPropagation(); } };

    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('contextmenu', suppress, true);
    document.addEventListener('dragstart', suppress, true);
    return () => {
      finish(false);
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('contextmenu', suppress, true);
      document.removeEventListener('dragstart', suppress, true);
    };
  }, [enabled]);
}

