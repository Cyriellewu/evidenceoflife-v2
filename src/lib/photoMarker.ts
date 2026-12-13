// Photo thumbnail in a hand-drawn doodle frame with a sketchy pointer tail, shared by the city map and the Day route map.

export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Warm-gold accent (the globe pin token) for map dots, badges and route lines. */
export const MAP_PIN_COLOR = 'hsl(var(--globe-pin))';
/** Neutral warm-white paper for photo frames; follows the --map-frame token. */
export const MAP_FRAME_COLOR = 'hsl(var(--map-frame))';

export function photoMarkerHtml(photo: string, color: string, isSelected: boolean, name: string): string {
  const size = isSelected ? 52 : 42;
  const stroke = isSelected ? 2.6 : 2;
  const shadow = isSelected ? '0 8px 18px rgba(35, 25, 20, 0.24)' : '0 6px 14px rgba(35, 25, 20, 0.16)';
  const safeColor = escapeHtml(color);
  // Hand-drawn language (see DoodleCircle): an imperfect, overshooting frame loop
  // around the photo and a wobbly open pointer tail, in neutral paper, with a
  // small accent dot at the tip. Selecting a marker turns its frame to the accent.
  const frameColor = isSelected ? safeColor : MAP_FRAME_COLOR;
  const frame = 'M9 5 C30 2 70 4 91 6 C97 25 95 70 93 93 C70 97 30 95 7 94 C3 70 5 28 6 8 C6 6 8 4 14 4';
  const tail = 'M-1 0 C2 4 4 8 6 11 C8 8 10 4 13 0';

  return `<div data-doodle-marker style="width:${size}px;height:${size}px;position:relative;filter:drop-shadow(${shadow});">
    <div style="position:absolute;inset:3px;border-radius:38% 42% 40% 44% / 44% 38% 44% 40%;overflow:hidden;background:hsl(var(--map-frame) / 0.9);">
      <img src="${escapeHtml(photo)}" alt="${escapeHtml(name)}" style="width:100%;height:100%;object-fit:cover;display:block;" />
    </div>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" style="position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;">
      <path d="${frame}" fill="none" stroke="${frameColor}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
    </svg>
    <svg viewBox="0 0 12 12" aria-hidden="true" style="position:absolute;left:50%;bottom:-9px;width:12px;height:12px;margin-left:-6px;overflow:visible;pointer-events:none;">
      <path d="${tail}" fill="none" stroke="${frameColor}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" transform="translate(-0.5 -1)" />
      <circle data-marker-dot cx="6" cy="11.5" r="2.4" fill="${safeColor}" stroke="${MAP_FRAME_COLOR}" stroke-width="1" />
    </svg>
  </div>`;
}
