import { useEffect, useRef } from 'react';
import {
  dropTargetFromElements,
  touchDragPhase,
  type TaskDropTarget,
} from '@/lib/touchTaskDrag';

const IGNORE = 'button, input, textarea, a, select, [contenteditable="true"]';
const OVER_STYLE = '2px dashed hsl(var(--primary) / 0.4)';

/** Nearest ancestor that actually scrolls vertically (the list), else the page. */
function scrollParent(el: Element): Element {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight + 1) return p;
  }
  return document.scrollingElement ?? document.documentElement;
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
      y: number; target: TaskDropTarget | null; over: HTMLElement | null; raf: number | null;
    };
    let g: Gesture | null = null;

    const clearOver = () => { if (g?.over) { g.over.style.outline = ''; g.over.style.outlineOffset = ''; g.over = null; } };

    const finish = (drop: boolean) => {
      const cur = g;
      if (!cur) return;
      g = null;
      if (cur.raf != null) cancelAnimationFrame(cur.raf);
      cur.row.removeEventListener('touchmove', onRowMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onCancel);
      if (cur.over) { cur.over.style.outline = ''; cur.over.style.outlineOffset = ''; }
      cur.ghost?.remove();
      cur.row.style.opacity = '';
      if (drop && cur.dragging && cur.target) onDropRef.current(cur.id, cur.target);
    };

    const autoScroll = () => {
      if (!g?.dragging) return;
      const edge = 90;
      const dir = g.y < edge ? -1 : g.y > window.innerHeight - edge * 1.4 ? 1 : 0;
      if (dir) scrollParent(g.row).scrollTop += dir * 10;
      g.raf = requestAnimationFrame(autoScroll);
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
        g.raf = requestAnimationFrame(autoScroll);
      }
      if (e.cancelable) e.preventDefault();
      g.y = t.clientY;
      if (g.ghost) { g.ghost.style.left = `${t.clientX + g.dx}px`; g.ghost.style.top = `${t.clientY + g.dy}px`; }
      const under = document.elementsFromPoint(t.clientX, t.clientY);
      g.target = dropTargetFromElements(under);
      const zone = g.target
        ? (under.map((el) => el.closest<HTMLElement>('[data-drop-segment],[data-drop-flat]')).find(Boolean) ?? null)
        : null;
      if (zone !== g.over) {
        clearOver();
        if (zone) { zone.style.outline = OVER_STYLE; zone.style.outlineOffset = '4px'; g.over = zone; }
      }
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
        cancelled: false, dragging: false, ghost: null, dx: 0, dy: 0, y: t.clientY, target: null, over: null, raf: null,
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

