import { DoodleCalendar, DoodleMap, DoodleProfile, DoodleSun, type DoodleIcon } from '@/components/DoodleIcons';
import type { TabType } from '@/types';

export type SheetKey = 'notes' | 'dues' | 'habits' | 'postmarks';

// Maps a sheet-opener tab id to the Index activeSheet keys it covers. None has
// a nav row now: Notes (the sticky note on Day), Upcoming (dues + habits), What
// to eat and Postmarks are pages reached from Plan / Map, so they keep their keys.
export const SHEET_KEYS_BY_TAB: Partial<Record<TabType, SheetKey[]>> = {
  notes: ['notes'],
  dues: ['dues', 'habits'],
  postmarks: ['postmarks'],
};

/**
 * The nav entry that stays lit while this sheet is open: the Postmarks sheet
 * lights Profile on its Collection (keepsakes) tab and Map on its Travel tab;
 * Notes (opened from the sticky note on Day), What to eat, Upcoming and Habits
 * belong to Day.
 */
export function tabForSheet(sheet: SheetKey, postmarksTab: 'keepsakes' | 'travel' = 'travel'): TabType {
  if (sheet === 'postmarks') return postmarksTab === 'keepsakes' ? 'profile' : 'map';
  return 'today';
}

/** The sticker tool is a page of its own, reached from the Postmarks sheet. */
export const STICKER_LAB_PATH = '/lab/sticker';

/**
 * Each nav line's icon has its own ink colour (owner reference, 2026-12-24), from the
 * habit hues so it flips with the theme: Day ochre, Calendar dusty blue, Map sage, Me rose.
 */
export const NAV_TINT: Partial<Record<TabType, string>> = {
  today: 'text-[hsl(var(--habit-hue-cream))]',
  calendar: 'text-[hsl(var(--habit-hue-dusty))]',
  map: 'text-[hsl(var(--habit-hue-sage))]',
  profile: 'text-[hsl(var(--habit-hue-rose))]',
};

/**
 * How the current nav line is marked, while the owner compares (temporary `?navActive=a|b`):
 * a — a soft rounded filled row (default); b — no fill, current word in ink, the others muted.
 */
export type NavActiveStyle = 'a' | 'b';
export function navActiveStyle(): NavActiveStyle {
  if (typeof window === 'undefined') return 'a';
  return new URLSearchParams(window.location.search).get('navActive') === 'b' ? 'b' : 'a';
}

// Primary navigation tabs (full-page views)
export const tabConfig: { id: TabType; icon: DoodleIcon; labelKey: string }[] = [
  { id: 'today', icon: DoodleSun, labelKey: 'nav.today' },
  { id: 'calendar', icon: DoodleCalendar, labelKey: 'nav.calendar' },
  { id: 'map', icon: DoodleMap, labelKey: 'nav.places' },
];

// Second nav group: sheet openers. Empty now: Notes is a sticky note on Day
// (PlanStickyNote), Upcoming and What to eat are reached from Plan / Recap and
// Postmarks from Map. Kept so a future sheet opener has a place.
export type SheetItem = { id: TabType; icon: DoodleIcon; shortLabel: string; zh?: { shortLabel: string } };

/** An item's label in the reader's language (English is the default). */
export function sheetItemLabel(item: SheetItem, lang: string): string {
  return lang === 'zh' && item.zh ? item.zh.shortLabel : item.shortLabel;
}
export const sheetGroups: { items: SheetItem[] }[] = [
  { items: [] },
];

export type PhoneNavItem = { id: TabType; icon: DoodleIcon; label: string };

/**
 * The phone drawer's lines, in the owner's order: Day, Calendar, Map, then
 * Profile ("Me") at the end (Notes is the sticky note on Day). Ink doodle icon + handwritten word each.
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
