import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { alphaBounds, buildBadge, countSet, dropSmallComponents, dilateMask, enamelColours, linenColour, alphaMask, quantiseToEnamel } from '@/lib/postcard/enamel';
import { extractPalette, luma, type Rgb } from '@/lib/postcard/palette';
import { renderPostcard } from '@/lib/postcard/render';
import { enamelBadgeTemplate } from '@/lib/postcard/templates/enamelBadge';
import { getPostcardTemplate } from '@/lib/postcard/templates';
import { computeLayout } from '@/lib/postcard/layout';
import type { PostcardInput } from '@/lib/postcard/types';

const drawSpy = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => {}));
vi.mock('@/lib/postcard/browser', () => ({
  loadPostcardImage: async () => ({ source: {}, width: 40, height: 30, release: () => {} }),
  drawPostcardToCanvas: drawSpy,
  canvasToPngBlob: async () => new Blob(),
}));
vi.mock('@/hooks/useLanguage', () => ({ useLanguage: () => ({ lang: 'en', t: (k: string) => k }) }));

import PostcardSheet from '@/components/PostcardSheet';

/** A cut-out: a disc split into three colour regions on a transparent ground. */
function disc(size = 60) {
  const data = new Uint8ClampedArray(size * size * 4);
  const c = size / 2;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      if ((x - c) ** 2 + (y - c) ** 2 > (size * 0.34) ** 2) continue;
      const col = x < c * 0.8 ? [200, 90, 60] : y < c ? [60, 120, 150] : [225, 210, 150];
      data.set([...col, 255], (y * size + x) * 4);
    }
  return { data, width: size, height: size };
}

describe('enamel colours', () => {
  it('gives 3 to 5 flat colours taken from the palette, and snaps every pixel to one of them', () => {
    const img = disc();
    const palette = extractPalette(img);
    const colours = enamelColours(palette);
    expect(colours.length).toBeGreaterThanOrEqual(3);
    expect(colours.length).toBeLessThanOrEqual(5);
    for (const p of palette) expect(colours).toContainEqual(p);
    const idx = quantiseToEnamel(img, colours);
    const used = new Set(Array.from(idx).filter((v) => v !== 255));
    expect(used.size).toBeGreaterThanOrEqual(2);
    for (const v of used) expect(v).toBeLessThan(colours.length);
    // Opaque pixels are all assigned; transparent ones are not.
    expect(idx[0]).toBe(255);
    expect(idx[30 * 60 + 30]).not.toBe(255);
    // The enamel is flat: every enamel pixel is exactly one palette colour, nothing else
    // (no cell lines, no shine, no gradient), and the centre of each region is its own colour.
    const badge = buildBadge(img, colours, 4);
    const names = new Set(colours.map((c) => Uint8ClampedArray.from([c.r, c.g, c.b]).join(',')));
    const fills = new Set<string>();
    for (let i = 0; i < badge.alpha.length; i++)
      if (badge.alpha[i]) fills.add(`${badge.data[i * 4]},${badge.data[i * 4 + 1]},${badge.data[i * 4 + 2]}`);
    for (const f of fills) expect(names.has(f)).toBe(true);
    const centre = (badge.height >> 1) * badge.width + (badge.width >> 1);
    expect(names.has(`${badge.data[centre * 4]},${badge.data[centre * 4 + 1]},${badge.data[centre * 4 + 2]}`)).toBe(true);
    // The rim is only the three golds: base, bevel highlight, bevel shadow.
    const rimColours = new Set<string>();
    for (let i = 0; i < badge.alpha.length; i++)
      if (badge.rimMask[i] && !badge.alpha[i]) rimColours.add(`${badge.data[i * 4]},${badge.data[i * 4 + 1]},${badge.data[i * 4 + 2]}`);
    expect(rimColours.size).toBe(3);
  });

  it('adds a cream to reach three when the photo is nearly flat', () => {
    const two: Rgb[] = [{ r: 70, g: 60, b: 50 }, { r: 150, g: 140, b: 120 }];
    expect(enamelColours(two).length).toBe(3);
    expect(enamelColours(two.slice(0, 1)).length).toBe(3);
  });
});

