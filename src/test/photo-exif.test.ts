import { describe, expect, it } from 'vitest';
import { exifTimeToLocal, photoDayKey, photoPrefill, readExifFromBytes, readPhotoExif, type PhotoExif } from '@/lib/photoExif';

/**
 * Synthetic JPEG: SOI, APP1 "Exif" with a TIFF block (IFD0 → Exif IFD + GPS IFD),
 * then SOS/EOI. All values are made up; no real photo is used.
 */
type Entry = { tag: number; type: 2 | 4 | 5; count: number; data: number[] /* raw bytes */ };

function asciiBytes(s: string): number[] {
  return [...s].map(c => c.charCodeAt(0)).concat(0);
}

function buildJpeg(opts: {
  le?: boolean;
  dateTime?: string;
  offset?: string;
  gps?: { lat: [number, number, number]; latRef: 'N' | 'S'; lng: [number, number, number]; lngRef: 'E' | 'W' };
  /** An APP0 (JFIF) segment before APP1, like most cameras write. */
  app0?: boolean;
}): Uint8Array {
  const le = opts.le ?? false;
  const u16 = (n: number) => (le ? [n & 0xff, n >> 8] : [n >> 8, n & 0xff]);
  const u32 = (n: number) =>
    le ? [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff] : [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];

  // Lay out: header(8) | IFD0 | ExifIFD | GPSIFD | data area
  const exifEntries: Entry[] = [];
  if (opts.dateTime) exifEntries.push({ tag: 0x9003, type: 2, count: opts.dateTime.length + 1, data: asciiBytes(opts.dateTime) });
  if (opts.offset) exifEntries.push({ tag: 0x9011, type: 2, count: opts.offset.length + 1, data: asciiBytes(opts.offset) });

  const gpsEntries: Entry[] = [];
  if (opts.gps) {
    const rat = (v: [number, number, number]) => v.flatMap(x => [...u32(Math.round(x * 100)), ...u32(100)]);
    gpsEntries.push({ tag: 0x0001, type: 2, count: 2, data: asciiBytes(opts.gps.latRef) });
    gpsEntries.push({ tag: 0x0002, type: 5, count: 3, data: rat(opts.gps.lat) });
    gpsEntries.push({ tag: 0x0003, type: 2, count: 2, data: asciiBytes(opts.gps.lngRef) });
    gpsEntries.push({ tag: 0x0004, type: 5, count: 3, data: rat(opts.gps.lng) });
  }

  const ifdSize = (n: number) => 2 + n * 12 + 4;
  const ifd0Entries = 1 + (opts.gps ? 1 : 0);
  const ifd0At = 8;
  const exifAt = ifd0At + ifdSize(ifd0Entries);
  const gpsAt = exifAt + ifdSize(exifEntries.length);
  let dataAt = gpsAt + ifdSize(gpsEntries.length);
  const dataArea: number[] = [];

  const writeIfd = (entries: Entry[]): number[] => {
    const out = [...u16(entries.length)];
    for (const e of entries) {
      out.push(...u16(e.tag), ...u16(e.type), ...u32(e.count));
      if (e.data.length <= 4) {
        out.push(...e.data, ...Array(4 - e.data.length).fill(0));
      } else {
        out.push(...u32(dataAt));
        dataArea.push(...e.data);
        dataAt += e.data.length;
      }
    }
    out.push(...u32(0));
    return out;
  };

  const ifd0: Entry[] = [{ tag: 0x8769, type: 4, count: 1, data: u32(exifAt) }];
  if (opts.gps) ifd0.push({ tag: 0x8825, type: 4, count: 1, data: u32(gpsAt) });
  const tiff = [
    ...(le ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(ifd0At),
    ...writeIfd(ifd0),
    ...writeIfd(exifEntries),
    ...writeIfd(gpsEntries),
    ...dataArea,
  ];
  const app1Body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const app1Len = app1Body.length + 2;
  const app0 = opts.app0 ? [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0] : [];
  return new Uint8Array([
    0xff, 0xd8,
    ...app0,
    0xff, 0xe1, app1Len >> 8, app1Len & 0xff, ...app1Body,
    0xff, 0xda, 0x00, 0x02,
    0xff, 0xd9,
  ]);
}

const buf = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
const localKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const localTime = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

describe('readExifFromBytes', () => {
  it('reads DateTimeOriginal without an offset as the local clock (big-endian)', () => {
    const exif = readExifFromBytes(buf(buildJpeg({ dateTime: '2026:04:08 14:32:10', app0: true })));
    expect(exif?.takenAt).toEqual({ dateKey: '2026-04-08', time: '14:32' });
    expect(exif?.gps).toBeUndefined();
  });

  it('applies OffsetTimeOriginal and shows the instant in the viewer zone (little-endian)', () => {
    const exif = readExifFromBytes(buf(buildJpeg({ le: true, dateTime: '2026:04:08 09:15:00', offset: '+09:00' })));
    const instant = new Date(Date.UTC(2026, 3, 8, 0, 15, 0)); // 09:15 at +09:00
    expect(exif?.takenAt).toEqual({ dateKey: localKey(instant), time: localTime(instant) });
  });

  it('reads GPS with hemisphere refs', () => {
    const exif = readExifFromBytes(buf(buildJpeg({
      gps: { lat: [40, 44, 54.36], latRef: 'N', lng: [73, 59, 8.5], lngRef: 'W' },
    })));
    expect(exif?.gps?.lat).toBeCloseTo(40 + 44 / 60 + 54.36 / 3600, 6);
    expect(exif?.gps?.lng).toBeCloseTo(-(73 + 59 / 60 + 8.5 / 3600), 6);
  });

  it('reads southern / eastern GPS together with the time', () => {
    const exif = readExifFromBytes(buf(buildJpeg({
      le: true,
      dateTime: '2025:12:31 23:59:59',
      gps: { lat: [33, 52, 0], latRef: 'S', lng: [151, 12, 0], lngRef: 'E' },
    })));
    expect(exif?.takenAt).toEqual({ dateKey: '2025-12-31', time: '23:59' });
    expect(exif?.gps?.lat).toBeCloseTo(-(33 + 52 / 60), 6);
    expect(exif?.gps?.lng).toBeCloseTo(151 + 12 / 60, 6);
  });

  it('ignores a 0,0 GPS fix', () => {
    const exif = readExifFromBytes(buf(buildJpeg({
      dateTime: '2026:04:08 14:32:10',
      gps: { lat: [0, 0, 0], latRef: 'N', lng: [0, 0, 0], lngRef: 'E' },
    })));
    expect(exif?.gps).toBeUndefined();
    expect(exif?.takenAt?.time).toBe('14:32');
  });

  it('returns null for HEIC, a JPEG without EXIF, and garbage', () => {
    // ISO-BMFF "ftypheic" header, as an iPhone HEIC starts.
    const heic = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0, 0, 0, 0]);
    expect(readExifFromBytes(buf(heic))).toBeNull();
    const plainJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, 0xff, 0xd9]);
    expect(readExifFromBytes(buf(plainJpeg))).toBeNull();
    expect(readExifFromBytes(new ArrayBuffer(0))).toBeNull();
    const truncated = buildJpeg({ dateTime: '2026:04:08 14:32:10' }).slice(0, 30);
    expect(readExifFromBytes(buf(truncated))).toBeNull();
  });
});

