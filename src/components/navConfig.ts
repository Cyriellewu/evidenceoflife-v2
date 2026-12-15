import { DoodleBowl, DoodleCalendar, DoodleMap, DoodleNotepad, DoodlePin, DoodleStamp, DoodleSticker, DoodleSun, type DoodleIcon } from '@/components/DoodleIcons';
import type { TabType } from '@/types';

// Icon tint per section (nav-tint-* classes in index.css set --nav-tint).
export const NAV_TINT: Record<string, string> = {
  today: 'nav-tint-peach',
  calendar: 'nav-tint-sage',
  map: 'nav-tint-dusty',
  notes: 'nav-tint-lavender',
  dues: 'nav-tint-cream',
  food: 'nav-tint-peach',
  postmarks: 'nav-tint-dusty',
  sticker: 'nav-tint-lavender',
};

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

/** The sticker tool is a page of its own, not a sheet. */
export const STICKER_LAB_PATH = '/lab/sticker';

// Primary navigation tabs (full-page views)
export const tabConfig: { id: TabType; icon: DoodleIcon; labelKey: string }[] = [
  { id: 'today', icon: DoodleSun, labelKey: 'nav.today' },
  { id: 'calendar', icon: DoodleCalendar, labelKey: 'nav.calendar' },
  { id: 'map', icon: DoodleMap, labelKey: 'nav.places' },
];

// Sheet-opener quick-access buttons: Notes and
// Upcoming (deadlines + habits), each opening one shared sheet.
export type SheetItem = { id: TabType; icon: DoodleIcon; shortLabel: string; hint: string; zh?: { shortLabel: string; hint: string } };

/** An item's label and hint in the reader's language (English is the default). */
export function sheetItemText(item: SheetItem, lang: string): { shortLabel: string; hint: string } {
  return lang === 'zh' && item.zh ? item.zh : item;
}
export const sheetGroups: { labelKey: string; items: SheetItem[] }[] = [
  {
    labelKey: 'sidenav.more',
    items: [
      { id: 'notes', icon: DoodleNotepad, shortLabel: 'Notes', hint: 'Lists & things to remember', zh: { shortLabel: '笔记', hint: '清单与备忘' } },
      { id: 'dues', icon: DoodlePin, shortLabel: 'Upcoming', hint: 'Deadlines & habits', zh: { shortLabel: '即将到来', hint: '截止日期与习惯' } },
      { id: 'food', icon: DoodleBowl, shortLabel: 'What to eat', hint: 'Spin for a meal', zh: { shortLabel: '吃什么', hint: '转一转选一餐' } },
      { id: 'postmarks', icon: DoodleStamp, shortLabel: 'Postmarks', hint: 'Your keepsake stamps', zh: { shortLabel: '邮戳册', hint: '收藏贴纸的邮戳' } },
      { id: 'sticker', icon: DoodleSticker, shortLabel: 'Sticker maker', hint: 'Cut a photo into a sticker', zh: { shortLabel: '贴纸工具', hint: '把照片抠成贴纸' } },
    ],
  },
];
