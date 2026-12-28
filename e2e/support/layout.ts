import { expect, type Locator, type Page } from '@playwright/test';

// Layout invariants for phone-width specs. Each helper fails with a message
// that names the measured numbers, so a red run says what to fix, not just
// "expected true". Pure DOM measurement: no screenshots, no pixel diffs.

export interface OverflowOptions {
  /** CSS selectors whose subtrees are allowed to extend past the viewport (e.g. an intentional carousel). */
  ignore?: string[];
}

/**
 * Nothing may extend past the viewport edges. Checks the document scroll
 * width, and also every visible element's box: a page that sets
 * `overflow-x: hidden` on body hides real overflow from scrollWidth, which is
 * exactly how a card gets silently cut off at the screen edge.
 */
export async function expectNoHorizontalOverflow(page: Page, options: OverflowOptions = {}) {
  const result = await page.evaluate((ignore) => {
    const vw = document.documentElement.clientWidth;
    const clipsX = (el: Element) => {
      const o = getComputedStyle(el).overflowX;
      return o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip';
    };
    const offenders: string[] = [];
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right <= vw + 1 && r.left >= -1) continue;
      // Skip anything inside an intentionally scrolling / clipping ancestor, an ignored
      // subtree, an inert or aria-hidden branch (closed drawers sit off-canvas by design).
      let skip = false;
      for (let p: Element | null = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
        if (p !== document.body && clipsX(p)) { skip = true; break; }
        if (p.hasAttribute('inert') || p.getAttribute('aria-hidden') === 'true') { skip = true; break; }
        if (ignore.some((sel) => p!.matches(sel))) { skip = true; break; }
      }
      if (skip || ignore.some((sel) => el.matches(sel))) continue;
      const label = `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className ? `.${el.className.trim().split(/\s+/).slice(0, 3).join('.')}` : ''}`;
      offenders.push(`${label} [${Math.round(r.left)}..${Math.round(r.right)}]`);
    }
    return {
      vw,
      docScroll: document.documentElement.scrollWidth,
      bodyScroll: document.body.scrollWidth,
      offenders: offenders.slice(0, 6),
      offenderCount: offenders.length,
    };
  }, options.ignore ?? []);
  expect(result.docScroll, `document scrollWidth ${result.docScroll} > viewport ${result.vw}`).toBeLessThanOrEqual(result.vw + 1);
  expect(result.bodyScroll, `body scrollWidth ${result.bodyScroll} > viewport ${result.vw}`).toBeLessThanOrEqual(result.vw + 1);
  expect(
    result.offenderCount,
    `${result.offenderCount} element(s) extend past the ${result.vw}px viewport: ${result.offenders.join(' | ')}`,
  ).toBe(0);
}

/** Number of rendered text lines inside the element (wrapped text, wrapped chips, multi-line chips). */
export async function countLines(locator: Locator): Promise<number> {
  return locator.evaluate((el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const rects: DOMRect[] = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent || !n.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of Array.from(range.getClientRects())) {
        if (r.width > 0 && r.height > 0) rects.push(r);
      }
    }
    if (rects.length === 0) return 0;
    // Group rects into lines: two rects are the same line when their vertical
    // centres are closer than half the smaller rect height.
    rects.sort((a, b) => a.top + a.height / 2 - (b.top + b.height / 2));
    let lines = 1;
    let ref = rects[0];
    for (const r of rects.slice(1)) {
      const dy = r.top + r.height / 2 - (ref.top + ref.height / 2);
      if (dy > Math.min(r.height, ref.height) * 0.5) {
        lines += 1;
        ref = r;
      }
    }
    return lines;
  });
}

/** The text inside `locator` occupies at most `max` visual lines. */
export async function expectMaxLines(locator: Locator, max: number) {
  await expect(locator).toBeVisible();
  const lines = await countLines(locator);
  const text = ((await locator.textContent()) ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  expect(lines, `"${text}" renders on ${lines} line(s), max ${max}`).toBeLessThanOrEqual(max);
}

export interface ClipOptions {
  /** The container is meant to truncate with an ellipsis horizontally; only vertical clipping fails. */
  allowEllipsis?: boolean;
}

/**
 * The element shows all of its content: not cut off horizontally (unless
 * `allowEllipsis`), not cut off vertically, and fully inside the viewport.
 */
export async function expectNotClipped(locator: Locator, options: ClipOptions = {}) {
  await expect(locator).toBeVisible();
  const m = await locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      scrollW: el.scrollWidth,
      clientW: el.clientWidth,
      scrollH: el.scrollHeight,
      clientH: el.clientHeight,
      left: r.left,
      right: r.right,
      vw: document.documentElement.clientWidth,
      text: (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60),
    };
  });
  if (!options.allowEllipsis) {
    expect(m.scrollW, `"${m.text}" is clipped horizontally (content ${m.scrollW}px in a ${m.clientW}px box)`).toBeLessThanOrEqual(m.clientW + 1);
  }
  expect(m.scrollH, `"${m.text}" is clipped vertically (content ${m.scrollH}px in a ${m.clientH}px box)`).toBeLessThanOrEqual(m.clientH + 1);
  expect(m.left, `"${m.text}" starts left of the viewport`).toBeGreaterThanOrEqual(-1);
  expect(m.right, `"${m.text}" ends right of the ${m.vw}px viewport`).toBeLessThanOrEqual(m.vw + 1);
}

