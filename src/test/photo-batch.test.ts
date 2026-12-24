// Pin the zone before any Date is made: capture times are local wall-clock values.
process.env.TZ = 'America/New_York';

import { describe, expect, it } from 'vitest';
import {
  FILE_DATE_MIN_AGE_MINUTES,
  GAP_MINUTES,
  MAX_GROUP_PHOTOS,
  SPLIT_METERS,
  clusterPhotos,
  describePhoto,
  groupSpan,
  mergeWithPrevious,
  momentFieldsForGroup,
  movePhoto,
  removePhoto,
  splitAt,
  type BatchPhoto,
} from '@/lib/photoBatch';

// Synthetic values only. "Now" is the evening of 2026-04-08 in New York.
const NOW = new Date(2026, 3, 8, 22, 0).getTime();
const ctx = { now: NOW, fallbackDateKey: '2026-04-08' };
const COLUMBIA = { lat: 40.8075, lng: -73.9626 };
const NEAR_COLUMBIA = { lat: 40.8085, lng: -73.9626 }; // ~110 m north
const JOE_COFFEE = { lat: 40.8057, lng: -73.9655 }; // ~310 m away
const MIDTOWN = { lat: 40.758, lng: -73.9855 };

const exifPhoto = (id: string, dateKey: string, time: string, gps?: { lat: number; lng: number }): BatchPhoto =>
  describePhoto({ id, exif: { takenAt: { dateKey, time }, ...(gps ? { gps } : {}) } }, ctx);

describe('describePhoto', () => {
  it('uses the EXIF capture time as local wall-clock time', () => {
    const p = exifPhoto('a', '2026-04-08', '11:02');
    expect(p).toMatchObject({ dateKey: '2026-04-08', time: '11:02', timeSource: 'exif' });
    expect(p.at).toBe(new Date(2026, 3, 8, 11, 2).getTime());
  });

  it('falls back to the file date, marked as weak, when there is no EXIF time', () => {
    const lastModified = new Date(2026, 3, 8, 15, 30).getTime();
    const p = describePhoto({ id: 'b', exif: null, lastModified }, ctx);
    expect(p).toMatchObject({ dateKey: '2026-04-08', time: '15:30', timeSource: 'file' });
  });

  it('reads the file date in the viewer zone (New York), not UTC', () => {
    // 01:30 UTC on Apr 9 is 21:30 on Apr 8 in New York.
    const p = describePhoto({ id: 'c', exif: null, lastModified: Date.UTC(2026, 3, 9, 1, 30) }, ctx);
    expect(p).toMatchObject({ dateKey: '2026-04-08', time: '21:30' });
  });

  it('does not trust a file date from just now (a copy made by the picker): time unknown, not "now"', () => {
    expect(FILE_DATE_MIN_AGE_MINUTES).toBe(10);
    const p = describePhoto({ id: 'png', exif: null, lastModified: NOW - 2 * 60_000 }, ctx);
    expect(p).toMatchObject({ at: null, time: null, timeSource: 'none' });
    const q = describePhoto({ id: 'old', exif: null, lastModified: NOW - 11 * 60_000 }, ctx);
    expect(q).toMatchObject({ time: '21:49', timeSource: 'file' });
  });

  it('keeps GPS from EXIF even without a capture time', () => {
    const p = describePhoto({ id: 'd', exif: { gps: COLUMBIA } }, ctx);
    expect(p.gps).toEqual(COLUMBIA);
    expect(p.timeSource).toBe('none');
  });

  it('never invents a time: no EXIF and no file date gives no time, on the fallback day', () => {
    const p = describePhoto({ id: 'e', exif: null, lastModified: 0 }, ctx);
    expect(p).toMatchObject({ at: null, time: null, timeSource: 'none', dateKey: '2026-04-08' });
  });

  it('ignores a capture time in the future (wrong camera clock) and uses the file date instead', () => {
    const lastModified = new Date(2026, 3, 8, 20, 0).getTime();
    const p = describePhoto({ id: 'f', exif: { takenAt: { dateKey: '2026-04-10', time: '09:00' } }, lastModified }, ctx);
    expect(p).toMatchObject({ dateKey: '2026-04-08', time: '20:00', timeSource: 'file' });
  });

  it('never files a photo on a future day, even through the fallback day', () => {
    const p = describePhoto({ id: 'g', exif: null }, { now: NOW, fallbackDateKey: '2026-04-12' });
    expect(p.dateKey).toBe('2026-04-08');
    const q = describePhoto({ id: 'h', exif: { takenAt: { dateKey: '2026-05-01', time: '10:00' } } }, ctx);
    expect(q).toMatchObject({ dateKey: '2026-04-08', time: null, timeSource: 'none' });
  });
});

