import { describe, expect, it, vi } from 'vitest';
import { computeLayout, coverCrop, POSTCARD_H, POSTCARD_W } from '@/lib/postcard/layout';
import { tornEdgePoints, tornFibres } from '@/lib/postcard/tornEdge';
import { hashSeed } from '@/lib/postcard/prng';
import { extractPalette, rgbToHsl, luma } from '@/lib/postcard/palette';
import { layerPixels, posterize } from '@/lib/postcard/posterize';
import { footerLine } from '@/lib/postcard/labels';
import { renderPostcard } from '@/lib/postcard/render';
import { postcardTextFor } from '@/lib/postcard/input';
import type { PostcardInput } from '@/lib/postcard/types';

/** A synthetic RGBA image: left half teal, right half saturated orange, a dark stripe. */
function synthetic(w = 40, h = 30) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const c = y > h - 6 ? [30, 40, 50] : x < w / 2 ? [20, 170, 190] : [250, 110, 20];
      data.set([...c, 255], o);
    }
  return { data, width: w, height: h };
}

describe('postcard layout', () => {
  it('is an exact 3:4 card with the photo at about 55% of the height', () => {
    const l = computeLayout();
    expect(l.width * 4).toBe(l.height * 3);
    expect(POSTCARD_W / POSTCARD_H).toBe(0.75);
    expect(l.tearY / l.height).toBeGreaterThan(0.53);
    expect(l.tearY / l.height).toBeLessThan(0.57);
    expect(l.photo.y).toBe(0);
  });

  it('puts the postmark astride the seam on the right, and the print in the lower half with space around it', () => {
    const l = computeLayout();
    expect(l.postmark.cx).toBeGreaterThan(l.width / 2);
    expect(l.postmark.cy - l.postmark.r).toBeLessThan(l.tearY);
    expect(l.postmark.cy + l.postmark.r).toBeGreaterThan(l.tearY);
    const lower = l.height - l.tearY;
    expect(l.illustration.h / lower).toBeGreaterThan(0.4);
    expect(l.illustration.h / lower).toBeLessThan(0.6);
    expect(l.illustration.w).toBeLessThan(l.width * 0.5);
    expect(l.illustration.y).toBeGreaterThan(l.tearY);
    expect(l.illustration.y + l.illustration.h).toBeLessThan(l.footer.baselineY);
    expect(l.title.x + l.title.maxWidth).toBeLessThan(l.postmark.cx - l.postmark.r);
  });

  it('cover-crops without distortion', () => {
    const r = coverCrop(400, 200, 100, 100);
    expect(r.w / r.h).toBeCloseTo(1);
    expect(r.h).toBe(200);
  });
});

describe('torn edge', () => {
  it('is the same for the same moment id and different for another', () => {
    const a = tornEdgePoints(hashSeed('moment-1'), 1200, 880);
    expect(tornEdgePoints(hashSeed('moment-1'), 1200, 880)).toEqual(a);
    expect(tornEdgePoints(hashSeed('moment-2'), 1200, 880)).not.toEqual(a);
    expect(tornFibres(hashSeed('moment-1'), a)).toEqual(tornFibres(hashSeed('moment-1'), a));
  });

  it('is jagged (many distinct heights) yet stays near the seam, spanning the full width', () => {
    const pts = tornEdgePoints(hashSeed('x'), 1200, 880, 16);
    expect(pts[0].x).toBe(0);
    expect(pts[pts.length - 1].x).toBe(1200);
    expect(new Set(pts.map((p) => Math.round(p.y))).size).toBeGreaterThan(15);
    for (const p of pts) expect(Math.abs(p.y - 880)).toBeLessThan(40);
  });
});

describe('palette', () => {
  it('returns 2 to 4 muted colours, darkest first', () => {
    const pal = extractPalette(synthetic());
    expect(pal.length).toBeGreaterThanOrEqual(2);
    expect(pal.length).toBeLessThanOrEqual(4);
    for (const c of pal) {
      const { s, l } = rgbToHsl(c);
      expect(s).toBeLessThanOrEqual(0.43);
      expect(l).toBeGreaterThanOrEqual(0.23);
      expect(l).toBeLessThanOrEqual(0.75);
    }
    for (let i = 1; i < pal.length; i++) expect(luma(pal[i])).toBeGreaterThanOrEqual(luma(pal[i - 1]));
  });

  it('still gives two colours for a flat image', () => {
    const flat = { data: new Uint8ClampedArray(16 * 16 * 4).map((_, i) => (i % 4 === 3 ? 255 : 120)), width: 16, height: 16 };
    expect(extractPalette(flat).length).toBe(2);
  });
});

describe('posterize', () => {
  it('is deterministic, uses only palette indices, and leaves transparent pixels unprinted', () => {
    const img = synthetic();
    img.data[3] = 0;
    const pal = extractPalette(img);
    const a = posterize(img, pal, { seed: 7 });
    const b = posterize(img, pal, { seed: 7 });
    expect(Array.from(a.index)).toEqual(Array.from(b.index));
    expect(a.index[0]).toBe(255);
    for (const i of a.index) expect(i === 255 || i < pal.length).toBe(true);
    const layer = layerPixels(a, pal, (i) => i);
    expect(layer[3]).toBe(0);
  });

  it('a photo without a cut-out gets a soft edge instead of a full rectangle', () => {
    const img = synthetic(60, 60);
    const pal = extractPalette(img);
    const p = posterize(img, pal, { seed: 3, softEdge: true });
    expect(p.index[0]).toBe(255); // corner is paper
    expect(Array.from(p.index).some((v) => v !== 255)).toBe(true);
  });
});

