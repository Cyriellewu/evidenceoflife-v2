export interface LatLng { lat: number; lng: number }

/** Deterministic pseudo-random in [-1, 1) from an integer seed. */
function noise(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

/**
 * A hand-drawn stand-in for the straight segment a→b: a quadratic curve bowed
 * to one side (the side alternates with `seed`) plus a small perpendicular
 * wobble that fades to nothing at both ends. Same input, same line. The first
 * and last points are exactly a and b. Geometry is done in a longitude-scaled
 * plane so the bow looks the same away from the equator.
 */
export function wobbleSegment(a: LatLng, b: LatLng, seed: number, samples = 16): LatLng[] {
  const n = Math.max(2, Math.round(samples));
  const k = Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180) || 1;
  const dx = (b.lng - a.lng) * k;
  const dy = b.lat - a.lat;
  const len = Math.hypot(dx, dy);
  if (len === 0) return [a, b];
  // Unit normal in the scaled plane.
  const nx = -dy / len;
  const ny = dx / len;
  const side = seed % 2 === 0 ? 1 : -1;
  const bow = len * (0.07 + 0.03 * Math.abs(noise(seed + 1))) * side;
  const jitter = len * 0.012;
  const out: LatLng[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (i === 0) { out.push({ lat: a.lat, lng: a.lng }); continue; }
    if (i === n) { out.push({ lat: b.lat, lng: b.lng }); continue; }
    const envelope = Math.sin(Math.PI * t);
    const off = bow * 4 * t * (1 - t) + jitter * noise(seed * 31 + i) * envelope;
    out.push({ lat: a.lat + dy * t + ny * off, lng: a.lng + (dx * t + nx * off) / k });
  }
  return out;
}

/** The whole path with every segment wobbled; segment i is seeded by i. */
export function wobblePath(points: LatLng[], samples = 16): LatLng[] {
  if (points.length < 2) return points.slice();
  const out: LatLng[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const seg = wobbleSegment(points[i], points[i + 1], i, samples);
    out.push(...(i === 0 ? seg : seg.slice(1)));
  }
  return out;
}

/** Points closer than this (about 25 m) are the same place: GPS noise or a stop sitting on the track. */
const MERGE_DEGREES = 0.00022;

/** Drops points that sit on top of the previous kept point, so a standing-still jitter is one point. */
export function dedupeNearby(points: LatLng[], eps = MERGE_DEGREES): LatLng[] {
  const out: LatLng[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.lat - p.lat) < eps && Math.abs(last.lng - p.lng) < eps) continue;
    out.push(p);
  }
  return out;
}

/**
 * The one line drawn for a day: near-duplicate points merged first (otherwise
 * every tiny hop gets its own bow and the line piles up on itself), then the
 * hand-drawn wobble for a short path. A dense GPS track is already irregular
 * and stays as recorded. Fewer than two distinct places draw nothing.
 */
export function dayRouteLine(path: LatLng[]): LatLng[] {
  const pts = dedupeNearby(path);
  if (pts.length < 2) return [];
  return pts.length <= 40 ? wobblePath(pts) : pts;
}
