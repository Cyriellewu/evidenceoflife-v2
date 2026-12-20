import { addDays, format, parseISO } from 'date-fns';
import type { SmartInputResult } from '@/lib/assistantActions';
import { searchPlaces, type GeoPlaceResult } from '@/lib/geoClient';
import type { GeoCoords } from '@/lib/geoCoords';

/**
 * Glue between the voice sheet and the `smart-input` edge function's
 * multi-item reply ("sort out my day"): when to ask the server first, how to
 * turn its `items` into review items, and how a spoken place is resolved with
 * the existing place search. Pure except `resolveSpokenPlace` (network).
 */

/** A passage longer than this, or with more than one clause, goes to the model first. */
export const SERVER_FIRST_MIN_CHARS = 25;
export const MAX_VOCABULARY = 60;

const CLAUSE_SPLIT = /[，,;；。！？!?\n]+|然后|接着|还有|另外|\s+(?:and then|then|after that)\s+/i;

export function clauseCount(text: string): number {
  return text.split(CLAUSE_SPLIT).filter(p => /[\p{L}\p{N}]/u.test(p)).length;
}

/** Long or multi-clause dictation is sorted by the model first; the demo never calls it. */
export function shouldAskServerFirst(text: string, isDemo: boolean): boolean {
  if (isDemo) return false;
  const t = text.trim();
  return t.length > SERVER_FIRST_MIN_CHARS || clauseCount(t) > 1;
}

/** Recent task titles and tags, de-duplicated, newest first, for spelling help. */
export function buildVocabulary(words: ReadonlyArray<string | null | undefined>, max = MAX_VOCABULARY): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const w of words) {
    const v = (w ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!v || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    out.push(v);
    if (out.length >= max) break;
  }
  return out;
}

const HHMM = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SEG_START: Record<string, string> = { morning: '09:00', afternoon: '14:00', evening: '19:00' };

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}

/** One raw item from smart-input -> a SmartInputResult the sheet and write path accept, or null. */
export function normalizeSmartItem(raw: unknown, selectedDate: string): SmartInputResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const title = str(o.title);
  if (!title) return null;
  const type = o.type === 'recap' || o.type === 'due' ? o.type : 'plan';
  const r: SmartInputResult = {
    type,
    title,
    tags: Array.isArray(o.tags) ? o.tags.filter((t): t is string => typeof t === 'string').slice(0, 3) : [],
  };
  const startTime = str(o.start_time);
  const endTime = str(o.end_time);
  if (startTime && HHMM.test(startTime)) r.start_time = startTime;
  if (endTime && HHMM.test(endTime)) r.end_time = endTime;
  if (typeof o.duration_minutes === 'number' && o.duration_minutes > 0) r.duration_minutes = Math.round(o.duration_minutes);
  const seg = str(o.time_segment);
  if (seg) r.time_segment = seg;
  const emoji = str(o.emoji);
  if (emoji) r.emoji = emoji;
  const original = str(o.original_text);
  if (original) r.original_text = original;
  const details = str(o.details);
  if (details && details !== title) r.details = details;
  const place = str(o.place_name);
  if (place) r.place_name = place.slice(0, 80);
  if (typeof o.is_habit === 'boolean') r.is_habit = o.is_habit;
  const dueDate = str(o.due_date);
  if (dueDate) r.due_date = dueDate;

  // Todos and moments are written on the day the sheet shows, so an item for a
  // later day ("明天…") can only be a due item on that day.
  const date = str(o.date);
  if (date && DAY.test(date)) {
    r.date = date;
    if (date > selectedDate && r.type !== 'due') {
      r.type = 'due';
      r.due_date = `${date}T${r.start_time ?? SEG_START[r.time_segment ?? ''] ?? '09:00'}`;
    }
  }
  if (r.type === 'due' && !r.due_date) {
    const day = date && DAY.test(date) ? date : format(addDays(parseISO(selectedDate), 1), 'yyyy-MM-dd');
    if (r.start_time || date) r.due_date = `${day}T${r.start_time ?? '09:00'}`;
  }
  return r;
}

/**
 * smart-input's classify reply -> review items. New servers send `items`;
 * older ones send one item at the top level, which still works.
 */
export function itemsFromSmartInput(data: unknown, selectedDate: string): { items: SmartInputResult[]; multi: boolean } {
  if (!data || typeof data !== 'object') return { items: [], multi: false };
  const d = data as Record<string, unknown>;
  if (Array.isArray(d.items)) {
    const items = d.items.map(i => normalizeSmartItem(i, selectedDate)).filter((i): i is SmartInputResult => !!i);
    return { items, multi: true };
  }
  const one = normalizeSmartItem(d, selectedDate);
  return { items: one ? [one] : [], multi: false };
}

/** Text kept under the title: the spoken specifics, plus the place when it is not stored as a location. */
export function detailWithPlace(details: string | undefined, placeName: string | undefined, placeStored: boolean): string {
  const parts = [details?.trim()].filter(Boolean) as string[];
  if (placeName && !placeStored && !parts.some(p => p.includes(placeName))) parts.push(`📍 ${placeName}`);
  return parts.join('\n');
}

export type MomentCategory = 'restaurant' | 'coffee' | 'grocery' | 'park' | 'museum' | 'other';
export interface ResolvedPlace { name: string; lat: number; lng: number; category: MomentCategory }

const CATEGORIES = new Set<MomentCategory>(['restaurant', 'coffee', 'grocery', 'park', 'museum', 'other']);

export function toResolvedPlace(hit: GeoPlaceResult | undefined): ResolvedPlace | null {
  if (!hit || !Number.isFinite(hit.lat) || !Number.isFinite(hit.lng)) return null;
  const category = CATEGORIES.has(hit.category as MomentCategory) ? (hit.category as MomentCategory) : 'other';
  return { name: hit.name, lat: hit.lat, lng: hit.lng, category };
}

/** Look a spoken place up with the app's place search, near `bias` when known. Null when nothing fits. */
export async function resolveSpokenPlace(
  name: string,
  bias: GeoCoords | null,
  search: typeof searchPlaces = searchPlaces,
): Promise<ResolvedPlace | null> {
  try {
    const hits = await search({ q: name, limit: 3, coords: bias });
    return toResolvedPlace(hits[0]);
  } catch {
    return null;
  }
}