describe('readPhotoExif', () => {
  it('reads from a File and falls back to null for HEIC', async () => {
    const jpeg = new File([buf(buildJpeg({ dateTime: '2026:04:08 07:05:00' }))], 'synthetic.jpg', { type: 'image/jpeg' });
    expect((await readPhotoExif(jpeg))?.takenAt?.time).toBe('07:05');
    const heic = new File([new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63])], 'synthetic.heic', { type: 'image/heic' });
    expect(await readPhotoExif(heic)).toBeNull();
  });
});

describe('exifTimeToLocal', () => {
  it('rejects malformed values', () => {
    expect(exifTimeToLocal('0000:00:00 00:00:00')).toBeNull();
    expect(exifTimeToLocal('not a date')).toBeNull();
  });
});

describe('photoPrefill', () => {
  const a: PhotoExif = { takenAt: { dateKey: '2026-04-08', time: '14:32' }, gps: { lat: 1, lng: 2 } };
  const b: PhotoExif = { takenAt: { dateKey: '2026-04-08', time: '09:10' } };
  const otherDay: PhotoExif = { takenAt: { dateKey: '2026-04-07', time: '06:00' }, gps: { lat: 3, lng: 4 } };

  it('uses the earliest time on the day and the first GPS', () => {
    expect(photoPrefill([a, null, b], { dateKey: '2026-04-08', hasTime: false, hasPlace: false }))
      .toEqual({ time: '09:10', coords: { lat: 1, lng: 2 } });
  });

  it('never overwrites a time or place the moment already has', () => {
    expect(photoPrefill([a, b], { dateKey: '2026-04-08', hasTime: true, hasPlace: true })).toEqual({});
    expect(photoPrefill([a], { dateKey: '2026-04-08', hasTime: true, hasPlace: false })).toEqual({ coords: { lat: 1, lng: 2 } });
    expect(photoPrefill([a], { dateKey: '2026-04-08', hasTime: false, hasPlace: true })).toEqual({ time: '14:32' });
  });

  it('ignores a photo from another day, and no EXIF prefills nothing', () => {
    expect(photoPrefill([otherDay], { dateKey: '2026-04-08', hasTime: false, hasPlace: false })).toEqual({});
    expect(photoPrefill([{ gps: { lat: 5, lng: 6 } }], { dateKey: '2026-04-08', hasTime: false, hasPlace: false }))
      .toEqual({ coords: { lat: 5, lng: 6 } });
    expect(photoPrefill([null, null], { dateKey: '2026-04-08', hasTime: false, hasPlace: false })).toEqual({});
  });
});

describe('photoDayKey', () => {
  const at = (dateKey: string, time = '15:34'): PhotoExif => ({ takenAt: { dateKey, time } });
  const ctx = { viewedKey: '2026-12-27', todayKey: '2026-12-24' };

  it('files the moment on the photo’s day when it differs from the viewed day', () => {
    expect(photoDayKey([at('2026-12-23'), at('2026-12-23', '15:36')], ctx)).toBe('2026-12-23');
  });
  it('keeps the viewed day when any photo was taken on it', () => {
    expect(photoDayKey([at('2026-12-20'), at('2026-12-22')], { viewedKey: '2026-12-22', todayKey: '2026-12-24' })).toBe('2026-12-22');
  });
  it('otherwise takes the earliest photo day', () => {
    expect(photoDayKey([at('2026-12-22'), null, at('2026-12-20')], ctx)).toBe('2026-12-20');
  });
  it('ignores a capture dated after today (wrong camera clock) and undated photos', () => {
    expect(photoDayKey([at('2027-01-05'), { gps: { lat: 1, lng: 2 } }, null], ctx)).toBeNull();
  });
});
