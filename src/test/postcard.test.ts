import { describe, expect, it, vi } from 'vitest';
import { computeLayout, coverCrop, POSTCARD_H, POSTCARD_W } from '@/lib/postcard/layout';
import { tornEdgePoints, tornFibres } from '@/lib/postcard/tornEdge';
import { hashSeed } from '@/lib/postcard/prng';
import { extractPalette, rgbToHsl, luma } from '@/lib/postcard/palette';
import { findAccent, pickSwatches, labDistance, MIN_SWATCH_DISTANCE } from '@/lib/postcard/swatches';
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
      expect(s).toBeLessThanOrEqual(0.46);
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
    expect(postcardTextFor({ date: '2026-04-08' }, ' Cup ', 'en', fmt)).toEqual({ lang: 'en', title: 'Cup', place: undefined, dateText: 'Apr 8', year: '2026' });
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

  it('a plain photo draws three paint chips, a keepsake none, and neither draws bands', () => {
    const chipRects = (c: ReturnType<typeof recordingCtx>) => c.calls.filter(([n, a]) => n === 'fillRect' && (a[2] as number) > 150 && (a[2] as number) < 300 && (a[3] as number) > 200 && (a[3] as number) < 320);
    const clips = (c: ReturnType<typeof recordingCtx>) => c.calls.filter(([n]) => n === 'clip').length;
    const plain = renderWith();
    const keep = renderWith({ isCutout: true });
    expect(chipRects(plain.main)).toHaveLength(6); // paper border + colour, three times
    const rotates = (c: ReturnType<typeof recordingCtx>) => c.calls.filter(([n]) => n === 'rotate').length;
    expect(rotates(plain.main)).toBe(rotates(keep.main) + 3); // one seeded tilt per chip (the postmark has its own)
    expect(chipRects(keep.main)).toHaveLength(0);
    expect(keep.main.calls.some(([n]) => n === 'drawImage')).toBe(true);
    expect(clips(plain.main)).toBe(clips(keep.main)); // only the tear clips: no band shapes
    const texts = plain.main.calls.filter(([n]) => n === 'fillText').map(([, a]) => String(a[0]));
    expect(texts).toEqual(['Cup of coffee', 'Place · Joe Coffee   Date · Apr 8']); // no text on the chips
  });

  it('the postmark carries the year only: no place and no date text', () => {
    const { offscreen } = renderWith({ year: '2026' });
    const texts = offscreen.flatMap((o) => o.calls.filter(([n]) => n === 'fillText').map(([, a]) => String(a[0])));
    expect(texts).toEqual(['2026']);
    expect(renderWith({ year: undefined }).offscreen.flatMap((o) => o.calls.filter(([n]) => n === 'fillText'))).toEqual([]);
  });

  it('a keepsake title sits centred and lower than a plain photo title', () => {
    const calm = computeLayout(undefined, undefined, { calm: true });
    const plain = computeLayout();
    expect(calm.title.align).toBe('center');
    expect(calm.title.baselineY).toBeGreaterThan(plain.title.baselineY);
    expect(calm.title.baselineY).toBeGreaterThan(plain.postmark.cy + plain.postmark.r);
  });

  it('paints the same picture for the same id', () => {
    const strip = (c: ReturnType<typeof recordingCtx>) => JSON.stringify(c.calls.filter(([n]) => n !== 'drawImage'));
    expect(strip(renderWith().main)).toBe(strip(renderWith().main));
    expect(strip(renderWith({ id: 'other' }).main)).not.toBe(strip(renderWith().main));
  });
});

describe('accent chip', () => {
  /** A muted grey-green field with one small saturated orange patch. */
  function field(withPatch: boolean, w = 64, h = 48) {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const patch = withPatch && x >= 44 && x < 52 && y >= 10 && y < 18;
        const base = y < h / 2 ? [128, 142, 134] : [92, 108, 100];
        data.set(patch ? [235, 100, 30, 255] : [...base, 255], (y * w + x) * 4);
      }
    return { data, width: w, height: h };
  }

  it('puts an orange accent last, more saturated than the two muted chips', () => {
    const a = pickSwatches(field(true));
    expect(a).toHaveLength(3);
    const hue = rgbToHsl(a[2]).h * 360;
    expect(hue).toBeGreaterThan(10);
    expect(hue).toBeLessThan(40);
    expect(rgbToHsl(a[2]).s).toBeGreaterThan(rgbToHsl(a[0]).s);
    expect(rgbToHsl(a[2]).s).toBeGreaterThan(rgbToHsl(a[1]).s);
    expect(luma(a[0])).toBeLessThanOrEqual(luma(a[1])); // the muted pair stays dark to light
    expect(pickSwatches(field(true))).toEqual(a);
  });

  it('is softened: less saturated than the raw patch', () => {
    expect(rgbToHsl(findAccent(field(true))!).s).toBeLessThan(rgbToHsl({ r: 235, g: 100, b: 30 }).s * 0.9);
  });

  it('is absent without a stand-out patch: three muted chips, no accent', () => {
    expect(findAccent(field(false))).toBeNull();
    const a = pickSwatches(field(false));
    expect(a).toHaveLength(3);
    for (const c of a) expect(rgbToHsl(c).s).toBeLessThanOrEqual(0.46);
  });
});

describe('paint chip swatches', () => {
  const grey = (v: number) => ({ data: new Uint8ClampedArray(16 * 16 * 4).map((_, i) => (i % 4 === 3 ? 255 : v)), width: 16, height: 16 });

  it('picks exactly three distinct palette colours, dark to light, deterministically', () => {
    const img = synthetic();
    const a = pickSwatches(img);
    expect(a).toHaveLength(3);
    expect(pickSwatches(img)).toEqual(a);
    const palette = extractPalette(img, 4);
    for (const c of a) expect(palette).toContainEqual(c);
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) expect(labDistance(a[i], a[j])).toBeGreaterThanOrEqual(MIN_SWATCH_DISTANCE);
    expect(luma(a[0])).toBeLessThanOrEqual(luma(a[1]));
    expect(luma(a[1])).toBeLessThanOrEqual(luma(a[2]));
  });

  it('keeps the most different three when the palette has four', () => {
    const four = striped4();
    const a = pickSwatches(four);
    const pal = extractPalette(four, 4);
    expect(pal.length).toBe(4);
    const score = (t: typeof a) => Math.min(labDistance(t[0], t[1]), labDistance(t[0], t[2]), labDistance(t[1], t[2]));
    const triples = [[0, 1, 2], [0, 1, 3], [0, 2, 3], [1, 2, 3]].map((ix) => ix.map((i) => pal[i]) as typeof a);
    expect(score(a)).toBeCloseTo(Math.max(...triples.map(score)), 6);
  });

  it('still gives three different chips for a flat or near-mono photo by stepping lightness', () => {
    for (const v of [120, 20, 235]) {
      const a = pickSwatches(grey(v));
      expect(a).toHaveLength(3);
      for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) expect(labDistance(a[i], a[j])).toBeGreaterThanOrEqual(MIN_SWATCH_DISTANCE);
    }
  });
});

/** Four clearly different colour blocks. */
function striped4(w = 32, h = 32) {
  const cols = [[40, 50, 120], [200, 60, 50], [60, 160, 80], [230, 210, 90]];
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) data.set([...cols[Math.floor((x / w) * 4)], 255], (y * w + x) * 4);
  return { data, width: w, height: h };
}