async function box(locator: Locator, what: string) {
  await expect(locator, `${what} should be visible`).toBeVisible();
  const b = await locator.boundingBox();
  if (!b) throw new Error(`${what} has no bounding box`);
  return b;
}

/** Two elements do not share any area (a pixel of slack for sub-pixel rounding). */
export async function expectNoOverlap(a: Locator, b: Locator, slack = 1) {
  const [ba, bb] = [await box(a, 'first element'), await box(b, 'second element')];
  const w = Math.min(ba.x + ba.width, bb.x + bb.width) - Math.max(ba.x, bb.x);
  const h = Math.min(ba.y + ba.height, bb.y + bb.height) - Math.max(ba.y, bb.y);
  const overlaps = w > slack && h > slack;
  expect(
    overlaps,
    `boxes overlap by ${Math.round(Math.max(w, 0))}x${Math.round(Math.max(h, 0))}px: A=${JSON.stringify(roundBox(ba))} B=${JSON.stringify(roundBox(bb))}`,
  ).toBe(false);
}

const roundBox = (b: { x: number; y: number; width: number; height: number }) => ({
  x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height),
});

export async function expectHeightAtMost(locator: Locator, px: number) {
  const b = await box(locator, 'element');
  expect(b.height, `height ${Math.round(b.height)}px exceeds ${px}px`).toBeLessThanOrEqual(px);
}

/** Touch target is at least `min` CSS px in both directions (Apple HIG: 44). */
export async function expectTapTarget(locator: Locator, min = 44) {
  const b = await box(locator, 'tap target');
  const label = (await locator.getAttribute('aria-label')) ?? (await locator.getAttribute('title')) ?? '';
  expect(
    Math.min(b.width, b.height),
    `tap target ${label ? `"${label}" ` : ''}is ${Math.round(b.width)}x${Math.round(b.height)}px, minimum ${min}`,
  ).toBeGreaterThanOrEqual(min - 0.5);
}

/**
 * Run several named checks and fail once with every offender listed, instead
 * of stopping at the first. Lets one page load answer "which rows are wrong".
 */
export async function checkAll(checks: Array<[name: string, run: () => Promise<void>]>) {
  const failures: string[] = [];
  for (const [name, run] of checks) {
    try {
      await run();
    } catch (error) {
      const message = error instanceof Error ? error.message.split('\n').find((l) => l.trim() && !l.startsWith('expect(')) ?? error.message : String(error);
      failures.push(`- ${name}: ${message.trim()}`);
    }
  }
  expect(failures, `${failures.length} of ${checks.length} checks failed:\n${failures.join('\n')}`).toEqual([]);
}

/** Wait until an element's box stops changing (a height transition, a keyboard-driven resize). */
export async function settle(locator: Locator, quietMs = 250) {
  let last = '';
  let since = Date.now();
  await expect
    .poll(async () => {
      const b = await locator.boundingBox();
      const now = JSON.stringify(b && [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]);
      if (now !== last) {
        last = now;
        since = Date.now();
      }
      return Date.now() - since >= quietMs;
    }, { timeout: 5000, intervals: [50] })
    .toBe(true);
}

/**
 * A text field's placeholder shows in full: its rendered width (measured with
 * the field's own font) fits the field's content box, padding excluded. A
 * textarea lets text run into its padding without growing scrollWidth, so
 * scrollWidth alone misses a placeholder cut off at the padding edge.
 */
export async function expectPlaceholderFits(locator: Locator) {
  await expect(locator).toBeVisible();
  const m = await locator.evaluate(async (el) => {
    await document.fonts.ready;
    const field = el as HTMLInputElement | HTMLTextAreaElement;
    const cs = getComputedStyle(field);
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    return {
      placeholder: field.placeholder,
      text: Math.ceil(ctx.measureText(field.placeholder).width),
      box: Math.floor(field.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)),
      scrollW: field.scrollWidth,
      clientW: field.clientWidth,
    };
  });
  expect(m.placeholder, 'field has a placeholder').not.toBe('');
  expect(m.text, `placeholder "${m.placeholder}" is ${m.text}px wide in a ${m.box}px text box`).toBeLessThanOrEqual(m.box);
  expect(m.scrollW, `placeholder "${m.placeholder}" overflows (${m.scrollW}px in ${m.clientW}px)`).toBeLessThanOrEqual(m.clientW + 1);
}
