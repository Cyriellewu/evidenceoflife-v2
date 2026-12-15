import { makeRng } from '../prng';
import { FONT_SERIF } from '../shared';
import type { PostcardDeps } from '../types';

const INK = '#26314a';

/**
 * The round postmark: a double ring, a few wavy cancellation lines and the year
 * (the place and date are in the footer, so they are not repeated here).
 * Blue-black and worn: random ink gaps are knocked out of it.
 */
export function drawPostmark(
  ctx: CanvasRenderingContext2D,
  deps: PostcardDeps,
  at: { cx: number; cy: number; r: number },
  info: { year?: string },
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
  // Wavy cancellation lines, clipped to the inner ring, the year on the middle line.
  g.save();
  g.beginPath(); g.arc(0, 0, r * 0.85, 0, Math.PI * 2); g.clip();
  g.lineWidth = 3;
  const lines = info.year ? [-0.52, -0.3, 0.3, 0.52] : [-0.5, -0.25, 0, 0.25, 0.5];
  const phase = rng() * Math.PI * 2;
  for (const f of lines) {
    g.beginPath();
    for (let x = -r; x <= r; x += 6) {
      const y = f * r + Math.sin((x / r) * 5.2 + phase + f * 3) * r * 0.045;
      if (x === -r) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
  }
  g.restore();
  if (info.year) {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `600 ${Math.round(r * 0.3)}px ${FONT_SERIF}`;
    g.fillText(info.year, 0, 0, r * 1.3);
  }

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
