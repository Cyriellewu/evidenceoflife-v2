/**
 * Sorting a batch of photos into moments by when and where they were taken.
 *
 * At night you pick the day's photos at once; this proposes one moment per
 * stretch of the day (a new one after a pause of more than 45 minutes, or a
 * move of more than ~300 m), which the review sheet lets you adjust before
 * anything is saved. Pure functions only: no network, no storage.
 *
 * Times are the viewer's local wall clock, as `photoExif` reads them. A photo
 * with no capture time falls back to its file date, marked as weak (unless the
 * file date is just now, which usually means the copy, not the photo); with
 * neither it has no time and goes to its own "time unknown" group, from which
 * the person can move it. Nothing is ever filed on a future day.
 */
import { metersBetween } from '@/lib/capturePlace';
import { MAX_PHOTOS } from '@/lib/photoValidation';
import type { PhotoExif } from '@/lib/photoExif';

/** A pause longer than this starts a new moment (owner: "30 min to an hour"; an hour keeps a long lunch whole). */
export const GAP_MINUTES = 60;
/** Two photos with GPS further apart than this start a new moment. */
export const SPLIT_METERS = 300;
/**
 * A file date this close to now is not trusted: pickers (iOS converting HEIC,
 * a PNG screenshot copied in) often stamp the copy with the moment you picked
 * it. Such a photo gets "time unknown" rather than "now".
 */
export const FILE_DATE_MIN_AGE_MINUTES = 10;
/** A moment holds at most this many photos (the composer's limit). */
export const MAX_GROUP_PHOTOS = MAX_PHOTOS;

type Coords = { lat: number; lng: number };

export interface BatchPhotoSource {
  id: string;
  exif: PhotoExif | null;
  /** `File.lastModified`: a weak stand-in when the photo has no capture time. */
  lastModified?: number;
}

export interface BatchPhoto {
  id: string;
  /** Local epoch ms of the capture (or file) time; null when unknown. */
  at: number | null;
  dateKey: string;
  time: string | null;
  /** Where the time came from: the camera, the file date (weak), or nowhere. */
  timeSource: 'exif' | 'file' | 'none';
  gps?: Coords;
}

export interface BatchGroup {
  id: string;
  photos: BatchPhoto[];
  /** What the person wrote for this moment (optional). */
  caption: string;
}

export interface GroupSpan {
  dateKey: string;
  start: string | null;
  end: string | null;
  gps?: Coords;
  /** At least one time came from the file date, not the camera. */
  weak: boolean;
  untimed: boolean;
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const localDateKey = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const localTime = (d: Date) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

function localMs(dateKey: string, time: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  const t = /^(\d{2}):(\d{2})$/.exec(time);
  if (!m || !t) return null;
  const ms = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(t[1]), Number(t[2])).getTime();
  return Number.isNaN(ms) ? null : ms;
}

/** Turn one picked photo's EXIF (and file date) into the time and place used for sorting. */
export function describePhoto(src: BatchPhotoSource, ctx: { now: number; fallbackDateKey: string }): BatchPhoto {
  const today = localDateKey(new Date(ctx.now));
  const gps = src.exif?.gps ? { gps: src.exif.gps } : {};
  const taken = src.exif?.takenAt;
  const exifAt = taken ? localMs(taken.dateKey, taken.time) : null;
  if (taken && exifAt !== null && exifAt <= ctx.now) {
    return { id: src.id, at: exifAt, dateKey: taken.dateKey, time: taken.time, timeSource: 'exif', ...gps };
  }
  const lm = src.lastModified;
  if (typeof lm === 'number' && Number.isFinite(lm) && lm > 0 && lm <= ctx.now - FILE_DATE_MIN_AGE_MINUTES * 60_000) {
    const d = new Date(lm);
    return { id: src.id, at: lm, dateKey: localDateKey(d), time: localTime(d), timeSource: 'file', ...gps };
  }
  const dateKey = ctx.fallbackDateKey > today ? today : ctx.fallbackDateKey;
  return { id: src.id, at: null, dateKey, time: null, timeSource: 'none', ...gps };
}

let groupSeq = 0;
const newGroup = (photos: BatchPhoto[], caption = ''): BatchGroup => ({ id: `g${++groupSeq}-${photos[0]?.id ?? ''}`, photos, caption });

function lastGps(photos: BatchPhoto[]): Coords | undefined {
  for (let i = photos.length - 1; i >= 0; i--) if (photos[i].gps) return photos[i].gps;
  return undefined;
}

