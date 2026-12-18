import {
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type Announcements,
  type ScreenReaderInstructions,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { hapticTap } from '@/lib/feedback';

/** Mouse drags after 6px, touch drags after a 250ms long-press, keyboard via space + arrows. */
export function useLibrarySensors() {
  return useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
}

/** Short haptic when a drag is picked up (Android; silent no-op elsewhere). */
export const pickUpFeedback = hapticTap;

type T = (key: string) => string;
const fill = (s: string, vars: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '');

/** Localised screen-reader copy; `nameOf` maps a draggable id to its visible label. */
export function libraryAnnouncements(t: T, nameOf: (id: string) => string): {
  announcements: Announcements;
  screenReaderInstructions: ScreenReaderInstructions;
} {
  const name = (id: string | number) => nameOf(String(id));
  return {
    screenReaderInstructions: { draggable: t('library.dnd.instructions') },
    announcements: {
      onDragStart: ({ active }) => fill(t('library.dnd.pickedUp'), { name: name(active.id) }),
      onDragOver: ({ active, over }) =>
        over ? fill(t('library.dnd.movedTo'), { name: name(active.id), target: name(over.id) }) : undefined,
      onDragEnd: ({ active }) => fill(t('library.dnd.dropped'), { name: name(active.id) }),
      onDragCancel: ({ active }) => fill(t('library.dnd.cancelled'), { name: name(active.id) }),
    },
  };
}