describe('gold rim', () => {
  it('is a dilated mask strictly larger than the alpha, and contains it', () => {
    const img = disc();
    const a = alphaMask(img);
    const rim = dilateMask(a, img.width, img.height, 5);
    expect(countSet(rim)).toBeGreaterThan(countSet(a));
    for (let i = 0; i < a.length; i++) if (a[i]) expect(rim[i]).toBe(1);
  });

  it('is about 3 to 4% of the badge width and padded so nothing clips', () => {
    const badge = buildBadge(disc(), enamelColours(extractPalette(disc())), 6);
    expect(badge.width).toBeGreaterThan(41 + 12);
    expect(badge.rimMask[0]).toBe(0); // the padded border stays clear
  });

  it('is deterministic', () => {
    const c = enamelColours(extractPalette(disc()));
    expect(buildBadge(disc(), c, 5).data).toEqual(buildBadge(disc(), c, 5).data);
  });
});

describe('linen', () => {
  it('is darker than every palette colour', () => {
    for (const palette of [extractPalette(disc()), [{ r: 60, g: 50, b: 44 }, { r: 190, g: 196, b: 200 }], [{ r: 61, g: 61, b: 61 }, { r: 120, g: 150, b: 90 }]]) {
      const linen = linenColour(palette);
      for (const c of palette) expect(luma(linen)).toBeLessThan(luma(c));
    }
  });
});

