/**
 * Pure colour helpers for the custom accent picker.
 * hex <-> HSL triplet ("h s% l%", the format the CSS variables use), and a
 * black/white foreground picker that keeps text on --primary at >= 4.5:1.
 */

export const HEX_RE = /^#[0-9a-f]{6}$/i;

/** Accepts "#abc", "#aabbcc" (any case, optional #); returns "#aabbcc" or null. */
export function normalizeHex(input: string): string | null {
  let h = input.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(h)) h = h.split('').map(c => c + c).join('');
  return /^[0-9a-f]{6}$/i.test(h) ? `#${h.toLowerCase()}` : null;
}

function hexToRgb(hex: string): [number, number, number] {
  const n = normalizeHex(hex) ?? '#000000';
  return [1, 3, 5].map(i => parseInt(n.slice(i, i + 2), 16)) as [number, number, number];
}

/** "#rrggbb" -> "h s% l%" with integer components. */
export function hexToHsl(hex: string): string {
  const [r, g, b] = hexToRgb(hex).map(v => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  let s = 0;
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return `${Math.round(h) % 360} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

/** "h s% l%" -> "#rrggbb". */
export function hslToHex(hsl: string): string {
  const m = hsl.match(/(-?[\d.]+)\s+([\d.]+)%\s+([\d.]+)%/);
  if (!m) return '#000000';
  const h = ((parseFloat(m[1]) % 360) + 360) % 360;
  const s = parseFloat(m[2]) / 100;
  const l = parseFloat(m[3]) / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const mm = l - c / 2;
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return '#' + [r, g, b].map(v => Math.round((v + mm) * 255).toString(16).padStart(2, '0')).join('');
}

/** WCAG relative luminance of "#rrggbb". */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(v => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two "#rrggbb" colours (1..21). */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * Black or white, whichever contrasts more with `hex`. The better of the two
 * is always >= 4.58:1, so primary buttons stay above the 4.5:1 AA bar.
 */
export function foregroundFor(hex: string): 'black' | 'white' {
  const L = relativeLuminance(hex);
  return (L + 0.05) / 0.05 >= 1.05 / (L + 0.05) ? 'black' : 'white';
}

/** The foreground as an HSL triplet for `--primary-foreground`. */
export function foregroundHslFor(hex: string): string {
  return foregroundFor(hex) === 'black' ? '0 0% 0%' : '0 0% 100%';
}
