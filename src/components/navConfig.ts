import { DoodleBowl, DoodleCalendar, DoodleLibrary, DoodleMap, DoodlePin, DoodleSun, type DoodleIcon } from '@/components/DoodleIcons';
import type { TabType } from '@/types';

// Icon tint per section (nav-tint-* classes in index.css set --nav-tint).
export const NAV_TINT: Record<string, string> = {
  today: 'nav-tint-peach',
  calendar: 'nav-tint-sage',
  map: 'nav-tint-dusty',
  notes: 'nav-tint-lavender',
  dues: 'nav-tint-cream',
  food: 'nav-tint-peach',
};

<<X>>>>>>>>> 3215a1f (feat: add 'What to eat' spinning dish wheel)

// Maps a sheet-opener tab id to the Index activeSheet keys it covers. Notes is a
// single sheet; Deadlines + Habits share the Upcoming sheet.
export const SHEET_KEYS_BY_TAB: Partial<Record<TabType, SheetKey[]>> = {
  notes: ['notes'],
  dues: ['dues', 'habits'],
  food: ['food'],
};

// Primary navigation tabs (full-page views)
export const tabConfig: { id: TabType; icon: DoodleIcon; labelKey: string }[] = [
  { id: 'today', icon: DoodleSun, labelKey: 'nav.today' },
  { id: 'calendar', icon: DoodleCalendar, labelKey: 'nav.calendar' },
  { id: 'map', icon: DoodleMap, labelKey: 'nav.places' },
];

// Sheet-opener quick-access buttons: Notes and
// Upcoming (deadlines + habits), each opening one shared sheet.
export type SheetItem = { id: TabType; icon: DoodleIcon; shortLabel: string; hint: string };
export const sheetGroups: { labelKey: string; items: SheetItem[] }[] = [
  {
    labelKey: 'sidenav.more',
    items: [
      { id: 'notes', icon: DoodleLibrary, shortLabel: 'Notes', hint: 'Lists & things to remember' },
      { id: 'dues', icon: DoodlePin, shortLabel: 'Upcoming', hint: 'Deadlines & habits' },
      { id: 'food', icon: DoodleBowl, shortLabel: 'What to eat', hint: 'Spin for a meal' },
    ],
  },
];
