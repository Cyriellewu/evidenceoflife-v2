import { createEvent, fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/hooks/useLanguage';

vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));
import { MobileNavChrome } from '@/components/MobileNavChrome';

function setup(open = false) {
  const onOpenChange = vi.fn();
  render(
    <LanguageProvider>
      <MobileNavChrome open={open} onOpenChange={onOpenChange} activeTab="today" onTabChange={vi.fn()} />
    </LanguageProvider>,
  );
  return onOpenChange;
}

const touch = (x: number, y: number) => ({ touches: [{ clientX: x, clientY: y }] });

describe('MobileNavChrome edge swipe', () => {
  it('opens when swiping right from the left edge', () => {
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    const onOpenChange = setup();
    fireEvent.touchStart(document, touch(8, 300));
    fireEvent.touchMove(document, touch(90, 305));
    expect(onOpenChange).toHaveBeenCalledWith(true);
  });

  it('ignores swipes that start away from the edge or go mostly vertical', () => {
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    const onOpenChange = setup();
    fireEvent.touchStart(document, touch(120, 300));
    fireEvent.touchMove(document, touch(220, 300));
    fireEvent.touchStart(document, touch(8, 300));
    fireEvent.touchMove(document, touch(40, 420));
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});

describe('MobileNavChrome swipe-to-close', () => {
  const t = (x: number, y: number) => ({ touches: [{ clientX: x, clientY: y }] });
  // jsdom events all share ~one timestamp; set one so velocity is meaningful.
  const at = (type: 'touchStart' | 'touchMove', x: number, y: number, ms: number) => {
    const ev = createEvent[type](document, t(x, y));
    Object.defineProperty(ev, 'timeStamp', { value: ms });
    fireEvent(document, ev);
  };

  it('closes on a long leftward drag and follows the finger', () => {
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    const onOpenChange = setup(true);
    fireEvent.touchStart(document, t(250, 400));
    fireEvent.touchMove(document, t(180, 404));
    expect(document.documentElement.hasAttribute('data-nav-dragging')).toBe(true);
    expect(Number(document.documentElement.style.getPropertyValue('--nav-p'))).toBeLessThan(1);
    fireEvent.touchMove(document, t(60, 406));
    fireEvent.touchEnd(document);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('snaps back on a short drag and ignores vertical scrolls', () => {
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    const onOpenChange = setup(true);
    at('touchStart', 250, 400, 0);
    at('touchMove', 250, 460, 50);
    at('touchMove', 150, 520, 100);
    fireEvent.touchEnd(document);
    at('touchStart', 250, 400, 1000);
    at('touchMove', 225, 402, 1200);
    fireEvent.touchEnd(document);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(document.documentElement.style.getPropertyValue('--nav-p')).toBe('1');
  });
});

describe('MobileNavChrome drawer rows', () => {
  it('every row (Day / Calendar / Map) is the same tall (≥48px) handwritten line with the same label size', async () => {
    setup(true);
    const { screen } = await import('@testing-library/react');
    for (const name of [/^Day$/, /^Calendar$/, /^Map$/]) {
      const label = screen.getAllByText(name)[0];
      expect(label.className).toContain('text-title3');
      expect(label.closest('button')!.className).toContain('min-h-12');
    }
    expect(screen.queryByText(/Deadlines & habits|Spin for a meal/)).toBeNull();
    for (const gone of [/^Upcoming$/, /^What to eat$/, /^Postmarks$/, /^Notes$/]) expect(screen.queryByText(gone)).toBeNull();
  });
});

describe('MobileNavChrome drawer wordmark', () => {
  it('shows the app name next to the logo in the theme foreground colour', async () => {
    setup(true);
    const { screen } = await import('@testing-library/react');
    const mark = screen.getByTestId('drawer-wordmark');
    expect(mark.textContent).toContain('Evidence of life');
    expect(mark.className).toContain('text-foreground');
    // One step up the type scale again (owner: bigger), still the handwriting brand face.
    expect(mark.className).toContain('text-display');
    expect(mark.className).not.toContain('text-title1');
    expect(mark.className).toContain('font-brand');
  });
});

describe('MobileNavChrome drawer focus, wordmark fit and label weight (pm audit #20)', () => {
  it('focuses the drawer itself on open, not the lit line, so no focus ring shows until the keyboard moves', async () => {
    setup(true);
    const { screen } = await import('@testing-library/react');
    const dialog = screen.getByRole('dialog');
    expect(document.activeElement).toBe(dialog);
    expect(dialog.className).toContain('outline-none');
    expect(screen.getByTestId('drawer-item-today').className).toContain('focus-visible:ring-2');
    expect(screen.getByTestId('drawer-item-today').className).not.toMatch(/(^| )ring-/);
  });

  it('never truncates the wordmark (it may wrap) and keeps nav words regular weight', async () => {
    setup(true);
    const { screen } = await import('@testing-library/react');
    expect(screen.getByTestId('drawer-wordmark').className).not.toContain('truncate');
    for (const id of ['today', 'calendar', 'map', 'profile']) {
      expect(screen.getByTestId(`drawer-item-${id}`).querySelector('[data-testid="nav-label"]')!.className).toContain('font-normal');
    }
  });
});

describe('MobileNavChrome drawer branding and tree', () => {
  it('uses the smaller h-10 logo beside the wordmark', async () => {
    setup(true);
    const { screen } = await import('@testing-library/react');
    const row = screen.getByTestId('drawer-wordmark').parentElement!;
    const logo = row.querySelector('img')!;
    expect(logo.className).toContain('h-10');
    expect(logo.className).not.toContain('h-12');
  });

  it('has no tree connectors and no Deadlines / Habits child rows (they live inside the Upcoming sheet)', async () => {
    setup(true);
    const { screen } = await import('@testing-library/react');
    expect(screen.queryAllByTestId('drawer-connector')).toHaveLength(0);
    expect(screen.queryByText(/^Deadlines$/)).toBeNull();
    expect(screen.queryByText(/^Habits$/)).toBeNull();
  });

  it('gives the profile its own footer row below the nav list instead of floating over it', async () => {
    setup(true);
    const { screen } = await import('@testing-library/react');
    const footer = screen.getByTestId('drawer-footer');
    const nav = screen.getByRole('navigation');
    expect(nav.contains(footer)).toBe(false);
    expect(footer.previousElementSibling).toBe(nav);
    const profile = footer.querySelector('button')!;
    expect(profile.className).not.toMatch(/absolute|fixed/);
    expect(footer.className).toContain('shrink-0');
    expect(nav.className).toContain('overflow-y-auto');
    expect(nav.className).toContain('flex-1');
    expect(nav.className).not.toContain('pb-28'); // the old spacer that hid the floating avatar
  });
});

describe('MobileNavChrome menu button', () => {
  it('shows no opener (no logo, no ☰, no doodle): the left-edge swipe opens the drawer; keyboard users still get a focusable Open menu', async () => {
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    const onOpenChange = setup(false);
    const { screen } = await import('@testing-library/react');
    const btn = screen.getByRole('button', { name: 'Open menu' });
    expect(btn.className).toContain('sr-only');
    expect(btn.className).toContain('focus-visible:not-sr-only');
    expect(btn.querySelector('img, svg')).toBeNull();
    expect(screen.queryByTestId('menu-opener-mark')).toBeNull();
    expect(btn.textContent).not.toContain('☰');
    fireEvent.touchStart(document, touch(8, 300));
    fireEvent.touchMove(document, touch(90, 305));
    expect(onOpenChange).toHaveBeenCalledWith(true);
  });
});

describe('MobileNavChrome drawer redesign', () => {
  it('has a plain thin rule under the logo row; lines are coloured doodles + handwritten words, the lit one filled softly, never underlined', async () => {
    setup(true);
    const { screen } = await import('@testing-library/react');
    const divider = screen.getByTestId('drawer-header-divider');
    expect(divider.querySelector('[data-testid="doodle-rule"]')).toBeNull();
    expect(divider.className).toContain('border-t');
    expect(divider.previousElementSibling).toBe(screen.getByTestId('drawer-wordmark').parentElement);
    const day = screen.getByTestId('drawer-item-today');
    expect(day).toHaveAttribute('aria-current', 'page');
    expect(day.querySelector('[data-testid="doodle-icon-sun"]')!.getAttribute('class')).toContain('--habit-hue-cream');
    expect(screen.getByTestId('drawer-item-calendar').querySelector('svg')!.getAttribute('class')).toContain('--habit-hue-dusty');
    expect(day.querySelector('[data-testid="nav-label"]')!.className).toContain('font-handwriting');
    expect(day.className).toContain('bg-muted');
    expect(day.className).not.toMatch(/border|ring-1|glass/);
    expect(screen.getByTestId('drawer-item-calendar').className).not.toMatch(/(^| )bg-muted( |$)/);
    expect(document.querySelectorAll('[role="dialog"] [data-testid="doodle-underline"]')).toHaveLength(0);
  });

  it('dims the pushed card with the overlay scrim token, not the foreground colour', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync('src/index.css', 'utf8');
    const block = css.slice(css.indexOf('.nav-shell::after {'));
    expect(block.slice(0, block.indexOf('}'))).toContain('background: hsl(var(--overlay-backdrop))');
    expect(css).toMatch(/\.nav-shell\[data-nav-open="true"\]::after \{ opacity: var\(--nav-p, 1\); \}/);
  });
});

describe('pushed card transform', () => {
  it('is translateX-only when open (no scale, translateY or rotate)', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync('src/index.css', 'utf8');
    const open = css.slice(css.indexOf('.nav-shell[data-nav-open="true"] {'));
    const decl = open.slice(0, open.indexOf('}')).match(/transform:\s*([^;]+);/)![1];
    expect(decl).toBe('translateX(calc(var(--nav-w) * var(--nav-p, 1)))');
    expect(decl).not.toMatch(/scale|translateY|rotate|translate3d/);
  });
});