describe('clusterPhotos', () => {
  it('sorts by capture time and keeps photos within 60 minutes together', () => {
    const groups = clusterPhotos([
      exifPhoto('b', '2026-04-08', '11:30'),
      exifPhoto('a', '2026-04-08', '11:02'),
      exifPhoto('c', '2026-04-08', '12:30'), // exactly 60 min after 11:30: still together
    ]);
    expect(GAP_MINUTES).toBe(60);
    expect(groups).toHaveLength(1);
    expect(groups[0].photos.map(p => p.id)).toEqual(['a', 'b', 'c']);
  });

  it('starts a new moment after a gap of more than 60 minutes', () => {
    const groups = clusterPhotos([
      exifPhoto('a', '2026-04-08', '11:00'),
      exifPhoto('b', '2026-04-08', '12:01'),
      exifPhoto('c', '2026-04-08', '15:00'),
      exifPhoto('d', '2026-04-08', '15:10'),
    ]);
    expect(groups.map(g => g.photos.map(p => p.id))).toEqual([['a'], ['b'], ['c', 'd']]);
  });

  it('starts a new moment when two photos with GPS are more than ~300 m apart', () => {
    expect(SPLIT_METERS).toBe(300);
    const groups = clusterPhotos([
      exifPhoto('a', '2026-04-08', '11:00', COLUMBIA),
      exifPhoto('b', '2026-04-08', '11:05', NEAR_COLUMBIA),
      exifPhoto('c', '2026-04-08', '11:10'), // no GPS: joins by time
      exifPhoto('d', '2026-04-08', '11:15', JOE_COFFEE),
    ]);
    expect(groups.map(g => g.photos.map(p => p.id))).toEqual([['a', 'b', 'c'], ['d']]);
  });

  it('puts each day on its own moment, even across midnight', () => {
    const groups = clusterPhotos([
      exifPhoto('a', '2026-04-07', '23:50'),
      exifPhoto('b', '2026-04-08', '00:10'),
    ]);
    expect(groups.map(g => groupSpan(g).dateKey)).toEqual(['2026-04-07', '2026-04-08']);
  });

  it('keeps photos without a time together, after the timed ones', () => {
    const groups = clusterPhotos([
      describePhoto({ id: 'x', exif: null }, ctx),
      exifPhoto('a', '2026-04-08', '11:00'),
      describePhoto({ id: 'y', exif: { gps: MIDTOWN } }, ctx),
    ]);
    expect(groups.map(g => g.photos.map(p => p.id))).toEqual([['a'], ['x', 'y']]);
    expect(groupSpan(groups[1])).toMatchObject({ start: null, end: null, untimed: true });
  });

  it('caps a moment at the per-moment photo limit', () => {
    const many = Array.from({ length: MAX_GROUP_PHOTOS + 2 }, (_, i) =>
      exifPhoto(`p${i}`, '2026-04-08', `11:${String(i).padStart(2, '0')}`));
    const groups = clusterPhotos(many);
    expect(groups.map(g => g.photos.length)).toEqual([MAX_GROUP_PHOTOS, 2]);
  });
});

