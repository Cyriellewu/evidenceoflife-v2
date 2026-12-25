/**
 * Reads when and where a photo was taken from its EXIF block, locally in the
 * browser, so a new recap moment can start with that time and place.
 *
 * Privacy: the values are only used to prefill the editor. Nothing here logs,
 * stores or uploads them. The uploaded copy is the re-encoded one made by the
 * upload path, not these bytes.
 *
 * Formats: JPEG (APP1 "Exif"), HEIC/HEIF/AVIF (the "Exif" item found through
 * meta → iinf/iloc), PNG ("eXIf" chunk) and WebP ("EXIF" chunk). All end in the
 * same TIFF parser. Anything else, or malformed data, returns null and the
 * caller simply prefills nothing. A photo without GPS gets no place: there is
 * deliberately no device-location fallback.
 */

export interface PhotoExif {
  /** Capture time as the viewer's local calendar day and clock ("yyyy-MM-dd", "HH:mm"). */
  takenAt?: { dateKey: string; time: string };
  gps?: { lat: number; lng: number };
}

/**
 * APP1 is at most 64 KB and sits right after SOI; 256 KB covers any APP0/APP2
 * before it, and a HEIC's meta box. A HEIC's Exif item may sit further in;
 * readPhotoExif then reads just that range.
 */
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

/** Parse the TIFF block at `base` (bytes up to `end`). Null when invalid or empty. */
function tiffExif(buffer: ArrayBuffer, base: number, end: number): PhotoExif | null {
  const view = new DataView(buffer, 0, Math.min(end, buffer.byteLength));
  if (base + 8 > view.byteLength) return null;
  const order = view.getUint16(base);
  if (order !== 0x4949 && order !== 0x4d4d) return null;
  const le = order === 0x4949;
  if (view.getUint16(base + 2, le) !== 42) return null;
  const parsed = parseTiff({ view, base, le });
  return parsed.takenAt || parsed.gps ? parsed : null;
}

const fourCC = (v: DataView, at: number) =>
  String.fromCharCode(v.getUint8(at), v.getUint8(at + 1), v.getUint8(at + 2), v.getUint8(at + 3));

function readJpeg(buffer: ArrayBuffer, view: DataView): PhotoExif | null {
  let p = 2;
  while (p + 4 <= view.byteLength) {
    if (view.getUint8(p) !== 0xff) return null;
    const marker = view.getUint8(p + 1);
    if (marker === 0xff) { p += 1; continue; } // fill byte
    if (marker === 0xda || marker === 0xd9) return null; // image data / end: no EXIF before it
    const len = view.getUint16(p + 2);
    if (len < 2) return null;
    const start = p + 4;
    if (marker === 0xe1 && start + 14 <= view.byteLength && fourCC(view, start) === 'Exif' && view.getUint16(start + 4) === 0) {
      return tiffExif(buffer, start + 6, p + 2 + len);
    }
    p += 2 + len;
  }
  return null;
}

/** ISOBMFF boxes in [from, to): type, payload start and end. Stops at a malformed size. */
function* boxes(v: DataView, from: number, to: number): Generator<{ type: string; start: number; end: number }> {
  let p = from;
  const limit = Math.min(to, v.byteLength);
  while (p + 8 <= limit) {
    let size = v.getUint32(p);
    let head = 8;
    if (size === 1) {
      if (p + 16 > limit) return;
      size = v.getUint32(p + 8) * 2 ** 32 + v.getUint32(p + 12);
      head = 16;
    } else if (size === 0) {
      size = limit - p; // runs to the end of the enclosing range
    }
    if (size < head) return;
    yield { type: fourCC(v, p + 4), start: p + head, end: p + size };
    p += size;
  }
}

/** Unsigned big-endian integer of 0, 4 or 8 bytes (other widths are invalid in iloc). */
function uint(v: DataView, at: number, size: number): number {
  if (size === 0) return 0;
  if (size === 4) return v.getUint32(at);
  if (size === 8) return v.getUint32(at) * 2 ** 32 + v.getUint32(at + 4);
  throw new RangeError('bad iloc field size');
}

/**
 * Where a HEIF file keeps its Exif item, as an absolute byte range. The range
 * may lie past `view` (iPhones put it in mdat); null when there is none.
 */
