// Rounded photo thumbnail with a pointed corner, shared by the city map and the Day route map.

export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function photoMarkerHtml(photo: string, color: string, isSelected: boolean, name: string): string {
  const size = isSelected ? 52 : 42;
  const ring = isSelected ? 3 : 2;
  const shadow = isSelected ? '0 10px 24px rgba(35, 25, 20, 0.24)' : '0 8px 18px rgba(35, 25, 20, 0.16)';
  const frameColor = isSelected ? color : 'rgba(214, 190, 172, 0.92)';
  const frameBg = isSelected ? 'rgba(241, 226, 215, 0.92)' : 'rgba(56, 43, 36, 0.92)';

  return `<div style="width:${size}px;height:${size}px;position:relative;filter:drop-shadow(${shadow});">
    <div style="position:absolute;inset:0;border-radius:14px;overflow:hidden;border:${ring}px solid ${frameColor};background:${frameBg};">
      <img src="${escapeHtml(photo)}" alt="${escapeHtml(name)}" style="width:100%;height:100%;object-fit:cover;display:block;" />
    </div>
    <div style="position:absolute;left:50%;bottom:-7px;width:12px;height:12px;background:${frameBg};border-right:${ring}px solid ${frameColor};border-bottom:${ring}px solid ${frameColor};transform:translateX(-50%) rotate(45deg);border-bottom-right-radius:3px;"></div>
  </div>`;
}