describe('groupSpan', () => {
  it('gives the day, first and last time, first GPS, and whether a time is weak', () => {
    const [g] = clusterPhotos([
      exifPhoto('a', '2026-04-08', '11:02'),
      exifPhoto('b', '2026-04-08', '11:20', COLUMBIA),
      describePhoto({ id: 'c', exif: null, lastModified: new Date(2026, 3, 8, 11, 40).getTime() }, ctx),
    ]);
    expect(groupSpan(g)).toEqual({ dateKey: '2026-04-08', start: '11:02', end: '11:40', gps: COLUMBIA, weak: true, untimed: false });
  });
});

describe('edits', () => {
  const base = () => clusterPhotos([
    exifPhoto('a', '2026-04-08', '11:00'),
    exifPhoto('b', '2026-04-08', '11:10'),
    exifPhoto('c', '2026-04-08', '15:00'),
    exifPhoto('d', '2026-04-08', '20:00'),
  ]);
  const ids = (gs: ReturnType<typeof base>) => gs.map(g => g.photos.map(p => p.id));

  it('merges a moment into the one before it and keeps both captions', () => {
    const gs = base();
    gs[0].caption = 'Library';
    gs[1].caption = 'Lunch';
    const merged = mergeWithPrevious(gs, 1);
    expect(ids(merged)).toEqual([['a', 'b', 'c'], ['d']]);
    expect(merged[0].caption).toBe('Library\nLunch');
  });

  it('splits a moment at a photo', () => {
    expect(ids(splitAt(base(), 0, 1))).toEqual([['a'], ['b'], ['c'], ['d']]);
    expect(ids(splitAt(base(), 0, 0))).toEqual(ids(base())); // nothing before it: no-op
  });

  it('moves a photo to the previous or next moment', () => {
    expect(ids(movePhoto(base(), 1, 0, -1))).toEqual([['a', 'b', 'c'], ['d']]);
    expect(ids(movePhoto(base(), 0, 1, 1))).toEqual([['a'], ['b', 'c'], ['d']]);
    expect(ids(movePhoto(base(), 0, 0, -1))).toEqual(ids(base())); // no earlier moment
  });

  it('removes a photo and drops a moment left empty', () => {
    expect(ids(removePhoto(base(), 2, 0))).toEqual([['a', 'b'], ['c']]);
  });

  it('does not change the input array', () => {
    const gs = base();
    mergeWithPrevious(gs, 1);
    splitAt(gs, 0, 1);
    movePhoto(gs, 1, 0, -1);
    removePhoto(gs, 0, 0);
    expect(ids(gs)).toEqual([['a', 'b'], ['c'], ['d']]);
  });
});

describe('momentFieldsForGroup', () => {
  it('stores the span the same way the composer does (timer_started_at / timer_ended_at)', () => {
    const [g] = clusterPhotos([exifPhoto('a', '2026-04-08', '11:02'), exifPhoto('b', '2026-04-08', '11:40')]);
    g.caption = '  Morning at the library  ';
    expect(momentFieldsForGroup(g)).toEqual({
      date: '2026-04-08',
      text: 'Morning at the library',
      timer_started_at: new Date(2026, 3, 8, 11, 2).toISOString(),
      timer_ended_at: new Date(2026, 3, 8, 11, 40).toISOString(),
      timer_seconds: 38 * 60,
    });
  });

  it('a single time has no end; an untimed group has no timer fields', () => {
    const [g] = clusterPhotos([exifPhoto('a', '2026-04-08', '11:02')]);
    expect(momentFieldsForGroup(g)).toMatchObject({ timer_ended_at: null, timer_seconds: null });
    const [u] = clusterPhotos([describePhoto({ id: 'u', exif: null }, ctx)]);
    expect(momentFieldsForGroup(u)).toEqual({ date: '2026-04-08', text: undefined, timer_started_at: null, timer_ended_at: null, timer_seconds: null });
  });
});
