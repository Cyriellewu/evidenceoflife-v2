import { Calendar, Clock3, Library, MapPin, Pin } from 'lucide-react';
import type { TabType } from '@/types';

export type SheetKey = 'notes' | 'dues' | 'habits' | 'links';

// Maps a sheet-opener tab id to the Index activeSheet keys it covers. Notes +
// Links share the Library sheet; Deadlines + Habits share the Upcoming sheet.
export const SHEET_KEYS_BY_TAB: Partial<Record<TabType, SheetKey[]>> = {
  notes: ['notes', 'links'],
  dues: ['dues', 'habits'],
};

// Primary navigation tabs (full-page views)
export const tabConfig: { id: TabType; icon: typeof Clock3; labelKey: string }[] = [
  { id: 'today', icon: Clock3, labelKey: 'nav.today' },
  { id: 'calendar', icon: Calendar, labelKey: 'nav.calendar' },
  { id: 'map', icon: MapPin, labelKey: 'nav.places' },
];

// Sheet-opener quick-access buttons: Library (notes + quick links) and
// Upcoming (deadlines + habits), each opening one shared sheet.
export type SheetItem = { id: TabType; icon: typeof Clock3; shortLabel: string; hint: string };
export const sheetGroups: { labelKey: string; items: SheetItem[] }[] = [
  {
    labelKey: 'sidenav.more',
    items: [
      { id: 'notes', icon: Library, shortLabel: 'Library', hint: 'Notes & quick links' },
      { id: 'dues', icon: Pin, shortLabel: 'Upcoming', hint: 'Deadlines & habits' },
    ],
  },
];
