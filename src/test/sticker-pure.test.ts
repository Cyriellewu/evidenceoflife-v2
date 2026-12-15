import { describe, expect, it } from 'vitest';
import {
  createMask,
  dilateMask,
  labelComponents,
  looksLikeScene,
  tooSmallForSubject,
  maskBounds,
  maskFromAlpha,
  selectComponents,
  significantComponents,
} from '@/lib/sticker/mask';
import {
  buildOutlineLoops,
  seededRandom,
  signedArea,
  smoothClosed,
  traceContours,
  wobbleClosed,
  type Point,
} from '@/lib/sticker/contour';
import { buildSticker, DEFAULT_STICKER_OPTIONS, stickerMargin, type PixelBuffer } from '@/lib/sticker/composite';

function rectMask(w: number, h: number, x0: number, y0: number, x1: number, y1: number) {
  const m = createMask(w, h);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) m.data[y * w + x] = 1;
  return m;
}
const count = (m: { data: Uint8Array }) => m.data.reduce((a, b) => a + b, 0);

function circle(n: number, r: number): Point[] {
  return Array.from({ length: n }, (_, i) => ({ x: 50 + r * Math.cos((2 * Math.PI * i) / n), y: 50 + r * Math.sin((2 * Math.PI * i) / n) }));
}

describe('dilateMask', () => {
  it('grows a single pixel into a disc of the given radius', () => {
    const m = rectMask(21, 21, 10, 10, 11, 11);
    const d = dilateMask(m, 5);
    expect(d.data[10 * 21 + 15]).toBe(1); // 5 px right
    expect(d.data[10 * 21 + 16]).toBe(0); // 6 px right
    expect(d.data[15 * 21 + 10]).toBe(1);
    expect(d.data[15 * 21 + 15]).toBe(0); // corner of the box is outside the disc
    expect(count(d)).toBeGreaterThan(70);
    expect(count(d)).toBeLessThan(90);
  });
  it('radius 0 is a copy and does not mutate the input', () => {
    const m = rectMask(8, 8, 2, 2, 4, 4);
    const d = dilateMask(m, 0);
    expect(Array.from(d.data)).toEqual(Array.from(m.data));
    expect(d.data).not.toBe(m.data);
    dilateMask(m, 2);
    expect(count(m)).toBe(4);
  });
});

describe('components', () => {
  it('labels separate objects and selects one', () => {
    const m = rectMask(30, 10, 1, 1, 8, 8);
    for (let y = 2; y < 4; y++) for (let x = 20; x < 22; x++) m.data[y * 30 + x] = 1;
    const c = labelComponents(m);
    expect(c.count).toBe(2);
    expect(significantComponents(c, 0.05)).toEqual([1, 2]);
    expect(significantComponents(c, 0.5)).toEqual([1]);
    const only = selectComponents(c, 30, 10, new Set([2]));
    expect(count(only)).toBe(4);
    expect(maskBounds(only)).toEqual({ x: 20, y: 2, width: 2, height: 2 });
  });
  it('maskFromAlpha thresholds soft alpha', () => {
    const rgba = new Uint8ClampedArray([0, 0, 0, 127, 0, 0, 0, 128]);
    expect(Array.from(maskFromAlpha(rgba, 2, 1).data)).toEqual([0, 1]);
  });
});

