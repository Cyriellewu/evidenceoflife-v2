// A synthetic keepsake for the public demo: a coffee cup drawn here, already
// cut out (transparent background) with a white die-cut edge, like the WebP the
// cut-out step produces. Not a real photo.

const shapes = (fill: string, stroke: string, strokeWidth: number) => `
<g fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-linecap="round">
  <ellipse cx="124" cy="208" rx="84" ry="15"/>
  <path d="M176 108 H198 Q222 108 222 138 Q222 168 194 168 H172"/>
  <path d="M58 98 H178 V150 Q178 204 118 204 Q58 204 58 150 Z"/>
</g>`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240">
${shapes('#ffffff', '#ffffff', 20)}
<ellipse cx="124" cy="208" rx="84" ry="15" fill="#d9cdb4" stroke="#3b2f2f" stroke-width="3"/>
<path d="M176 108 H198 Q222 108 222 138 Q222 168 194 168 H172" fill="none" stroke="#3b2f2f" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M176 108 H198 Q222 108 222 138 Q222 168 194 168 H172" fill="none" stroke="#e8ddc7" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M58 98 H178 V150 Q178 204 118 204 Q58 204 58 150 Z" fill="#e8ddc7" stroke="#3b2f2f" stroke-width="3" stroke-linejoin="round"/>
<path d="M58 128 H178 V150 Q178 156 176 162 H60 Q58 156 58 150 Z" fill="#c4552d"/>
<path d="M58 98 H178 V150 Q178 204 118 204 Q58 204 58 150 Z" fill="none" stroke="#3b2f2f" stroke-width="3" stroke-linejoin="round"/>
<ellipse cx="118" cy="98" rx="60" ry="9" fill="#6b4a35" stroke="#3b2f2f" stroke-width="3"/>
<path d="M96 70 Q88 56 98 44 M122 70 Q114 54 124 40" fill="none" stroke="#3b2f2f" stroke-width="3" stroke-linecap="round" opacity=".55"/>
</svg>`;

export const DEMO_KEEPSAKE_IMAGE = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
