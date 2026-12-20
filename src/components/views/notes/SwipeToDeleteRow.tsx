import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { lockAxis } from '@/lib/navSwipe';
import { EDGE_GUARD_PX } from '@/lib/calendarSwipe';
import { useLanguage } from '@/hooks/useLanguage';

/** Width (px) of the Delete button a left swipe reveals. Past half of it on release, the row stays open. */
export const SWIPE_DELETE_PX = 88;
const MAX_PULL_PX = 140;

interface Props {
  onDelete: () => void;
  children: ReactNode;
  className?: string;
  /** Only fingers and pens swipe (a mouse drag stays free for native drag and drop). */
  touchOnly?: boolean;
  /**
   * A finger that rested this long (ms) before moving is a press-and-hold drag,
   * not a swipe: leave it to the row's own drag handler.
   */
  maxHoldMs?: number;
}

/**
 * A row that a left swipe slides open to reveal a red Delete button, as on iOS.
 * The swipe itself never deletes (owner: "划了就删了" was wrong): only a tap on
 * Delete does. A short swipe springs back; a tap on the row, a tap anywhere else
 * or a right swipe closes it. Vertical movement is left to the browser so lists
 * still scroll.
 */
export function SwipeToDeleteRow({ onDelete, children, className, touchOnly = false, maxHoldMs }: Props) {
  const { lang } = useLanguage();
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const open = !dragging && dx === -SWIPE_DELETE_PX;
  const start = useRef<{ x: number; y: number; id: number; t: number; base: number } | null>(null);
  const locked = useRef<'x' | 'y' | null>(null);
  const moved = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const pressId = useRef<number | null>(null);
  const remove = () => { setDx(0); onDelete(); };

  // An open row closes when you touch anywhere outside it.
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setDx(0);
    };
    document.addEventListener('pointerdown', close, true);
    return () => document.removeEventListener('pointerdown', close, true);
  }, [open]);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && (touchOnly || e.button !== 0)) return;
    // Text fields keep their own caret/selection drags.
    if ((e.target as Element).closest?.('input, textarea')) return;
    // The screen's left edge opens the nav drawer.
    if (e.clientX <= EDGE_GUARD_PX) return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, t: performance.now(), base: dx };
    locked.current = null;
    moved.current = false;
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    const ddx = e.clientX - s.x;
    const ddy = e.clientY - s.y;
    if (!locked.current) {
      const axis = lockAxis(ddx, ddy);
      if (!axis) return;
      if (axis === 'x' && s.base === 0 && maxHoldMs != null && performance.now() - s.t >= maxHoldMs) {
        start.current = null;
        return;
      }
      locked.current = axis;
      if (axis === 'x') {
        try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* not capturable */ }
        setDragging(true);
      } else {
        start.current = null;
        return;
      }
    }
    moved.current = true;
    setDx(Math.max(-MAX_PULL_PX, Math.min(0, s.base + ddx)));
  };

  const finish = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    start.current = null;
    const wasX = locked.current === 'x';
    locked.current = null;
    setDragging(false);
    if (!wasX) {
      // A plain tap on an open row closes it (and must not also press the row).
      if (s.base !== 0) { setDx(0); moved.current = true; }
      return;
    }
    const final = Math.min(0, s.base + e.clientX - s.x);
    setDx(!cancelled && final <= -SWIPE_DELETE_PX / 2 ? -SWIPE_DELETE_PX : 0);
  };

  const pull = Math.min(1, Math.abs(dx) / SWIPE_DELETE_PX);
  const label = lang === 'zh' ? '删除' : 'Delete';

  return (
    <div ref={rootRef} className={cn('relative overflow-hidden rounded-md', className)} data-testid="swipe-row" data-swipe-open={open ? 'true' : undefined} data-no-swipe data-no-pane-swipe>
      <button
        type="button"
        data-testid="swipe-delete"
        aria-label={label}
        aria-hidden={open ? undefined : true}
        tabIndex={open ? 0 : -1}
        // A tap acts on pointerup: in Notes the row's long-press menu and drag
        // handlers above swallow the touch click. Keyboard still uses click.
        onPointerDown={e => { e.stopPropagation(); pressId.current = e.pointerId; }}
        onPointerUp={e => {
          e.stopPropagation();
          if (pressId.current !== e.pointerId) return;
          pressId.current = null;
          remove();
        }}
        onPointerCancel={() => { pressId.current = null; }}
        onClick={e => { if (e.detail === 0) remove(); }}
        className="absolute inset-y-0 right-0 flex items-center justify-center gap-1.5 bg-destructive text-footnote font-medium text-destructive-foreground"
        style={{ width: Math.max(0, -dx), opacity: dx === 0 ? 0 : 0.4 + 0.6 * pull, pointerEvents: open ? 'auto' : 'none' }}
      >
        <Trash2 size={15} aria-hidden />
        <span>{label}</span>
      </button>
      <div
        data-swiping={dragging ? 'true' : 'false'}
        className={cn('relative touch-pan-y', !dragging && 'transition-transform duration-200 ease-out')}
        style={{ transform: dx ? `translateX(${dx}px)` : undefined }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={e => finish(e, false)}
        onPointerCancel={e => finish(e, true)}
        onClickCapture={e => {
          // A drag, or the tap that closed an open row, must not also press the row.
          if (moved.current) { e.stopPropagation(); e.preventDefault(); moved.current = false; }
        }}
      >
        {children}
      </div>
    </div>
  );
}