/** Propose moments: sorted by time; split on a long pause, a move, a new day or a full moment. */
export function clusterPhotos(photos: BatchPhoto[]): BatchGroup[] {
  const timed = photos.filter(p => p.at !== null).sort((a, b) => a.at! - b.at!);
  const untimed = photos.filter(p => p.at === null);
  const groups: BatchGroup[] = [];
  let cur: BatchPhoto[] = [];
  for (const p of timed) {
    const prev = cur[cur.length - 1];
    const prevGps = lastGps(cur);
    const split = !prev
      || p.dateKey !== prev.dateKey
      || p.at! - prev.at! > GAP_MINUTES * 60_000
      || (p.gps && prevGps && metersBetween(p.gps, prevGps) > SPLIT_METERS)
      || cur.length >= MAX_GROUP_PHOTOS;
    if (split && cur.length) { groups.push(newGroup(cur)); cur = []; }
    cur.push(p);
  }
  if (cur.length) groups.push(newGroup(cur));
  for (let i = 0; i < untimed.length; i += MAX_GROUP_PHOTOS) groups.push(newGroup(untimed.slice(i, i + MAX_GROUP_PHOTOS)));
  return groups;
}

/** The day, first and last time and place a group's moment gets. */
export function groupSpan(group: BatchGroup): GroupSpan {
  const timed = group.photos.filter(p => p.at !== null).sort((a, b) => a.at! - b.at!);
  const first = timed[0];
  const last = timed[timed.length - 1];
  const gps = group.photos.find(p => p.gps)?.gps;
  return {
    dateKey: first?.dateKey ?? group.photos[0]?.dateKey ?? '',
    start: first?.time ?? null,
    end: last?.time ?? null,
    ...(gps ? { gps } : {}),
    weak: timed.some(p => p.timeSource === 'file'),
    untimed: timed.length === 0,
  };
}

const copy = (groups: BatchGroup[]) => groups.map(g => ({ ...g, photos: [...g.photos] }));
const dropEmpty = (groups: BatchGroup[]) => groups.filter(g => g.photos.length > 0);
const joinCaptions = (a: string, b: string) => [a.trim(), b.trim()].filter(Boolean).join('\n');

/** Fold moment `gi` into the one before it. */
export function mergeWithPrevious(groups: BatchGroup[], gi: number): BatchGroup[] {
  if (gi <= 0 || gi >= groups.length) return groups;
  const out = copy(groups);
  const [g] = out.splice(gi, 1);
  out[gi - 1] = { ...out[gi - 1], photos: [...out[gi - 1].photos, ...g.photos], caption: joinCaptions(out[gi - 1].caption, g.caption) };
  return out;
}

/** Start a new moment at photo `pi` of moment `gi`. */
export function splitAt(groups: BatchGroup[], gi: number, pi: number): BatchGroup[] {
  const g = groups[gi];
  if (!g || pi <= 0 || pi >= g.photos.length) return groups;
  const out = copy(groups);
  out.splice(gi, 1, { ...g, photos: g.photos.slice(0, pi) }, newGroup(g.photos.slice(pi)));
  return out;
}

/** Move one photo to the end of the previous moment (-1) or the start of the next (+1). */
export function movePhoto(groups: BatchGroup[], gi: number, pi: number, dir: -1 | 1): BatchGroup[] {
  const target = gi + dir;
  if (!groups[gi]?.photos[pi] || !groups[target] || groups[target].photos.length >= MAX_GROUP_PHOTOS) return groups;
  const out = copy(groups);
  const [photo] = out[gi].photos.splice(pi, 1);
  if (dir < 0) out[target].photos.push(photo);
  else out[target].photos.unshift(photo);
  return dropEmpty(out);
}

/** Leave one photo out of the batch. */
export function removePhoto(groups: BatchGroup[], gi: number, pi: number): BatchGroup[] {
  if (!groups[gi]?.photos[pi]) return groups;
  const out = copy(groups);
  out[gi].photos.splice(pi, 1);
  return dropEmpty(out);
}

/** The moment row a group becomes: its day, caption and time span, stored like the composer does. */
export function momentFieldsForGroup(group: BatchGroup): {
  date: string;
  text: string | undefined;
  timer_started_at: string | null;
  timer_ended_at: string | null;
  timer_seconds: number | null;
} {
  const span = groupSpan(group);
  const text = group.caption.trim() || undefined;
  const startMs = span.start ? localMs(span.dateKey, span.start) : null;
  if (startMs === null) return { date: span.dateKey, text, timer_started_at: null, timer_ended_at: null, timer_seconds: null };
  const endMs = span.end && span.end !== span.start ? localMs(span.dateKey, span.end) : null;
  return {
    date: span.dateKey,
    text,
    timer_started_at: new Date(startMs).toISOString(),
    timer_ended_at: endMs !== null ? new Date(endMs).toISOString() : null,
    timer_seconds: endMs !== null ? Math.max(0, Math.floor((endMs - startMs) / 1000)) : null,
  };
}
