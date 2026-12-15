/** Hand-drawn paper plane for the globe journey (nose points up; rotate with icon-rotate). */
export const DOODLE_PLANE_VIEWBOX = { w: 24, h: 24 } as const;

const BODY = 'M12 1.6 C13 5 16.5 11 22 16.5 C18 16 15 16.4 12.6 17.6 L12 22.4 L11.4 17.6 C9 16.4 6 16 2 16.5 C7.5 11 11 5 12 1.6';
const FOLD = 'M12 3.5 L12 17';

export function doodlePlaneSvg({ color, outline, width = 28 }: { color: string; outline: string; width?: number }): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" data-doodle-plane="true" width="${width}" height="${width}" viewBox="0 0 24 24" fill="none">`
    + `<path d="${BODY}" fill="${color}" stroke="${outline}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
    + `<path d="${BODY}" fill="${color}" stroke="${color}" stroke-width="1" stroke-linejoin="round"/>`
    + `<path d="${FOLD}" stroke="${outline}" stroke-width="1.3" stroke-linecap="round"/>`
    + `</svg>`;
}

/** Rasterise for `map.addImage` (rendered 2x; pass pixelRatio 2). */
export function doodlePlaneImage(opts: { color: string; outline: string; width?: number }): Promise<HTMLImageElement> {
  const width = (opts.width ?? 28) * 2;
  const svg = doodlePlaneSvg({ ...opts, width });
  return new Promise((resolve, reject) => {
    const img = new Image(width, width);
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('doodle plane failed to render'));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}