function recordingCtx() {
  const calls: Array<[string, unknown[]]> = [];
  const target: Record<string, unknown> = {};
  const ctx = new Proxy(target, {
    get(_t, prop: string) {
      if (prop in target) return target[prop];
      if (prop === 'measureText') return (s: string) => ({ width: s.length * 8 });
      if (prop === 'getImageData') return (_x: number, _y: number, w: number, h: number) => ({ data: disc(Math.max(w, h)).data.slice(0, w * h * 4), width: w, height: h });
      if (prop === 'createImageData') return (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
      return (...args: unknown[]) => { calls.push([prop, args]); };
    },
    set(_t, prop: string, v) { target[prop] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

describe('enamel badge template', () => {
  const run = (over: Partial<PostcardInput> = {}) => {
    const main = recordingCtx();
    const input: PostcardInput = { id: 'm1', lang: 'en', title: 'Cup of coffee', place: 'Joe Coffee', dateText: 'Apr 8', year: '2026', photo: { source: {} as CanvasImageSource, width: 60, height: 60 }, isCutout: true, ...over };
    renderPostcard(main.ctx, input, { createCanvas: (w, h) => ({ width: w, height: h, getContext: () => recordingCtx().ctx }) }, enamelBadgeTemplate);
    return main.calls;
  };

  it('is registered, is the whole card (no photo half), and draws title and footer once each with no postmark', () => {
    expect(getPostcardTemplate('enamel-badge')).toBe(enamelBadgeTemplate);
    expect(enamelBadgeTemplate.photoFraction ?? 0).toBe(0);
    expect(computeLayout(undefined, undefined, { photoFraction: enamelBadgeTemplate.photoFraction }).tearY).toBe(0);
    const rects = run().filter(([n]) => n === 'fillRect').map(([, a]) => a as number[]);
    expect(rects[0]).toEqual([0, 0, 1200, 1600]); // linen over the full card
    expect(rects.some((r) => r[1] === 0 && r[3] === 800)).toBe(false); // no top tint block
    const texts = run().filter(([n]) => n === 'fillText').map(([, a]) => String(a[0]));
    expect(texts).toEqual(['Cup of coffee', 'Place · Joe Coffee   Date · Apr 8']);
  });

  it('writes the footer in the UI language (zh has no Latin template words)', () => {
    const texts = run({ lang: 'zh', dateText: '4月8日' }).filter(([n]) => n === 'fillText').map(([, a]) => String(a[0]));
    expect(texts[1]).toBe('地点 · Joe Coffee   日期 · 4月8日');
    expect(texts[1]).not.toMatch(/Place|Date/);
  });

  it('paints the same badge for the same id and a different one for another', () => {
    const strip = (c: Array<[string, unknown[]]>) => JSON.stringify(c.filter(([n]) => n !== 'drawImage'));
    expect(strip(run())).toBe(strip(run()));
    expect(strip(run({ id: 'other' }))).not.toBe(strip(run()));
  });
});

describe('PostcardSheet templates', () => {
  const base = { id: 'abc12345', lang: 'en' as const, dateText: 'Apr 8' };

  it('offers no badge for a plain photo', async () => {
    drawSpy.mockClear();
    render(<PostcardSheet request={{ ...base, photoSrc: 'a.jpg', isCutout: false }} onClose={() => {}} />);
    await waitFor(() => expect(drawSpy).toHaveBeenCalled());
    expect(screen.queryByTestId('postcard-template-badge')).toBeNull();
    expect(screen.getByText('postcard.title')).toBeInTheDocument();
    expect(drawSpy.mock.calls.at(-1)?.[2]).toBe('paper-riso');
  });

  it('shows the toggle for a keepsake and draws the badge template when it is picked', async () => {
    drawSpy.mockClear();
    render(<PostcardSheet request={{ ...base, photoSrc: 'a.webp', isCutout: true }} onClose={() => {}} />);
    await waitFor(() => expect(drawSpy).toHaveBeenCalled());
    expect(drawSpy.mock.calls.at(-1)?.[2]).toBe('paper-riso');
    fireEvent.click(await screen.findByTestId('postcard-template-badge'));
    await waitFor(() => expect(drawSpy.mock.calls.at(-1)?.[2]).toBe('enamel-badge'));
    expect(screen.getByTestId('postcard-canvas')).toHaveAttribute('data-template', 'enamel-badge');
    expect(screen.getByText('postcard.badgeTitle')).toBeInTheDocument();
    expect(screen.getByText('postcard.badgeHint')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('postcard-template-postcard'));
    await waitFor(() => expect(screen.getByTestId('postcard-canvas')).toHaveAttribute('data-template', 'paper-riso'));
    expect(screen.getByText('postcard.hint')).toBeInTheDocument();
  });
});

describe('small components', () => {
  it('keeps the big blob and drops a 1 to 2 px stroke', () => {
    const w = 80, h = 80;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 30; y < 70; y++) for (let x = 20; x < 60; x++) data.set([120, 90, 60, 255], (y * w + x) * 4);
    for (let y = 4; y < 22; y++) data.set([130, 130, 130, 255], (y * w + 40) * 4); // steam: 1px wide
    for (let y = 4; y < 22; y++) data.set([130, 130, 130, 255], (y * w + 44) * 4);
    const out = dropSmallComponents({ data, width: w, height: h });
    expect(out.data[(50 * w + 40) * 4 + 3]).toBe(255);
    expect(out.data[(10 * w + 40) * 4 + 3]).toBe(0);
    expect(out.data[(10 * w + 44) * 4 + 3]).toBe(0);
    expect(data[(10 * w + 40) * 4 + 3]).toBe(255); // input untouched
    // And the badge is trimmed to what is left: no empty band where the steam was.
    const badge = buildBadge({ data, width: w, height: h }, enamelColours(extractPalette(disc())), 4);
    expect(badge.height).toBeLessThan(60);
  });
});

describe('cut-out bounds', () => {
  it('finds the opaque box as fractions, and null for a fully transparent image', () => {
    const img = disc(60);
    const b = alphaBounds(img)!;
    expect(b.x0).toBeGreaterThan(0.1);
    expect(b.x1).toBeLessThan(0.9);
    expect(b.x1 - b.x0).toBeCloseTo(0.68, 1);
    expect(alphaBounds({ data: new Uint8ClampedArray(16 * 4), width: 4, height: 4 })).toBeNull();
  });
});
