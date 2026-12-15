import { footerLine } from '../labels';
import type { PostcardLayout, Rect } from '../layout';
import { extractPalette, paperTint, type Rgb } from '../palette';
import { pickSwatches } from '../swatches';
import { hashSeed, makeRng } from '../prng';
import { drawContain, drawCover, fitText, readPixels, rgba } from '../shared';
import { tornEdgePoints, tornFibres, type Pt } from '../tornEdge';
import type { PostcardDeps, PostcardInput, PostcardTemplate } from '../types';
import { drawPostmark } from './postmark';

/** Card colours (canvas pixels cannot read CSS tokens; kept in one place). */
const PAPER = { r: 244, g: 237, b: 223 };
const PAPER_RIM = { r: 250, g: 246, b: 236 };
const INK = { r: 52, g: 46, b: 40 };

function polyPath(ctx: CanvasRenderingContext2D, edge: Pt[], topY: number) {
  ctx.beginPath();
  ctx.moveTo(edge[0].x, topY);
  for (const p of edge) ctx.lineTo(p.x, p.y);
  ctx.lineTo(edge[edge.length - 1].x, topY);
  ctx.closePath();
}

function drawPaper(ctx: CanvasRenderingContext2D, l: PostcardLayout, seed: number) {
  const g = ctx.createLinearGradient(0, l.tearY, 0, l.height);
  g.addColorStop(0, rgba(PAPER));
  g.addColorStop(1, rgba({ r: 238, g: 229, b: 211 }));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, l.width, l.height);
  // Paper grain: tiny warm and cool specks.
  const rng = makeRng(seed ^ 0x1234567);
  for (let i = 0; i < 9000; i++) {
    const dark = rng() < 0.6;
    ctx.fillStyle = dark ? `rgba(90,70,45,${0.025 + rng() * 0.05})` : `rgba(255,252,244,${0.25 + rng() * 0.3})`;
    ctx.fillRect(rng() * l.width, l.tearY + rng() * (l.height - l.tearY), 1 + rng() * 1.6, 1 + rng() * 1.6);
  }
  // A few long soft fibres in the paper itself.
  ctx.lineWidth = 1;
  for (let i = 0; i < 70; i++) {
    const x = rng() * l.width, y = l.tearY + rng() * (l.height - l.tearY), a = rng() * Math.PI;
    ctx.strokeStyle = `rgba(120,100,70,${0.05 + rng() * 0.05})`;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * (8 + rng() * 18), y + Math.sin(a) * (8 + rng() * 18)); ctx.stroke();
  }
}