export function heifExifRange(v: DataView): { start: number; length: number } | null {
  if (v.byteLength < 12 || fourCC(v, 4) !== 'ftyp') return null;
  const meta = [...boxes(v, 0, v.byteLength)].find(b => b.type === 'meta');
  if (!meta) return null;
  let exifId: number | null = null;
  let loc: { method: number; offset: number; length: number } | null = null;
  const ilocs = new Map<number, { method: number; offset: number; length: number }>();
  let idatStart = -1;
  for (const b of boxes(v, meta.start + 4, meta.end)) { // meta is a FullBox: skip version/flags
    const ver = v.getUint8(b.start);
    if (b.type === 'iinf') {
      const listAt = b.start + 4 + (ver === 0 ? 2 : 4);
      for (const infe of boxes(v, listAt, b.end)) {
        const iv = v.getUint8(infe.start);
        if (infe.type !== 'infe' || iv < 2) continue;
        const idSize = iv === 2 ? 2 : 4;
        const id = idSize === 2 ? v.getUint16(infe.start + 4) : v.getUint32(infe.start + 4);
        if (fourCC(v, infe.start + 4 + idSize + 2) === 'Exif') { exifId = id; break; }
      }
    } else if (b.type === 'iloc') {
      const sizes = v.getUint16(b.start + 4);
      const [offSize, lenSize, baseSize, idxSize] = [sizes >> 12, (sizes >> 8) & 15, (sizes >> 4) & 15, ver > 0 ? sizes & 15 : 0];
      let p = b.start + 6;
      const count = ver < 2 ? v.getUint16(p) : v.getUint32(p);
      p += ver < 2 ? 2 : 4;
      for (let i = 0; i < count; i++) {
        const id = ver < 2 ? v.getUint16(p) : v.getUint32(p);
        p += ver < 2 ? 2 : 4;
        const method = ver > 0 ? v.getUint16(p) & 15 : 0;
        if (ver > 0) p += 2;
        p += 2; // data_reference_index
        const base = uint(v, p, baseSize);
        p += baseSize;
        const extents = v.getUint16(p);
        p += 2;
        const first = { offset: 0, length: 0 };
        for (let e = 0; e < extents; e++) {
          p += idxSize;
          const off = uint(v, p, offSize);
          const len = uint(v, p + offSize, lenSize);
          if (e === 0) Object.assign(first, { offset: off, length: len });
          p += offSize + lenSize;
        }
        // A split Exif item would need its extents glued together; none seen in practice.
        if (extents === 1) ilocs.set(id, { method, offset: base + first.offset, length: first.length });
      }
    } else if (b.type === 'idat') {
      idatStart = b.start;
    }
  }
  if (exifId !== null) loc = ilocs.get(exifId) ?? null;
  if (!loc || loc.length < 8) return null;
  if (loc.method === 0) return { start: loc.offset, length: loc.length };
  if (loc.method === 1 && idatStart >= 0) return { start: idatStart + loc.offset, length: loc.length };
  return null;
}

/** A HEIF Exif item: a 4-byte offset to the TIFF header (past "Exif\0\0"), then the TIFF block. */
function heifItemExif(buffer: ArrayBuffer, start: number, length: number): PhotoExif | null {
  const v = new DataView(buffer);
  if (start + 4 > v.byteLength) return null;
  return tiffExif(buffer, start + 4 + v.getUint32(start), start + length);
}

/** PNG "eXIf" and WebP "EXIF" chunks hold a bare TIFF block (WebP sometimes with an "Exif\0\0" prefix). */
function readPngOrWebp(buffer: ArrayBuffer, v: DataView): PhotoExif | null {
  if (v.byteLength >= 8 && v.getUint32(0) === 0x89504e47 && v.getUint32(4) === 0x0d0a1a0a) {
    for (let p = 8; p + 8 <= v.byteLength;) {
      const len = v.getUint32(p);
      const type = fourCC(v, p + 4);
      if (type === 'eXIf') return tiffExif(buffer, p + 8, p + 8 + len);
      if (type === 'IDAT' || type === 'IEND') return null;
      p += 12 + len;
    }
    return null;
  }
  if (v.byteLength >= 12 && fourCC(v, 0) === 'RIFF' && fourCC(v, 8) === 'WEBP') {
    for (let p = 12; p + 8 <= v.byteLength;) {
      const len = v.getUint32(p + 4, true);
      if (fourCC(v, p) === 'EXIF') {
        const at = p + 8 + (p + 14 <= v.byteLength && fourCC(v, p + 8) === 'Exif' ? 6 : 0);
        return tiffExif(buffer, at, p + 8 + len);
      }
      p += 8 + len + (len & 1);
    }
  }
  return null;
}

/**
 * Parse EXIF from the first bytes of a file (JPEG, HEIC/HEIF, PNG, WebP). Null
 * when there is no EXIF, it is malformed, or (HEIC) it lies past these bytes.
 */
export function readExifFromBytes(buffer: ArrayBuffer): PhotoExif | null {
  try {
    const view = new DataView(buffer);
    if (view.byteLength < 4) return null;
    if (view.getUint16(0) === 0xffd8) return readJpeg(buffer, view);
    const heif = heifExifRange(view);
    if (heif) return heifItemExif(buffer, heif.start, heif.length);
    return readPngOrWebp(buffer, view);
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
    const head = await headBytes(file);
    const fromHead = readExifFromBytes(head);
    if (fromHead) return fromHead;
    // HEIC: the meta box is near the start but the Exif item can sit deep in mdat.
    const range = heifExifRange(new DataView(head));
    if (!range || range.start + range.length <= head.byteLength) return null;
    const length = Math.min(range.length, HEAD_BYTES);
    const item = await headBytes(file.slice(range.start, range.start + length));
    return heifItemExif(item, 0, length);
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