describe('label language', () => {
  it('zh UI has no Latin template words and en UI has no CJK', () => {
    const zh = footerLine('zh', '4月8日', '某某咖啡');
    expect(zh).toBe('地点 · 某某咖啡   日期 · 4月8日');
    expect(zh).not.toMatch(/[A-Za-z]/);
    const en = footerLine('en', 'Apr 8', 'Joe Coffee');
    expect(en).toBe('Place · Joe Coffee   Date · Apr 8');
    expect(en).not.toMatch(/[\u3400-\u9fff]/);
  });

  it('omits the place when it is unknown', () => {
    expect(footerLine('en', 'Apr 8')).toBe('Date · Apr 8');
    expect(footerLine('zh', '4月8日', '  ')).toBe('日期 · 4月8日');
    expect(footerLine('zh', '4月8日', null)).not.toContain('地点');
  });

  it('builds the text from the moment only: unnamed or placeholder places are dropped', () => {
    const fmt = (_d: Date, f: string) => (f.includes('月') ? '4月8日' : 'Apr 8');
    expect(postcardTextFor({ date: '2026-04-08' }, ' Cup ', 'en', fmt)).toEqual({ lang: 'en', title: 'Cup', place: undefined, dateText: 'Apr 8' });
    expect(postcardTextFor({ date: '2026-04-08', location: { name: 'Current location' } }, '', 'zh', fmt).place).toBeUndefined();
    expect(postcardTextFor({ date: '2026-04-08', location: { name: 'Joe Coffee' } }, '', 'zh', fmt)).toMatchObject({ lang: 'zh', place: 'Joe Coffee', dateText: '4月8日', title: undefined });
  });
});

/** A context that records calls and answers the few reads the renderer needs. */
function recordingCtx() {
  const calls: Array<[string, unknown[]]> = [];
  const target: Record<string, unknown> = {};
  const ctx: CanvasRenderingContext2D = new Proxy(target, {
    get(_t, prop: string) {
      if (prop in target) return target[prop];
      if (prop === 'measureText') return (s: string) => ({ width: s.length * 8 });
      if (prop === 'createLinearGradient') return () => ({ addColorStop: () => {} });
      if (prop === 'getImageData') return (_x: number, _y: number, w: number, h: number) => ({ data: synthetic(w, h).data, width: w, height: h });
      if (prop === 'createImageData') return (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
      return (...args: unknown[]) => { calls.push([prop, args]); };
    },
    set(_t, prop: string, v) { target[prop] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

function renderWith(input: Partial<PostcardInput> = {}) {
  const main = recordingCtx();
  const offscreen: Array<ReturnType<typeof recordingCtx>> = [];
  const photo = { source: {} as CanvasImageSource, width: 800, height: 600 };
  renderPostcard(main.ctx, { id: 'm1', lang: 'en', title: 'Cup of coffee', place: 'Joe Coffee', dateText: 'Apr 8', photo, isCutout: false, ...input }, {
    createCanvas: (w, h) => {
      const o = recordingCtx();
      offscreen.push(o);
      return { width: w, height: h, getContext: () => o.ctx };
    },
  });
  return { main, offscreen };
}

describe('renderPostcard', () => {
  it('draws the title and the one footer line, once each, and never touches the network', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const { main } = renderWith();
    const texts = main.calls.filter(([n]) => n === 'fillText').map(([, a]) => a[0]);
    expect(texts.filter((t) => t === 'Cup of coffee')).toHaveLength(1);
    expect(texts.filter((t) => t === 'Place · Joe Coffee   Date · Apr 8')).toHaveLength(1);
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('leaves the title line out when there is none, and writes the footer in zh without Latin template words', () => {
    const { main } = renderWith({ title: undefined, lang: 'zh', place: undefined, dateText: '4月8日' });
    const texts = main.calls.filter(([n]) => n === 'fillText').map(([, a]) => String(a[0]));
    expect(texts).toEqual(['日期 · 4月8日']);
  });

  it('draws the photo cover-cropped into the top block, and the posterised print from a cut-out', () => {
    const { main, offscreen } = renderWith({ isCutout: true });
    expect(main.calls.some(([n]) => n === 'drawImage')).toBe(true);
    expect(offscreen.length).toBeGreaterThanOrEqual(3); // palette probe, print layers, postmark
  });

  it('paints the same picture for the same id', () => {
    const strip = (c: ReturnType<typeof recordingCtx>) => JSON.stringify(c.calls.filter(([n]) => n !== 'drawImage'));
    expect(strip(renderWith().main)).toBe(strip(renderWith().main));
    expect(strip(renderWith({ id: 'other' }).main)).not.toBe(strip(renderWith().main));
  });
});
