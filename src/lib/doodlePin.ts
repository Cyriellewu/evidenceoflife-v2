/**
 * Hand-drawn map pin used for every place / city mark on the maps, in the same
 * marker-pen style as DoodleCircle (wobbly stroke that overshoots where it
 * closes). Returned as plain SVG text so Leaflet divIcons and MapLibre images
 * (map.addImage) can both use it.
 */

export const DOODLE_PIN_VIEWBOX = { w: 24, h: 30 } as const;

/** Outline + inner loop; two variants so neighbours never look stamped. */
export const DOODLE_PIN_PATHS = [
  {
    body: 'M5 12 C4 5 10 1.5 14 2 C20 2.5 23 8 20 14 C18 18 14 23 12 28 C10 23 6 19 4.5 13.5 C4.3 11 5 9 6.5 7',
    eye: 'M9.5 11 C9 8.5 12 7.5 13.5 8.5 C15.5 9.5 15 12.5 13 13 C11 13.5 9.2 12.5 9.6 10.5',
  },
  {
    body: 'M4.5 11 C4 5.5 9 2 13 2 C19 1.8 23 7 20.5 13 C18.5 18 13.5 22 12 28.5 C10.5 23 5.5 19 4.6 13 C4.4 11 5 9.5 6 8',
    eye: 'M9 10.5 C9.2 8 12 7 13.8 8.2 C15.6 9.6 14.8 12.8 12.6 13.2 C10.6 13.5 8.8 12.4 9.4 10.2',
  },
] as const;

export interface DoodlePinOptions {
  color: string;
  /** Rendered width in px; height follows the viewBox. */
  width?: number;
  variant?: number;
  /** Selected pins draw a soft ring under the tip. */
  selected?: boolean;
  /** Solid fill with a thin outline (globe pins); default is the soft wash. */
  outline?: string;
}

export function doodlePinSize(width = 22): { width: number; height: number } {
  return { width, height: Math.round((width * DOODLE_PIN_VIEWBOX.h) / DOODLE_PIN_VIEWBOX.w) };
}

export function doodlePinSvg({ color, width = 22, variant = 0, selected = false, outline }: DoodlePinOptions): string {
  const { height } = doodlePinSize(width);
  const p = DOODLE_PIN_PATHS[((variant % DOODLE_PIN_PATHS.length) + DOODLE_PIN_PATHS.length) % DOODLE_PIN_PATHS.length];
  const ring = selected ? `<ellipse cx="12" cy="28.4" rx="7.5" ry="1.8" fill="none" stroke="${color}" stroke-width="1.4" stroke-linecap="round" opacity="0.7"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" data-doodle-pin="true" width="${width}" height="${height}" viewBox="0 0 ${DOODLE_PIN_VIEWBOX.w} ${DOODLE_PIN_VIEWBOX.h}" fill="none" style="overflow:visible">`
    + (outline
      ? `<path d="${p.body}" fill="${color}" stroke="${outline}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" data-pin-outline="true"/>`
        + `<path d="${p.body}" fill="${color}" stroke="${color}" stroke-width="1" stroke-linejoin="round"/>`
      : `<path d="${p.body}" fill="${color}" fill-opacity="0.28" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`)
    + `<path d="${p.eye}" stroke="${outline ? outline : color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
    + ring
    + `</svg>`;
}

/** Leaflet divIcon options for a doodle pin (tip anchored on the point). */
export function doodlePinIconOptions(opts: DoodlePinOptions) {
  const width = opts.width ?? 22;
  const { height } = doodlePinSize(width);
  return {
    className: 'map-dot-icon map-doodle-pin',
    html: doodlePinSvg({ ...opts, width }),
    iconSize: [width, height] as [number, number],
    iconAnchor: [width / 2, height - 1] as [number, number],
  };
}

/** Rasterise a pin for `map.addImage` (rendered 2x for retina; pass pixelRatio 2). */
export function doodlePinImage(opts: DoodlePinOptions): Promise<HTMLImageElement> {
  const width = (opts.width ?? 32) * 2;
  const svg = doodlePinSvg({ ...opts, width });
  return new Promise((resolve, reject) => {
    const img = new Image(width, doodlePinSize(width).height);
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('doodle pin failed to render'));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}
