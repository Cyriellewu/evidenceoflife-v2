import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { lockAxis } from '@/lib/navSwipe';
import { EDGE_GUARD_PX } from '@/lib/calendarSwipe';

/** Leftward travel (px) past which letting go deletes the row. */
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
 * A row that deletes when dragged left past a threshold (touch, pen or mouse).
 * A red action is revealed behind it while dragging; a short drag springs back.
 * Vertical movement is left to the browser so lists still scroll.
 */
export function SwipeToDeleteRow({ onDelete, children, className, touchOnly = false, maxHoldMs }: Props) {
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ x: number; y: number; id: number; t: number } | null>(null);
  const locked = useRef<'x' | 'y' | null>(null);
  const moved = useRef(false);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && (touchOnly || e.button !== 0)) return;
    // Text fields keep their own caret/selection drags.
    if ((e.target as Element).closest?.('input, textarea')) return;
    // The screen's left edge opens the nav drawer.
    if (e.clientX <= EDGE_GUARD_PX) return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, t: performance.now() };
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
      if (axis === 'x' && maxHoldMs != null && performance.now() - s.t >= maxHoldMs) {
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
    setDx(Math.max(-MAX_PULL_PX, Math.min(0, ddx)));
  };

  const finish = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    start.current = null;
    const wasX = locked.current === 'x';
    locked.current = null;
    setDragging(false);
    const final = Math.min(0, e.clientX - s.x);
    setDx(0);
    if (wasX && !cancelled && final <= -SWIPE_DELETE_PX) onDelete();
  };

  const pull = Math.min(1, Math.abs(dx) / SWIPE_DELETE_PX);

  return (
    <div className={cn('relative overflow-hidden rounded-md', className)} data-testid="swipe-row" data-no-swipe data-no-pane-swipe>
      <div
        aria-hidden
        className="absolute inset-y-0 right-0 flex items-center justify-end bg-destructive pr-3 text-destructive-foreground"
        style={{ width: Math.max(0, -dx), opacity: dx === 0 ? 0 : 0.4 + 0.6 * pull }}
      >
        <Trash2 size={16} />
      </div>
      <div
        data-swiping={dragging ? 'true' : 'false'}
        className={cn('relative touch-pan-y', !dragging && 'transition-transform duration-200 ease-out')}
        style={{ transform: dx ? `translateX(${dx}px)` : undefined }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={e => finish(e, false)}
        onPointerCancel={e => finish(e, true)}
        onClickCapture={e => {
          // A drag that ended on a button must not also press it.
          if (moved.current) { e.stopPropagation(); e.preventDefault(); moved.current = false; }
        }}
      >
        {children}
      </div>
    </div>
  );
}
