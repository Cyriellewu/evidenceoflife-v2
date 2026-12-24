/**
 * Reads when and where a photo was taken from its EXIF block, locally in the
 * browser, so a new recap moment can start with that time and place.
 *
 * Privacy: the values are only used to prefill the editor. Nothing here logs,
 * stores or uploads them. The uploaded copy is the re-encoded one made by the
 * upload path, not these bytes.
 *
 * Only JPEG (APP1 "Exif" → TIFF) is parsed. HEIC/HEIF, PNG, WebP and anything
 * malformed return null, and the caller simply prefills nothing.
 */

export interface PhotoExif {
  /** Capture time as the viewer's local calendar day and clock ("yyyy-MM-dd", "HH:mm"). */
  takenAt?: { dateKey: string; time: string };
  gps?: { lat: number; lng: number };
}

/** APP1 is at most 64 KB and sits right after SOI; 256 KB covers any APP0/APP2 before it. */
const HEAD_BYTES = 256 * 1024;

const TAG_EXIF_IFD = 0x8769;
const TAG_GPS_IFD = 0x8825;
const TAG_DATETIME_ORIGINAL = 0x9003;
const TAG_OFFSET_TIME_ORIGINAL = 0x9011;
const TAG_GPS_LAT_REF = 0x0001;
const TAG_GPS_LAT = 0x0002;
const TAG_GPS_LNG_REF = 0x0003;
const TAG_GPS_LNG = 0x0004;

const TYPE_ASCII = 2;
const TYPE_RATIONAL = 5;

interface Tiff {
  view: DataView;
  /** Offset of the TIFF header inside `view`; IFD offsets are relative to it. */
  base: number;
  le: boolean;
}

interface IfdEntry {
  type: number;
  count: number;
  /** Absolute offset in `view` of the value (inline or pointed-to). */
  valueAt: number;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

function readIfd(t: Tiff, ifdOffset: number): Map<number, IfdEntry> | null {
  const { view, base, le } = t;
  const at = base + ifdOffset;
  if (ifdOffset <= 0 || at + 2 > view.byteLength) return null;
  const n = view.getUint16(at, le);
  if (at + 2 + n * 12 > view.byteLength) return null;
  const out = new Map<number, IfdEntry>();
  for (let i = 0; i < n; i++) {
    const e = at + 2 + i * 12;
    const tag = view.getUint16(e, le);
    const type = view.getUint16(e + 2, le);
    const count = view.getUint32(e + 4, le);
    const size = type === TYPE_ASCII ? count : type === TYPE_RATIONAL ? count * 8 : count * 4;
    const valueAt = size <= 4 ? e + 8 : base + view.getUint32(e + 8, le);
    if (valueAt + size > view.byteLength) continue;
    out.set(tag, { type, count, valueAt });
  }
  return out;
}

function ascii(t: Tiff, entry: IfdEntry | undefined): string | null {
  if (!entry || entry.type !== TYPE_ASCII) return null;
  let s = '';
  for (let i = 0; i < entry.count; i++) {
    const c = t.view.getUint8(entry.valueAt + i);
    if (c === 0) break;
    s += String.fromCharCode(c);
  }
  return s;
}

function degrees(t: Tiff, entry: IfdEntry | undefined): number | null {
  if (!entry || entry.type !== TYPE_RATIONAL || entry.count !== 3) return null;
  const parts: number[] = [];
  for (let i = 0; i < 3; i++) {
    const num = t.view.getUint32(entry.valueAt + i * 8, t.le);
    const den = t.view.getUint32(entry.valueAt + i * 8 + 4, t.le);
    if (den === 0) return null;
    parts.push(num / den);
  }
  return parts[0] + parts[1] / 60 + parts[2] / 3600;
}

function pointer(t: Tiff, entry: IfdEntry | undefined): number | null {
  if (!entry || entry.count !== 1) return null;
  return t.view.getUint32(entry.valueAt, t.le);
}

/** "YYYY:MM:DD HH:MM:SS" (+ optional "+09:00") → the viewer's local day and clock. */
export function exifTimeToLocal(dateTime: string, offset?: string | null): PhotoExif['takenAt'] | null {
  const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(dateTime.trim());
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number);
  if (y < 1900 || mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 60) return null;
  const off = offset ? /^([+-])(\d{2}):(\d{2})$/.exec(offset.trim()) : null;
  let local: Date;
  if (off) {
    // A known offset gives the real instant; show it in the viewer's zone.
    const sign = off[1] === '-' ? -1 : 1;
    const offMin = sign * (Number(off[2]) * 60 + Number(off[3]));
    local = new Date(Date.UTC(y, mo - 1, d, h, mi, s) - offMin * 60_000);
  } else {
    // No offset (older cameras): the camera clock is the best guess of local time.
    local = new Date(y, mo - 1, d, h, mi, s);
  }
  if (Number.isNaN(local.getTime())) return null;
  return {
    dateKey: `${local.getFullYear()}-${pad2(local.getMonth() + 1)}-${pad2(local.getDate())}`,
    time: `${pad2(local.getHours())}:${pad2(local.getMinutes())}`,
  };
}

