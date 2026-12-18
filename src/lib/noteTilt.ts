/**
 * A note pinned on the board sits a hair off true, like paper stuck on by hand.
 * Deterministic per note id (so it never jiggles on re-render) and small enough
 * that the text stays easy to read: -0.9 .. 0.9 degrees, never flat.
 */
export function noteTiltFor(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const steps = ((h >>> 0) % 7) - 3; // -3..3
  return (steps === 0 ? 2 : steps) * 0.3;
}