describe('contours', () => {
  it('traces a filled rectangle as one loop with the right area', () => {
    const loops = traceContours(rectMask(12, 12, 2, 3, 9, 8));
    expect(loops).toHaveLength(1);
    expect(Math.abs(signedArea(loops[0]))).toBe(7 * 5);
  });
  it('reports a hole as a second loop', () => {
    const m = rectMask(12, 12, 1, 1, 10, 10);
    m.data[5 * 12 + 5] = 0;
    expect(traceContours(m)).toHaveLength(2);
  });
  it('smoothing keeps a closed loop and rounds corners', () => {
    const sq: Point[] = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
    const s = smoothClosed(sq, 2);
    expect(s).toHaveLength(16);
    expect(s.every((p) => !(p.x === 0 && p.y === 0))).toBe(true);
  });
  it('seededRandom is deterministic per seed', () => {
    const a = seededRandom(7);
    const b = seededRandom(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(seededRandom(8)()).not.toBe(seededRandom(7)());
  });
  it('wobble is deterministic with a seed, differs across seeds, and stays within amplitude', () => {
    const base = circle(120, 30);
    const opts = { amplitude: 2, wavelength: 40, seed: 5 };
    const a = wobbleClosed(base, opts);
    const b = wobbleClosed(base, opts);
    const c = wobbleClosed(base, { ...opts, seed: 6 });
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    for (let i = 0; i < base.length; i++) {
      expect(Math.hypot(a[i].x - base[i].x, a[i].y - base[i].y)).toBeLessThanOrEqual(2 + 1e-9);
    }
    expect(a.some((p, i) => p.x !== base[i].x || p.y !== base[i].y)).toBe(true);
  });
  it('zero amplitude leaves the loop untouched', () => {
    const base = circle(40, 20);
    expect(wobbleClosed(base, { amplitude: 0, wavelength: 30, seed: 1 })).toEqual(base);
  });
  it('buildOutlineLoops drops specks and is deterministic', () => {
    const m = rectMask(60, 60, 10, 10, 40, 40);
    m.data[55 * 60 + 55] = 1;
    const o = { wobble: { amplitude: 1.5, wavelength: 30, seed: 3 }, minArea: 16 };
    const a = buildOutlineLoops(m, o);
    expect(a).toHaveLength(1);
    expect(buildOutlineLoops(m, o)).toEqual(a);
  });
});

describe('buildSticker', () => {
  function syntheticCutout(): PixelBuffer {
    const w = 40;
    const h = 40;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 10; y < 30; y++) {
      for (let x = 10; x < 30; x++) {
        const i = (y * w + x) * 4;
        data[i] = 200;
        data[i + 1] = 30;
        data[i + 2] = 30;
        data[i + 3] = 255;
      }
    }
    return { width: w, height: h, data };
  }
  const opts = { border: 6, stroke: 2, wobble: 1, seed: 4, ink: [10, 20, 30] as const };

  it('adds a margin, keeps the object pixels, adds a white border and an ink edge', () => {
    const cut = syntheticCutout();
    const m = stickerMargin({ ...DEFAULT_STICKER_OPTIONS, ...opts });
    const s = buildSticker(cut, opts);
    expect(s.width).toBe(cut.width + m * 2);
    const px = (x: number, y: number) => {
      const i = (y * s.width + x) * 4;
      return Array.from(s.data.slice(i, i + 4));
    };
    // Centre of the object is untouched.
    expect(px(m + 20, m + 20)).toEqual([200, 30, 30, 255]);
    // 3 px outside the object: opaque white border.
    expect(px(m + 7, m + 20)).toEqual([255, 255, 255, 255]);
    // Far corner stays transparent.
    expect(px(0, 0)[3]).toBe(0);
    // Somewhere on the row there is an ink-coloured edge pixel.
    let inkPixels = 0;
    for (let x = 0; x < s.width; x++) {
      const [r, g, b, a] = px(x, m + 20);
      if (a > 200 && r < 60 && g < 60 && b < 60) inkPixels++;
    }
    expect(inkPixels).toBeGreaterThan(0);
  });

  it('is deterministic for a seed and differs for another seed', () => {
    const cut = syntheticCutout();
    const a = buildSticker(cut, opts);
    const b = buildSticker(cut, opts);
    const c = buildSticker(cut, { ...opts, seed: 99 });
    expect(Array.from(a.data)).toEqual(Array.from(b.data));
    expect(Array.from(a.data)).not.toEqual(Array.from(c.data));
  });

  it('does not mutate the input cutout', () => {
    const cut = syntheticCutout();
    const copy = Array.from(cut.data);
    buildSticker(cut, opts);
    expect(Array.from(cut.data)).toEqual(copy);
  });
});

describe('alphaIfAlreadyCutOut', () => {
  const img = (alphas: number[]) => {
    const d = new Uint8ClampedArray(alphas.length * 4);
    alphas.forEach((a, i) => { d[i * 4 + 3] = a; });
    return d;
  };
  it('returns the image alpha when it has clear and solid areas', async () => {
    const { alphaIfAlreadyCutOut } = await import('@/lib/sticker/mask');
    const a = alphaIfAlreadyCutOut(img([0, 0, 255, 255, 128, 0, 255, 0]));
    expect(a && Array.from(a)).toEqual([0, 0, 255, 255, 128, 0, 255, 0]);
  });
  it('is null for an opaque photo or a blank image', async () => {
    const { alphaIfAlreadyCutOut } = await import('@/lib/sticker/mask');
    expect(alphaIfAlreadyCutOut(img(Array(100).fill(255)))).toBeNull();
    expect(alphaIfAlreadyCutOut(img(Array(100).fill(0)))).toBeNull();
  });
});