function parseTiff(t: Tiff): PhotoExif {
  const out: PhotoExif = {};
  const ifd0 = readIfd(t, t.view.getUint32(t.base + 4, t.le));
  if (!ifd0) return out;

  const exifPtr = pointer(t, ifd0.get(TAG_EXIF_IFD));
  const exif = exifPtr ? readIfd(t, exifPtr) : null;
  if (exif) {
    const dt = ascii(t, exif.get(TAG_DATETIME_ORIGINAL));
    const takenAt = dt ? exifTimeToLocal(dt, ascii(t, exif.get(TAG_OFFSET_TIME_ORIGINAL))) : null;
    if (takenAt) out.takenAt = takenAt;
  }

  const gpsPtr = pointer(t, ifd0.get(TAG_GPS_IFD));
  const gps = gpsPtr ? readIfd(t, gpsPtr) : null;
  if (gps) {
    const lat = degrees(t, gps.get(TAG_GPS_LAT));
    const lng = degrees(t, gps.get(TAG_GPS_LNG));
    const latRef = ascii(t, gps.get(TAG_GPS_LAT_REF));
    const lngRef = ascii(t, gps.get(TAG_GPS_LNG_REF));
    if (lat !== null && lng !== null) {
      const sLat = latRef === 'S' ? -lat : lat;
      const sLng = lngRef === 'W' ? -lng : lng;
      // 0,0 is what many apps write when they have no fix.
      const valid = Math.abs(sLat) <= 90 && Math.abs(sLng) <= 180 && !(sLat === 0 && sLng === 0);
      if (valid) out.gps = { lat: sLat, lng: sLng };
    }
  }
  return out;
}

/** Parse EXIF from the first bytes of a file. Null for non-JPEG, no EXIF, or malformed data. */
export function readExifFromBytes(buffer: ArrayBuffer): PhotoExif | null {
  try {
    const view = new DataView(buffer);
    if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return null; // not a JPEG (e.g. HEIC)
    let p = 2;
    while (p + 4 <= view.byteLength) {
      if (view.getUint8(p) !== 0xff) return null;
      const marker = view.getUint8(p + 1);
      if (marker === 0xff) { p += 1; continue; } // fill byte
      if (marker === 0xda || marker === 0xd9) return null; // image data / end: no EXIF before it
      const len = view.getUint16(p + 2);
      if (len < 2) return null;
      const start = p + 4;
      if (
        marker === 0xe1 &&
        start + 14 <= view.byteLength &&
        view.getUint32(start) === 0x45786966 && // "Exif"
        view.getUint16(start + 4) === 0
      ) {
        const base = start + 6;
        const order = view.getUint16(base);
        if (order !== 0x4949 && order !== 0x4d4d) return null;
        const le = order === 0x4949;
        if (view.getUint16(base + 2, le) !== 42) return null;
        const segmentEnd = Math.min(view.byteLength, p + 2 + len);
        const tiff: Tiff = { view: new DataView(buffer, 0, segmentEnd), base, le };
        const parsed = parseTiff(tiff);
        return parsed.takenAt || parsed.gps ? parsed : null;
      }
      p += 2 + len;
    }
    return null;
  } catch {
    return null;
  }
}

function headBytes(file: Blob): Promise<ArrayBuffer> {
  const head = file.slice(0, HEAD_BYTES);
  if (typeof head.arrayBuffer === 'function') return head.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(head);
  });
}

/** Read capture time and GPS from a picked file, before any re-encoding. Never throws. */
export async function readPhotoExif(file: Blob): Promise<PhotoExif | null> {
  try {
    return readExifFromBytes(await headBytes(file));
  } catch {
    return null;
  }
}

/**
 * The day a new moment made from these photos belongs to: the viewed day when a
 * photo was taken on it, else the earliest photo's own day. A capture dated after
 * `todayKey` is a wrong camera clock and is ignored. Null when no photo is dated.
 */
export function photoDayKey(
  exifs: ReadonlyArray<PhotoExif | null>,
  ctx: { viewedKey: string; todayKey: string },
): string | null {
  const days = exifs
    .map(e => e?.takenAt?.dateKey)
    .filter((d): d is string => !!d && d <= ctx.todayKey)
    .sort();
  if (days.includes(ctx.viewedKey)) return ctx.viewedKey;
  return days[0] ?? null;
}

/**
 * What a batch of photos may prefill. The time is the earliest capture on
 * `dateKey` (see photoDayKey for which day that is); the place is
 * the first photo with GPS that is not dated another day. A value the moment already has is never replaced.
 */
export function photoPrefill(
  exifs: ReadonlyArray<PhotoExif | null>,
  ctx: { dateKey: string; hasTime: boolean; hasPlace: boolean },
): { time?: string; coords?: { lat: number; lng: number } } {
  const out: { time?: string; coords?: { lat: number; lng: number } } = {};
  if (!ctx.hasTime) {
    const times = exifs
      .map(e => e?.takenAt)
      .filter((t): t is NonNullable<PhotoExif['takenAt']> => !!t && t.dateKey === ctx.dateKey)
      .map(t => t.time)
      .sort();
    if (times.length) out.time = times[0];
  }
  if (!ctx.hasPlace) {
    // A photo dated another day was taken somewhere else too; undated GPS still counts.
    const gps = exifs.find(e => e?.gps && (!e.takenAt || e.takenAt.dateKey === ctx.dateKey))?.gps;
    if (gps) out.coords = gps;
  }
  return out;
}
