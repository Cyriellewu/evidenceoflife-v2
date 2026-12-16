import { DoodleBowl, DoodleCalendar, DoodleMap, DoodleNotepad, DoodlePin, DoodleStamp, DoodleSun, type DoodleIcon } from '@/components/DoodleIcons';
import type { TabType } from '@/types';

export type SheetKey = 'notes' | 'dues' | 'habits' | 'food' | 'postmarks';

// Maps a sheet-opener tab id to the Index activeSheet keys it covers. Notes is a
// single sheet; Deadlines + Habits share the Upcoming sheet.
export const SHEET_KEYS_BY_TAB: Partial<Record<TabType, SheetKey[]>> = {
  notes: ['notes'],
  dues: ['dues', 'habits'],
  food: ['food'],
  postmarks: ['postmarks'],
};

/** The sheet-opener tab that is lit while this sheet is open (Deadlines + Habits share Upcoming). */
export function tabForSheet(sheet: SheetKey): TabType {
  return sheet === 'notes' || sheet === 'food' || sheet === 'postmarks' ? sheet : 'dues';
}

/** The sticker tool is a page of its own, reached from the Postmarks sheet. */
export const STICKER_LAB_PATH = '/lab/sticker';

// Primary navigation tabs (full-page views)
export const tabConfig: { id: TabType; icon: DoodleIcon; labelKey: string }[] = [
  { id: 'today', icon: DoodleSun, labelKey: 'nav.today' },
  { id: 'calendar', icon: DoodleCalendar, labelKey: 'nav.calendar' },
  { id: 'map', icon: DoodleMap, labelKey: 'nav.places' },
];

// Second nav group: sheet openers. Notes, Upcoming (deadlines + habits, which
// are switched inside the Upcoming sheet), What to eat and Postmarks.
export type SheetItem = { id: TabType; icon: DoodleIcon; shortLabel: string; zh?: { shortLabel: string } };

/** An item's label in the reader's language (English is the default). */
export function sheetItemLabel(item: SheetItem, lang: string): string {
  return lang === 'zh' && item.zh ? item.zh.shortLabel : item.shortLabel;
}
export const sheetGroups: { items: SheetItem[] }[] = [
  {
    items: [
      { id: 'notes', icon: DoodleNotepad, shortLabel: 'Notes', zh: { shortLabel: '笔记' } },
      { id: 'dues', icon: DoodlePin, shortLabel: 'Upcoming', zh: { shortLabel: '即将到来' } },
      { id: 'food', icon: DoodleBowl, shortLabel: 'What to eat', zh: { shortLabel: '吃什么' } },
      { id: 'postmarks', icon: DoodleStamp, shortLabel: 'Postmarks', zh: { shortLabel: '邮戳册' } },
    ],
  },
];