function drawPhotoWithTear(ctx: CanvasRenderingContext2D, l: PostcardLayout, input: PostcardInput, deps: PostcardDeps, seed: number, pal: Rgb[]) {
  const edge = tornEdgePoints(seed, l.width, l.tearY, 18);
  const rimEdge = tornEdgePoints(seed ^ 0x77, l.width, l.tearY + 9, 14, 6).map((p, i) => ({ x: p.x, y: Math.max(p.y, (edge[Math.min(i, edge.length - 1)]?.y ?? p.y) + 2) }));

  // The paper's exposed torn layer: a lighter band under the photo edge.
  ctx.fillStyle = rgba(PAPER_RIM);
  polyPath(ctx, rimEdge, 0);
  ctx.fill();
  ctx.strokeStyle = 'rgba(110,90,60,0.12)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  rimEdge.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.stroke();

  // The photo, clipped to the tear.
  ctx.save();
  polyPath(ctx, edge, 0);
  ctx.clip();
  const area: Rect = l.photo;
  if (input.isCutout) {
    // Only the cut-out is kept for a keepsake: set it on a soft tint of its own colours.
    ctx.fillStyle = rgba(paperTint(pal));
    ctx.fillRect(area.x, area.y, area.w, area.h);
    const box: Rect = { x: area.w * 0.14, y: area.h * 0.1, w: area.w * 0.72, h: l.tearY * 0.8 };
    drawContain(ctx, input.photo, box);
  } else {
    drawCover(ctx, input.photo, area);
    // The gentlest warm grade: a faint multiply wash.
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = 'rgba(255,238,214,0.35)';
    ctx.fillRect(area.x, area.y, area.w, area.h);
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.restore();

  // Paper fibres lifting off the tear.
  for (const f of tornFibres(seed, rimEdge)) {
    ctx.strokeStyle = `rgba(252,248,238,${f.alpha})`;
    ctx.lineWidth = f.width;
    ctx.beginPath(); ctx.moveTo(f.x1, f.y1); ctx.lineTo(f.x2, f.y2); ctx.stroke();
  }
  for (const f of tornFibres(seed ^ 0x55, edge, 60)) {
    ctx.strokeStyle = `rgba(250,246,236,${f.alpha})`;
    ctx.lineWidth = f.width;
    ctx.beginPath(); ctx.moveTo(f.x1, f.y1); ctx.lineTo(f.x1 + (f.x2 - f.x1) * 0.6, f.y1 + (f.y2 - f.y1) * 0.5); ctx.stroke();
  }
}

function drawLabels(ctx: CanvasRenderingContext2D, l: PostcardLayout, input: PostcardInput) {
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = l.title.align;
  const title = input.title?.trim();
  if (title) {
    ctx.fillStyle = rgba(INK, 0.92);
    fitText(ctx, title, l.title.size, l.title.maxWidth);
    ctx.fillText(title, l.title.x, l.title.baselineY, l.title.maxWidth);
  }
  ctx.textAlign = 'left';
  const foot = footerLine(input.lang, input.dateText, input.place);
  ctx.fillStyle = rgba(INK, 0.6);
  fitText(ctx, foot, l.footer.size, l.footer.maxWidth);
  ctx.fillText(foot, l.footer.x, l.footer.baselineY, l.footer.maxWidth);
}

/**
 * Three paper paint chips in a row: a flat colour with a thin off-white border,
 * like a sample card. Each has a seeded tilt of up to 2 degrees and a very soft
 * shadow. No text on them.
 */
function drawSwatches(ctx: CanvasRenderingContext2D, l: PostcardLayout, input: PostcardInput, deps: PostcardDeps, seed: number) {
  // 192 px wide: a small sun must survive the downsample to be found as the accent.
  const px = readPixels(deps, input.photo, 192, Math.max(8, Math.round((192 * input.photo.height) / Math.max(1, input.photo.width))), 'contain');
  if (!px) return;
  const colours = pickSwatches(px);
  const rng = makeRng(seed ^ 0x7f4a7c15);
  const gap = Math.round(l.width * 0.03);
  const rowW = Math.round(l.width * 0.58);
  const w = Math.round((rowW - gap * 2) / 3);
  const h = Math.round((w * 5) / 4);
  const border = Math.round(w * 0.055);
  const cy = l.illustration.y + l.illustration.h / 2;
  const x0 = (l.width - rowW) / 2;
  colours.forEach((c, i) => {
    const tilt = ((rng() * 2 - 1) * 2 * Math.PI) / 180;
    ctx.save();
    ctx.translate(x0 + i * (w + gap) + w / 2, cy + (rng() - 0.5) * 8);
    ctx.rotate(tilt);
    ctx.shadowColor = 'rgba(70,52,30,0.22)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = rgba(PAPER_RIM);
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = rgba(c);
    ctx.fillRect(-w / 2 + border, -h / 2 + border, w - border * 2, h - border * 2);
    ctx.restore();
  });
}

/** The hand-journal look: torn photo edge, typewriter label, three paint chips, worn postmark. */
export const paperRisoTemplate: PostcardTemplate = {
  id: 'paper-riso',
  draw(ctx, layout, input, deps) {
    const seed = hashSeed(input.id);
    drawPaper(ctx, layout, seed);
    const pal = input.isCutout ? extractPalette(readPixels(deps, input.photo, 64, 64, 'contain') ?? { data: [], width: 0, height: 0 }) : [];
    drawPhotoWithTear(ctx, layout, input, deps, seed, pal.length ? pal : [PAPER, INK]);
    drawLabels(ctx, layout, input);
    if (!input.isCutout) drawSwatches(ctx, layout, input, deps, seed);
    drawPostmark(ctx, deps, layout.postmark, { year: input.year }, seed);
  },
};