describe('looksLikeScene (landscape cut-out rule)', () => {
  const W = 40, H = 30;
  const maskWith = (fill: (x: number, y: number) => boolean) => {
    const m = createMask(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (fill(x, y)) m.data[y * W + x] = 1;
    return labelComponents(m);
  };

  it('a subject in the middle is not a scene', () => {
    expect(looksLikeScene(maskWith((x, y) => x >= 10 && x < 30 && y >= 5 && y < 25), W, H)).toBe(false);
  });

  it('a cut-out covering almost the whole frame and every edge is a scene', () => {
    expect(looksLikeScene(maskWith((x, y) => !(x < 3 && y < 3)), W, H)).toBe(true);
  });

  it('cover threshold: edge to edge, 85% is a scene and just under it is not', () => {
    // Full-height bands keep all four edges touched; only the hole size changes.
    const withHole = (cols: number) => maskWith((x) => !(x >= 10 && x < 10 + cols));
    expect(looksLikeScene(withHole(6), W, H)).toBe(true); // 34/40 = 85%
    expect(looksLikeScene(withHole(7), W, H)).toBe(false); // 33/40 = 82.5%
  });

  it('a close-up filling ~90% but leaving a margin (a plate) is still a subject', () => {
    expect(looksLikeScene(maskWith((x, y) => x >= 1 && x < W - 1 && y >= 1 && y < H - 1), W, H)).toBe(false);
  });

  it('scattered fragments with no main piece are a scene', () => {
    // Six separate 6x6 blocks of the same size.
    const blocks = [[2, 2], [16, 2], [30, 2], [2, 18], [16, 18], [30, 18]];
    expect(looksLikeScene(maskWith((x, y) => blocks.some(([bx, by]) => x >= bx && x < bx + 6 && y >= by && y < by + 6)), W, H)).toBe(true);
  });

  it('fragment count threshold: 3 equal pieces are not a scene, 4 are', () => {
    const blocksAt = (blocks: number[][]) => maskWith((x, y) => blocks.some(([bx, by]) => x >= bx && x < bx + 6 && y >= by && y < by + 6));
    expect(looksLikeScene(blocksAt([[2, 2], [16, 2], [30, 2]]), W, H)).toBe(false);
    expect(looksLikeScene(blocksAt([[2, 2], [16, 2], [30, 2], [2, 18]]), W, H)).toBe(true);
  });

  it('largest-piece threshold: 4 pieces where one is over half the cut-out is not a scene', () => {
    // A 10x10 main piece (100 px) plus three 5x5 pieces (75 px): the main one is 57%.
    const big = (x: number, y: number) => x >= 2 && x < 12 && y >= 2 && y < 12;
    const small = [[20, 2], [30, 2], [20, 20]];
    expect(looksLikeScene(maskWith((x, y) => big(x, y) || small.some(([bx, by]) => x >= bx && x < bx + 5 && y >= by && y < by + 5)), W, H)).toBe(false);
  });

  it('one main subject with a few crumbs is not a scene', () => {
    const crumbs = [[1, 1], [37, 1], [1, 27]];
    expect(looksLikeScene(maskWith((x, y) => (x >= 12 && x < 28 && y >= 6 && y < 24) || crumbs.some(([cx, cy]) => x >= cx && x < cx + 2 && y >= cy && y < cy + 2)), W, H)).toBe(false);
  });

  it('an empty mask is not a scene (that is the no-object case)', () => {
    expect(looksLikeScene(maskWith(() => false), W, H)).toBe(false);
  });
});

describe('tooSmallForSubject (most landscapes come back as a speck)', () => {
  const W = 100, H = 100;
  const square = (side: number) => {
    const m = createMask(W, H);
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) m.data[(10 + y) * W + 10 + x] = 1;
    return labelComponents(m);
  };

  it('a piece under 2% of the frame is a speck', () => {
    expect(tooSmallForSubject(square(14), W, H)).toBe(true); // 1.96%
  });

  it('2% and up is a subject', () => {
    expect(tooSmallForSubject(square(15), W, H)).toBe(false); // 2.25%
  });
});
