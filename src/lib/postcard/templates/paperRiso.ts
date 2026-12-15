import { footerLine } from '../labels';
import type { PostcardLayout, Rect } from '../layout';
import { extractBands, findAccent } from '../bands';
import { extractPalette, paperTint, type Rgb } from '../palette';
import { hashSeed, makeRng } from '../prng';
import { FONT_TYPEWRITER, drawContain, drawCover, readPixels, rgba } from '../shared';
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

function fitText(ctx: CanvasRenderingContext2D, text: string, size: number, maxWidth: number, weight = ''): number {
  let s = size;
  ctx.font = `${weight}${s}px ${FONT_TYPEWRITER}`;
  while (s > size * 0.6 && ctx.measureText(text).width > maxWidth) {
    s -= 1;
    ctx.font = `${weight}${s}px ${FONT_TYPEWRITER}`;
  }
  return s;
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

/** A small soft-edged shape: a superellipse with a slow, seeded wobble. Smooth, no speckle. */
function softShapePath(ctx: CanvasRenderingContext2D, box: Rect, seed: number, dx = 0, dy = 0) {
  const rng = makeRng(seed ^ 0x3c6ef372);
  const waves = Array.from({ length: 4 }, (_, i) => ({ a: (rng() - 0.5) * 0.05, p: rng() * Math.PI * 2, f: i + 2 }));
  ctx.beginPath();
  const n = 96;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2;
    const wob = 1 + waves.reduce((s, w) => s + w.a * Math.sin(w.f * t + w.p), 0);
    const ex = 2.6;
    const c = Math.cos(t), s2 = Math.sin(t);
    const x = box.x + box.w / 2 + dx + Math.sign(c) * Math.abs(c) ** (2 / ex) * (box.w / 2) * wob;
    const y = box.y + box.h / 2 + dy + Math.sign(s2) * Math.abs(s2) ** (2 / ex) * (box.h / 2) * wob;
    if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  }
  ctx.closePath();
}

/**
 * A calm abstract riso print of the photo's structure: a few flat horizontal
 * bands in the photo's muted colours inside a soft-edged shape, one small dot of
 * the photo's most colourful spot, fine grain and a slightly misregistered dark layer.
 */
function drawIllustration(ctx: CanvasRenderingContext2D, l: PostcardLayout, input: PostcardInput, deps: PostcardDeps, seed: number) {
  const box = l.illustration;
  const px = readPixels(deps, input.photo, 64, Math.max(8, Math.round((64 * box.h) / box.w)), 'cover');
  if (!px) return;
  const palette = extractPalette(px, 4);
  const bands = extractBands(px, palette);
  const accent = findAccent(px);
  const rng = makeRng(seed ^ 0x7f4a7c15);
  const wob = bands.map(() => ({ a: 2 + rng() * 3, p: rng() * 6.28 }));

  const paintBands = (dx: number, dy: number, only: number | null) => {
    softShapePath(ctx, box, seed, dx, dy);
    ctx.save();
    ctx.clip();
    bands.forEach((b, i) => {
      if (only !== null && b.colour !== only) return;
      const y0 = box.y + dy + b.from * box.h - (i ? 0 : 40);
      const y1 = box.y + dy + b.to * box.h + (i === bands.length - 1 ? 40 : 14);
      ctx.fillStyle = rgba(palette[b.colour]);
      ctx.beginPath();
      for (let x = box.x - 4; x <= box.x + box.w + 4; x += 8) {
        const y = y0 + Math.sin((x / box.w) * 7 + wob[i].p) * wob[i].a;
        if (x === box.x - 4) ctx.moveTo(x + dx, y); else ctx.lineTo(x + dx, y);
      }
      ctx.lineTo(box.x + box.w + 4 + dx, y1);
      ctx.lineTo(box.x - 4 + dx, y1);
      ctx.closePath();
      ctx.fill();
    });
    ctx.restore();
  };

  ctx.save();
  ctx.globalAlpha = 0.94;
  paintBands(0, 0, null);
  // The dark ink plate lands a hair off: a second, multiplied pass of the darkest colour.
  ctx.globalAlpha = 0.55;
  ctx.globalCompositeOperation = 'multiply';
  paintBands(2, 1.5, 0);
  ctx.restore();

  // Fine grain inside the shape.
  softShapePath(ctx, box, seed);
  ctx.save();
  ctx.clip();
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = rng() < 0.5 ? 'rgba(255,250,238,0.22)' : 'rgba(50,40,30,0.12)';
    ctx.fillRect(box.x + rng() * box.w, box.y + rng() * box.h, 1.4, 1.4);
  }
  ctx.restore();

  if (accent) {
    const r = box.w * 0.045;
    const ax = box.x + Math.min(0.85, Math.max(0.15, accent.x)) * box.w;
    const ay = box.y + Math.min(0.8, Math.max(0.2, accent.y)) * box.h;
    ctx.save();
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = rgba(accent.colour);
    ctx.beginPath(); ctx.arc(ax + 1.5, ay + 1, r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

/** The hand-journal look: torn photo edge, typewriter label, riso print, worn postmark. */
export const paperRisoTemplate: PostcardTemplate = {
  id: 'paper-riso',
  draw(ctx, layout, input, deps) {
    const seed = hashSeed(input.id);
    drawPaper(ctx, layout, seed);
    const pal = input.isCutout ? extractPalette(readPixels(deps, input.photo, 64, 64, 'contain') ?? { data: [], width: 0, height: 0 }) : [];
    drawPhotoWithTear(ctx, layout, input, deps, seed, pal.length ? pal : [PAPER, INK]);
    drawLabels(ctx, layout, input);
    if (!input.isCutout) drawIllustration(ctx, layout, input, deps, seed);
    drawPostmark(ctx, deps, layout.postmark, { year: input.year }, seed);
  },
};

