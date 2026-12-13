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
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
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
  single: 'h-[168px] w-[min(70vw,280px)] rounded-xl border border-border/25 bg-muted/20 sm:h-[200px] sm:w-[320px]',
};

interface SortablePhotoStripProps {
  photos: string[];
  onReorder: (newPhotos: string[]) => void;
  /** Omit for read mode: no remove button is rendered. */
  onRemove?: (index: number) => void;
  /** Called when a photo is tapped / clicked (not when it is dragged). */
  onOpen?: (index: number) => void;
  size?: PhotoStripSize;
  className?: string;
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
  coverLabel: string;
  removeLabel: string;
  onRemove?: (index: number) => void;
  onOpen?: (index: number) => void;
}

function SortablePhoto({ id, photo, index, size, sortable, showCover, coverLabel, removeLabel, onRemove, onOpen }: ItemProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled: !sortable,
  });
  const style = { transform: CSS.Translate.toString(transform), transition };

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-testid="photo-thumb"
      className={cn('relative flex-shrink-0', isDragging && 'z-10')}
    >
      {/* Drag listeners live on the image only, so the remove button never starts a drag. */}
      <StorageImage
        src={photo}
        alt=""
        draggable={false}
        onClick={onOpen ? () => onOpen(index) : undefined}
        {...(sortable ? attributes : {})}
        {...(sortable ? listeners : {})}
        className={cn(
          'object-cover transition-transform duration-150 motion-reduce:transition-none',
          IMAGE_SIZE[size],
          (sortable || onOpen) && 'cursor-pointer',
          sortable && 'cursor-grab',
          isDragging && 'scale-105 cursor-grabbing shadow-lg motion-reduce:scale-100',
        )}
      />
      {showCover && (
        <span className="pointer-events-none absolute bottom-1 left-1 rounded bg-foreground/70 px-1 text-caption2 text-background">
          {coverLabel}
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
export function SortablePhotoStrip({ photos, onReorder, onRemove, onOpen, size = 'sm', className, trailing }: SortablePhotoStripProps) {
  const { lang } = useLanguage();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = photoIds(photos);
  const sortable = photos.length > 1;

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
              coverLabel={lang === 'zh' ? '封面' : 'Cover'}
              removeLabel={lang === 'zh' ? '删除照片' : 'Remove photo'}
              onRemove={onRemove}
              onOpen={onOpen}
            />
          ))}
          {trailing}
        </div>
      </SortableContext>
    </DndContext>
  );
}
