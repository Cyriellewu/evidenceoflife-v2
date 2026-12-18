/**
 * Map colours derived from the user's accent (`--primary`).
 *
 * MapLibre / Leaflet paint with plain colour strings, not CSS variables, so the
 * triplet is read from the document each time it is needed. Category colours
 * are the accent with a small hue and lightness offset each, so a city's food /
 * coffee / outdoors / culture marks read as one family instead of an unrelated
 * rainbow.
 */

export const DEFAULT_ACCENT_TRIPLET = '18 45% 55%';

export interface Hsl { h: number; s: number; l: number }

export function parseHslTriplet(raw: string | null | undefined): Hsl {
  const m = (raw ?? '').trim().match(/^(-?[\d.]+)\s*(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%/);
  if (!m) return parseHslTriplet(DEFAULT_ACCENT_TRIPLET);
  return { h: Number(m[1]), s: Number(m[2]), l: Number(m[3]) };
}

/** The live `--primary` triplet ("18 45% 55%"), or the default accent. */
export function readAccentTriplet(): string {
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim();
    if (/^[\d.-]+\s+[\d.]+%\s+[\d.]+%/.test(raw)) return raw;
  } catch { /* SSR / locked-down environment */ }
  return DEFAULT_ACCENT_TRIPLET;
}

/** Any `--token` triplet as a resolved `hsl(h, s%, l%)` colour for canvas / MapLibre painters. */
export function readTokenColor(name: string, fallback: string): string {
  try {
    const parts = getComputedStyle(document.documentElement).getPropertyValue(name).trim().split(/\s+/);
    if (parts.length >= 3) return `hsl(${parts[0]}, ${parts[1]}, ${parts[2]})`;
  } catch { /* SSR / locked-down environment */ }
  return fallback;
}

export function hslCss({ h, s, l }: Hsl, alpha?: number): string {
  const base = `${Math.round(h)} ${Math.round(s)}% ${Math.round(l)}%`;
  return alpha == null ? `hsl(${base})` : `hsl(${base} / ${alpha})`;
}

/** Same colour with an alpha. Accepts `hsl(h s% l%)` and `hsl(var(--token))` strings. */
export function withAlpha(color: string, alpha: number): string {
  const v = color.match(/^hsl\((var\([^)]*\))\)$/);
  if (v) return `hsl(${v[1]} / ${alpha})`;
  const m = color.match(/^hsl\(([^/)]+?)\s*(?:\/[^)]*)?\)$/);
  return m ? `hsl(${m[1].trim()} / ${alpha})` : color;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Category -> [hue offset, lightness offset, saturation offset]. */
const CATEGORY_SHIFT: Record<string, [number, number, number]> = {
  all: [0, 0, 0],
  restaurant: [-10, 4, 8],
  coffee: [6, -14, -4],
  park: [34, -2, -8],
  museum: [-30, 2, -4],
  other: [0, 8, -22],
};

/** Accent-family colours for the place categories. */
export function categoryPalette(triplet: string = readAccentTriplet()): Record<string, string> {
  const a = parseHslTriplet(triplet);
  const out: Record<string, string> = {};
  for (const [key, [dh, dl, ds]] of Object.entries(CATEGORY_SHIFT)) {
    out[key] = hslCss({ h: (a.h + dh + 360) % 360, s: clamp(a.s + ds, 12, 90), l: clamp(a.l + dl, 32, 70) });
  }
  return out;
}

/** The accent itself as an hsl() string. */
export function accentCss(triplet: string = readAccentTriplet()): string {
  return hslCss(parseHslTriplet(triplet));
}
