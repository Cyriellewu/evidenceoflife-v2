import { footerLine } from '../labels';
import { alphaBounds, buildBadge, dropSmallComponents, enamelColours, linenColour } from '../enamel';
import type { PostcardLayout } from '../layout';
import { extractPalette, type Rgb } from '../palette';
import { hashSeed, makeRng } from '../prng';
import { fitText, readPixels, rgba } from '../shared';
import type { PostcardDeps, PostcardImage, PostcardInput, PostcardTemplate } from '../types';
import type { PixelData } from '../palette';

const CREAM = { r: 238, g: 229, b: 211 };
const FALLBACK_PALETTE: Rgb[] = [{ r: 90, g: 84, b: 76 }, { r: 150, g: 140, b: 126 }];

/**
 * The cut-out trimmed to its opaque bounds and scaled to fit maxW x maxH, so the
 * badge fills its space even when the sticker image has a wide transparent margin.
 */
function readCutout(deps: PostcardDeps, img: PostcardImage, maxW: number, maxH: number): PixelData | null {
  // A low alpha cut-off, so hair-thin strokes (steam, a handle) still count.
  const probe = deps.createCanvas(64, 64).getContext('2d');
  if (!probe) return null;
  probe.drawImage(img.source, 0, 0, 64, 64);
  const d = probe.getImageData(0, 0, 64, 64);
  const b = alphaBounds({ data: d.data, width: 64, height: 64 }, 16) ?? { x0: 0, y0: 0, x1: 1, y1: 1 };
  const sx = b.x0 * img.width, sy = b.y0 * img.height;
  const sw = Math.max(1, (b.x1 - b.x0) * img.width), sh = Math.max(1, (b.y1 - b.y0) * img.height);
  const scale = Math.min(maxW / sw, maxH / sh);
  const w = Math.max(1, Math.round(sw * scale)), h = Math.max(1, Math.round(sh * scale));
  const c = deps.createCanvas(w, h).getContext('2d');
  if (!c) return null;
  c.drawImage(img.source, sx, sy, sw, sh, 0, 0, w, h);
  const out = c.getImageData(0, 0, w, h);
  return { data: out.data, width: w, height: h };
}

/** Dark linen: a flat base and a fine, low-contrast woven cross-hatch. Seeded. */
function drawLinen(ctx: CanvasRenderingContext2D, l: PostcardLayout, base: Rgb, seed: number) {
  const top = l.tearY;
  ctx.fillStyle = rgba(base);
  ctx.fillRect(0, top, l.width, l.height - top);
  const rng = makeRng(seed ^ 0x11e4);
  ctx.lineWidth = 1;
  const pitch = 3;
  const thread = (horizontal: boolean) => {
    const lines = horizontal ? Math.ceil((l.height - top) / pitch) : Math.ceil(l.width / pitch);
    for (let n = 0; n < lines; n++) {
      const light = rng() < 0.5;
      ctx.strokeStyle = light ? `rgba(255,248,232,${0.015 + rng() * 0.03})` : `rgba(0,0,0,${0.05 + rng() * 0.07})`;
      const fixed = horizontal ? top + n * pitch + 0.5 : n * pitch + 0.5;
      const len = horizontal ? l.width : l.height - top;
      // A thread with a few small breaks (slubs), so it never reads as a ruled grid.
      let at = 0;
      ctx.beginPath();
      while (at < len) {
        const seg = 18 + rng() * 90;
        const end = Math.min(len, at + seg);
        if (horizontal) { ctx.moveTo(at, fixed); ctx.lineTo(end, fixed); } else { ctx.moveTo(fixed, top + at); ctx.lineTo(fixed, top + end); }
        at = end + rng() * 5;
      }
      ctx.stroke();
    }
  };
  thread(true);
  thread(false);
  for (let i = 0; i < 2200; i++) {
    ctx.fillStyle = rng() < 0.5 ? 'rgba(255,248,232,0.04)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(rng() * l.width, top + rng() * (l.height - top), 1 + rng() * 1.5, 1 + rng() * 1.5);
  }
}

function readCutoutPalette(deps: PostcardDeps, img: PostcardImage): Rgb[] {
  const px = readPixels(deps, img, 64, 64, 'contain');
  return px ? extractPalette(px) : FALLBACK_PALETTE;
}

/**
 * The enamel badge: the keepsake's cut-out as a small enamel pin on dark linen
 * that fills the whole card (a keepsake has no original photo): three to five
 * flat palette colours, a muted gold rim with a fake bevel and a soft drop
 * shadow, then the title and the place and date line. Needs a cut-out; the
 * sheet never offers it for a plain photo.
 */
export const enamelBadgeTemplate: PostcardTemplate = {
  id: 'enamel-badge',
  photoFraction: 0,
  draw(ctx, layout, input, deps: PostcardDeps) {
    const seed = hashSeed(input.id);
    const whole = readCutoutPalette(deps, input.photo);
    drawLinen(ctx, layout, linenColour(whole), seed);

    // The badge: about 62% of the card width, a little above the middle.
    const bw = Math.round(layout.width * 0.62);
    const bh = Math.round(layout.height * 0.5);
    const rim = Math.max(3, Math.round(bw * 0.035));
    const pad = rim + 2;
    const inner = readCutout(deps, input.photo, bw - pad * 2, bh - pad * 2);
    if (inner) {
      const cleaned = dropSmallComponents(inner);
      const badge = buildBadge(cleaned, enamelColours(extractPalette(cleaned)), rim);
      const c = deps.createCanvas(badge.width, badge.height);
      const g = c.getContext('2d');
      if (g) {
        const px = g.createImageData(badge.width, badge.height);
        px.data.set(badge.data);
        g.putImageData(px, 0, 0);
        const x = Math.round((layout.width - badge.width) / 2);
        const y = Math.round(layout.height * 0.46 - badge.height / 2);
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.5)';
        ctx.shadowBlur = Math.round(layout.width * 0.02);
        ctx.shadowOffsetX = Math.round(layout.width * 0.004);
        ctx.shadowOffsetY = Math.round(layout.width * 0.009);
        ctx.drawImage(c as unknown as CanvasImageSource, x, y);
        ctx.restore();
      }
    }

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'center';
    const mid = layout.width / 2;
    const maxW = layout.width - Math.round(layout.width * 0.16);
    const footY = layout.height - Math.round(layout.height * 0.035);
    const title = input.title?.trim();
    if (title) {
      const size = Math.round(layout.width * 0.032);
      ctx.fillStyle = rgba(CREAM, 0.92);
      fitText(ctx, title, size, maxW);
      ctx.fillText(title, mid, footY - Math.round(layout.height * 0.05), maxW);
    }
    const foot = footerLine(input.lang, input.dateText, input.place);
    ctx.fillStyle = rgba(CREAM, 0.58);
    fitText(ctx, foot, layout.footer.size, maxW);
    ctx.fillText(foot, mid, footY, maxW);
    ctx.textAlign = 'left';
  },
};
