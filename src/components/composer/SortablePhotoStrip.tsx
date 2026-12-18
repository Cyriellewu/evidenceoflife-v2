import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useRef, type ReactNode } from 'react';
import { Loader2, X } from 'lucide-react';
import { StorageImage } from '@/components/StorageImage';
import { useLanguage } from '@/hooks/useLanguage';
import { cn } from '@/lib/utils';
import { photoIds, reorderPhotos } from './photoReorder';

/** 'view' / 'single' are the read-mode (Recap) sizes: bordered thumbs, no remove button. */
export type PhotoStripSize = 'sm' | 'lg' | 'view' | 'single';

const IMAGE_SIZE: Record<PhotoStripSize, string> = {
  sm: 'h-14 w-14 rounded-lg',
  lg: 'h-[132px] w-[108px] rounded-xl sm:h-[148px] sm:w-[120px]',
  view: 'h-[132px] w-[108px] rounded-xl border border-border/25 bg-muted/20 sm:h-[148px] sm:w-[120px]',
  // One photo shows whole, at its own aspect ratio (a fixed landscape box cut the
  // top and bottom off portrait shots). Bounded so a tall photo stays a card.
  single: 'block h-auto w-auto max-h-[340px] max-w-[min(78vw,320px)] rounded-xl border border-border/25 bg-muted/20 sm:max-h-[400px] sm:max-w-[400px]',
};

/** Read-mode (Recap) sizes get the hand-drawn frame. */
const DOODLE_SIZES: PhotoStripSize[] = ['view', 'single'];

/**
 * A slightly uneven, hand-drawn outline around a recap photo. Decorative only:
 * pointer-transparent, sits just outside the image box so layout never moves.
 * `fresh` wipes it in once (reduced-motion: no animation, see .doodle-wipe).
 */
function PhotoDoodleFrame({ fresh }: { fresh: boolean }) {
  return (
    <svg
      data-testid="photo-doodle-frame"
      aria-hidden
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className={cn('pointer-events-none absolute -inset-[3px] h-[calc(100%+6px)] w-[calc(100%+6px)] text-primary/45', fresh && 'doodle-wipe')}
    >
      <path
        d="M4 2.5 C28 0.8 62 3.2 96 1.6 C98.4 20 97.2 62 98.2 97 C70 98.8 34 96.6 2.4 98.4 C1 66 2.8 30 1.8 5.5 C2.4 3.6 3 3 4 2.5 Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

interface SortablePhotoStripProps {
  photos: string[];
  onReorder: (newPhotos: string[]) => void;
  /** Omit for read mode: no remove button is rendered. */
  onRemove?: (index: number) => void;
  /** Called when a photo is tapped / clicked (not when it is dragged). */
  onOpen?: (index: number) => void;
  size?: PhotoStripSize;
  className?: string;
  /** Calm in-progress badge on the first photo (e.g. "Cutting out…"); the strip stays interactive. */
  busyLabel?: string;
  /** Rendered after the last photo, inside the scrolling strip (e.g. an add button). */
  trailing?: ReactNode;
}

interface ItemProps {
  id: string;
  photo: string;
  index: number;
  size: PhotoStripSize;
  sortable: boolean;
  showCover: boolean;
  fresh: boolean;
  coverLabel: string;
  removeLabel: string;
  onRemove?: (index: number) => void;
  onOpen?: (index: number) => void;
  busyLabel?: string;
}

function SortablePhoto({ id, photo, index, size, sortable, showCover, fresh, coverLabel, removeLabel, onRemove, onOpen, busyLabel }: ItemProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled: !sortable,
  });
  const style = { transform: CSS.Translate.toString(transform), transition };
  const doodle = DOODLE_SIZES.includes(size);
  const image = (
    <StorageImage
      src={photo}
      alt=""
      draggable={false}
      onClick={onOpen ? () => onOpen(index) : undefined}
      {...(sortable ? attributes : {})}
      {...(sortable ? listeners : {})}
      className={cn(
        size === 'single' ? 'object-contain' : 'object-cover',
        'transition-transform duration-150 motion-reduce:transition-none',
        IMAGE_SIZE[size],
        (sortable || onOpen) && 'cursor-pointer',
        sortable && 'cursor-grab',
        isDragging && 'scale-105 cursor-grabbing shadow-lg motion-reduce:scale-100',
      )}
    />
  );


  return (
    <div
      ref={setNodeRef}
      style={style}
      data-testid="photo-thumb"
      className={cn('relative flex-shrink-0', isDragging && 'z-10')}
    >
      {/* Drag listeners live on the image only, so the remove button never starts a drag. */}
      {doodle ? (
        <div data-testid="photo-doodle-tilt" style={{ transform: `rotate(${index % 2 === 0 ? -1 : 1}deg)` }}>
          {image}
          <PhotoDoodleFrame fresh={fresh} />
        </div>
      ) : image}
      {showCover && (
        <span className="pointer-events-none absolute bottom-1 left-1 rounded bg-foreground/70 px-1 text-caption2 text-background">
          {coverLabel}
        </span>
      )}
      {busyLabel && (
        <span
          data-testid="photo-busy"
          role="status"
          className="pointer-events-none absolute bottom-1 left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-background/80 px-2 py-0.5 text-caption2 text-foreground/85 backdrop-blur-sm"
        >
          <Loader2 size={12} aria-hidden className="flex-shrink-0 motion-safe:animate-spin" />
          <span>{busyLabel}</span>
        </span>
      )}
      {onRemove && (
        <button
          type="button"
          onClick={() => onRemove(index)}
          aria-label={removeLabel}
          className="absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-foreground text-background"
        >
          <X size={12} />
        </button>
      )}
    </div>
  );
}

/** Horizontal photo strip; long-press (touch) or drag (mouse/keyboard) to reorder. The first photo is the cover. */
export function SortablePhotoStrip({ photos, onReorder, onRemove, onOpen, size = 'sm', className, trailing, busyLabel }: SortablePhotoStripProps) {
  const { lang } = useLanguage();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = photoIds(photos);
  const sortable = photos.length > 1;
  // Photos present on first render are not "new"; only later additions draw in.
  const initialIds = useRef(new Set(ids));

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    onReorder(reorderPhotos(photos, from, to));
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={() => {
        if (typeof navigator !== 'undefined') navigator.vibrate?.(10);
      }}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={ids} strategy={horizontalListSortingStrategy}>
        <div className={cn('flex gap-2 overflow-x-auto pr-1.5 pt-1.5', className)}>
          {photos.map((photo, i) => (
            <SortablePhoto
              key={ids[i]}
              id={ids[i]}
              photo={photo}
              index={i}
              size={size}
              sortable={sortable}
              showCover={sortable && i === 0}
              fresh={!initialIds.current.has(ids[i])}
              coverLabel={lang === 'zh' ? '封面' : 'Cover'}
              removeLabel={lang === 'zh' ? '删除照片' : 'Remove photo'}
              onRemove={onRemove}
              onOpen={onOpen}
              busyLabel={i === 0 ? busyLabel : undefined}
            />
          ))}
          {trailing}
        </div>
      </SortableContext>
    </DndContext>
  );
}
