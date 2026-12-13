export const SIZE = 264;
export const CX = SIZE / 2;
export const CY = SIZE / 2;
export const RADIUS = 84;
const STEP_DEG = 3;

export function timeToAngle(h: number, m: number): number {
  const totalMin = h * 60 + m;
  const refMin = 7 * 60;
  return ((totalMin - refMin) / (24 * 60)) * 360 - 90;
}

export function angleToTime(angleDeg: number): { h: number; m: number } {
  let a = angleDeg + 90;
  if (a < 0) a += 360;
  a = a % 360;
  const totalMin = Math.round((a / 360) * 24 * 60);
  const clamped = ((totalMin + 7 * 60) % (24 * 60) + 24 * 60) % (24 * 60);
  const snapped = Math.round(clamped / 5) * 5;
  const final = snapped % (24 * 60);
  return { h: Math.floor(final / 60), m: final % 60 };
}

export function polarToXY(angleDeg: number, r: number): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: CX + r * Math.cos(rad), y: CY + r * Math.sin(rad) };
}

/** Small deterministic radius wobble for an absolute angle, so every arc drawn
 * with the same seed lies on the same hand-drawn line. */
function jitter(angleDeg: number, seed: number): number {
  const a = (angleDeg * Math.PI) / 180;
  return 1.7 * Math.sin(a * 3 + seed) + 0.9 * Math.sin(a * 7 + seed * 2.3) + 0.5 * Math.sin(a * 13 + seed * 0.7);
}

function wobblePoint(angleDeg: number, seed: number) {
  return polarToXY(angleDeg, RADIUS + jitter(angleDeg, seed));
}

/** SVG path for a hand-drawn arc from startDeg clockwise to endDeg. Pure and deterministic. */
export function wobblyArc(startDeg: number, endDeg: number, seed: number): string {
  let sweep = endDeg - startDeg;
  if (sweep < 0) sweep += 360;
  if (sweep === 0) sweep = 360;
  const pts: number[] = [startDeg];
  // Sample on a fixed absolute grid so overlapping arcs share their points.
  for (let a = Math.floor(startDeg / STEP_DEG) * STEP_DEG + STEP_DEG; a < startDeg + sweep; a += STEP_DEG) pts.push(a);
  pts.push(startDeg + sweep);
  return pts
    .map((a, i) => {
      const p = wobblePoint(a, seed);
      return `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`;
    })
    .join(' ');
}
