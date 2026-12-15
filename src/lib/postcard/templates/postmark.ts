import { makeRng } from '../prng';
import { clipText } from '../labels';
import { FONT_SERIF } from '../shared';
import type { PostcardDeps } from '../types';

const INK = '#26314a';

function arcText(g: CanvasRenderingContext2D, text: string, radius: number, centre: number, span: number) {
  const chars = Array.from(text);
  const step = chars.length > 1 ? span / (chars.length - 1) : 0;
  chars.forEach((ch, i) => {
    const a = centre - span / 2 + i * step;
    g.save();
    g.rotate(a);
    g.translate(0, -radius);
    g.fillText(ch, 0, 0);
    g.restore();
  });
}

/**
 * The round postmark: double ring, the place curved over the top, the date in
 * the middle. Blue-black and worn: random ink gaps are knocked out of it. The
 * same look as the Recap's postmark, drawn on a canvas.
 */
export function drawPostmark(
  ctx: CanvasRenderingContext2D,
  deps: PostcardDeps,
  at: { cx: number; cy: number; r: number },
  info: { place?: string; dateText: string },
  seed: number,
) {
  const rng = makeRng(seed ^ 0x2545f491);
  const pad = 14;
  const size = Math.ceil(at.r * 2 + pad * 2);
  const off = deps.createCanvas(size, size);
  const g = off.getContext('2d');
  if (!g) return;
  const r = at.r;
  g.translate(size / 2, size / 2);
  g.strokeStyle = INK;
  g.fillStyle = INK;
  g.lineWidth = 5;
  g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 2.4;
  g.beginPath(); g.arc(0, 0, r * 0.87, 0, Math.PI * 2); g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const place = info.place ? clipText(info.place, 16) : '';
  if (place) {
    g.font = `600 ${Math.round(r * 0.2)}px ${FONT_SERIF}`;
    arcText(g, place, r * 0.66, 0, Math.min(Math.PI * 1.15, 0.2 * Array.from(place).length));
  }
  g.font = `${Math.round(r * 0.25)}px ${FONT_SERIF}`;
  g.fillText(info.dateText, 0, place ? r * 0.3 : 0, r * 1.3);

  // Wear: knock small gaps and a few scratches out of the ink.
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 70; i++) {
    const a = rng() * Math.PI * 2;
    const d = Math.sqrt(rng()) * r * 1.02;
    g.globalAlpha = 0.35 + rng() * 0.6;
    g.beginPath();
    g.arc(Math.cos(a) * d, Math.sin(a) * d, 1.5 + rng() * 5.5, 0, Math.PI * 2);
    g.fill();
  }
  g.lineWidth = 1.6;
  for (let i = 0; i < 5; i++) {
    const x = (rng() - 0.5) * r * 1.6;
    const y = (rng() - 0.5) * r * 1.6;
    g.globalAlpha = 0.7;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rng() - 0.5) * 50, y + (rng() - 0.5) * 18); g.stroke();
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';

  ctx.save();
  ctx.translate(at.cx, at.cy);
  ctx.rotate(-0.2 + (rng() - 0.5) * 0.08);
  ctx.globalAlpha = 0.72;
  ctx.drawImage(off as unknown as CanvasImageSource, -size / 2, -size / 2);
  ctx.restore();
}
