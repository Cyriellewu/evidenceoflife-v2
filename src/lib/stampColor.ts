/** Small colour and randomness helpers for the drawn travel stamps. */

const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
/** Mix two #rrggbb colours: t = 0 gives a, 1 gives b. */
export function mixHex(a: string, b: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `#${x.map((v, i) => clamp(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

/** A tiny deterministic random stream from a seed. */
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x6d2b79f5) >>> 0;
    s ^= s >>> 13;
    return (s >>> 0) / 4294967296;
  };
}
