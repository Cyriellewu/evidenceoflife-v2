export interface DistributionItem {
  /** Minutes since local midnight of the recap day. */
  startMin: number;
  /** Minutes since local midnight; may exceed 1440 when the item crosses midnight. */
  endMin: number;
  tag: string;
  color: string;
}

export interface DistributionSegment {
  tag: string;
  color: string;
  min: number;
}

export interface DistributionBucket {
  startMin: number;
  endMin: number;
  totalMin: number;
  /** Largest category first. */
  segments: DistributionSegment[];
}

export interface DayDistribution {
  rangeStartMin: number;
  rangeEndMin: number;
  bucketMin: number;
  buckets: DistributionBucket[];
}

const DAY = 1440;
const FALLBACK_START = 6 * 60;
const FALLBACK_END = DAY;
/** Items without a duration still count for this long, matching the summary line. */
const MIN_ITEM_MIN = 5;

/**
 * Time-of-day histogram for one day: minutes recorded per bucket, split by category.
 * Each minute is counted once (overlapping items do not double-count; the item that
 * starts first claims it). The range runs wake to bed (else 06:00-24:00) and widens
 * to whole hours when an item falls outside it, so nothing recorded is hidden.
 */
export function bucketDayDistribution(
  items: DistributionItem[],
  opts: { wakeMin?: number; bedMin?: number } = {},
): DayDistribution {
  let start = opts.wakeMin ?? FALLBACK_START;
  let end = opts.bedMin ?? FALLBACK_END;
  if (!(end > start) || start < 0 || end > DAY) {
    start = FALLBACK_START;
    end = FALLBACK_END;
  }

  const spans = items
    .map(it => {
      const s = Math.max(0, Math.round(it.startMin));
      const e = Math.min(DAY, Math.max(Math.round(it.endMin), s + MIN_ITEM_MIN));
      return { ...it, s, e };
    })
    .filter(it => it.s < DAY && it.e > it.s)
    .sort((a, b) => a.s - b.s);

  for (const sp of spans) {
    start = Math.min(start, Math.floor(sp.s / 60) * 60);
    end = Math.max(end, Math.ceil(sp.e / 60) * 60);
  }
  start = Math.floor(start / 60) * 60;
  end = Math.min(DAY, Math.ceil(end / 60) * 60);

  const bucketMin = end - start > 12 * 60 ? 60 : 30;
  const count = Math.ceil((end - start) / bucketMin);

  // Per-minute owner index (-1 = nothing recorded).
  const owner = new Int16Array(end - start).fill(-1);
  spans.forEach((sp, idx) => {
    for (let m = Math.max(sp.s, start); m < Math.min(sp.e, end); m++) {
      if (owner[m - start] === -1) owner[m - start] = idx;
    }
  });

  const buckets: DistributionBucket[] = [];
  for (let b = 0; b < count; b++) {
    const bs = start + b * bucketMin;
    const be = Math.min(end, bs + bucketMin);
    const byTag = new Map<string, DistributionSegment>();
    for (let m = bs; m < be; m++) {
      const idx = owner[m - start];
      if (idx < 0) continue;
      const sp = spans[idx];
      const seg = byTag.get(sp.tag);
      if (seg) seg.min += 1;
      else byTag.set(sp.tag, { tag: sp.tag, color: sp.color, min: 1 });
    }
    const segments = [...byTag.values()].sort((a, c) => c.min - a.min);
    buckets.push({ startMin: bs, endMin: be, totalMin: segments.reduce((n, s) => n + s.min, 0), segments });
  }
  return { rangeStartMin: start, rangeEndMin: end, bucketMin, buckets };
}

export function formatClock(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** "09:00–10:00 · 42m (focus 30m, life 12m)". Empty buckets read "no time recorded". */
export function describeBucket(b: DistributionBucket): string {
  const range = `${formatClock(b.startMin)}–${formatClock(b.endMin)}`;
  if (b.totalMin === 0) return `${range} · 0m`;
  const parts = b.segments.map(s => `${s.tag} ${formatMinutes(s.min)}`).join(', ');
  return `${range} · ${formatMinutes(b.totalMin)} (${parts})`;
}

/** Hours to label under the baseline: multiples of 6 (else 3) inside the range. */
export function axisHours(d: DayDistribution): number[] {
  const startH = d.rangeStartMin / 60;
  const endH = d.rangeEndMin / 60;
  for (const step of [6, 3, 1]) {
    const hours: number[] = [];
    for (let h = Math.ceil(startH / step) * step; h <= endH; h += step) hours.push(h);
    if (hours.length >= 2) return hours.slice(0, 4);
  }
  return [startH, endH];
}
