import { DoodleCalendar, DoodleMap, DoodleNotepad, DoodleProfile, DoodleSun, type DoodleIcon } from '@/components/DoodleIcons';
import type { TabType } from '@/types';

export type SheetKey = 'notes' | 'dues' | 'habits' | 'postmarks';

// Maps a sheet-opener tab id to the Index activeSheet keys it covers. Only Notes
// is a nav entry; Upcoming (dues + habits), What to eat and Postmarks are pages
// reached from Plan / Map, so they keep their keys here but have no nav row.
export const SHEET_KEYS_BY_TAB: Partial<Record<TabType, SheetKey[]>> = {
  notes: ['notes'],
  dues: ['dues', 'habits'],
  postmarks: ['postmarks'],
};

/**
 * The nav entry that stays lit while this sheet is open: Notes lights Notes,
 * the Postmarks sheet lights Profile on its Collection (keepsakes) tab and Map on
 * its Travel tab, and What to eat / Upcoming / Habits belong to Day.
 */
export function tabForSheet(sheet: SheetKey, postmarksTab: 'keepsakes' | 'travel' = 'travel'): TabType {
  if (sheet === 'notes') return 'notes';
  if (sheet === 'postmarks') return postmarksTab === 'keepsakes' ? 'profile' : 'map';
  return 'today';
}

/** The sticker tool is a page of its own, reached from the Postmarks sheet. */
export const STICKER_LAB_PATH = '/lab/sticker';

// Primary navigation tabs (full-page views)
export const tabConfig: { id: TabType; icon: DoodleIcon; labelKey: string }[] = [
  { id: 'today', icon: DoodleSun, labelKey: 'nav.today' },
  { id: 'calendar', icon: DoodleCalendar, labelKey: 'nav.calendar' },
  { id: 'map', icon: DoodleMap, labelKey: 'nav.places' },
];

// Second nav group: sheet openers. Just Notes; Upcoming, What to eat and
// Postmarks are reached from Plan and Map.
export type SheetItem = { id: TabType; icon: DoodleIcon; shortLabel: string; zh?: { shortLabel: string } };

/** An item's label in the reader's language (English is the default). */
export function sheetItemLabel(item: SheetItem, lang: string): string {
  return lang === 'zh' && item.zh ? item.zh.shortLabel : item.shortLabel;
}
export const sheetGroups: { items: SheetItem[] }[] = [
  {
    items: [
      { id: 'notes', icon: DoodleNotepad, shortLabel: 'Notes', zh: { shortLabel: '笔记' } },
    ],
  },
];

export type PhoneNavItem = { id: TabType; icon: DoodleIcon; label: string };

/**
 * The phone drawer's lines, in the owner's order: Day, Calendar, Map, Notes,
 * then Profile ("Me") at the end. Ink doodle icon + handwritten word each.
 */
export function phoneNavItems(t: (key: string) => string, lang: string): { places: PhoneNavItem[]; me: PhoneNavItem } {
  return {
    places: [
      ...tabConfig.map(({ id, icon, labelKey }) => ({ id, icon, label: t(labelKey) })),
      ...sheetGroups.flatMap((g) => g.items).map((item) => ({ id: item.id, icon: item.icon, label: sheetItemLabel(item, lang) })),
    ],
    me: { id: 'profile', icon: DoodleProfile, label: t('nav.profile') },
  };
}
