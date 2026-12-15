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

describe('MobileNavChrome drawer hierarchy', () => {
  it('sets Notes and Upcoming a step smaller than the main tabs, and their children smaller again (one step below the first WenKai pass, owner: too big)', async () => {
    setup(true);
    const { screen } = await import('@testing-library/react');
    const label = (name: RegExp) => screen.getAllByText(name)[0];
    expect(label(/^Day$/).className).toContain('text-title2');
    expect(label(/^Notes$/).className).toContain('text-title3');
    expect(label(/^Upcoming$/).className).toContain('text-title3');
    // An Upcoming child such as Deadlines sits a size below its parent.
    expect(label(/^Deadlines$/).className).toContain('text-headline');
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

describe('MobileNavChrome drawer branding and tree', () => {
  it('uses the smaller h-10 logo beside the wordmark', async () => {
    setup(true);
    const { screen } = await import('@testing-library/react');
    const row = screen.getByTestId('drawer-wordmark').parentElement!;
    const logo = row.querySelector('img')!;
    expect(logo.className).toContain('h-10');
    expect(logo.className).not.toContain('h-12');
  });

  it('draws each child a short thin elbow, not a long branch', async () => {
    setup(true);
    const { screen } = await import('@testing-library/react');
    const connectors = screen.getAllByTestId('drawer-connector');
    expect(connectors.length).toBeGreaterThanOrEqual(2);
    for (const c of connectors) {
      expect(c.tagName.toLowerCase()).toBe('svg');
      expect(c.getAttribute('stroke')).toBe('currentColor');
      expect(c.getAttribute('stroke-width')).toBe('1.5');
      expect(c.getAttribute('preserveAspectRatio')).toBeNull();
      const cls = c.getAttribute('class')!;
      expect(cls).toContain('h-[18px]');
      expect(cls).toContain('w-[14px]');
      expect(cls).not.toMatch(/h-\[calc\(50%\+/);
      expect(c.querySelector('path')!.getAttribute('d')).toBe('M1.5 0 V11 Q1.5 16.5 7 16.5 H13');
    }
  });
});

describe('MobileNavChrome menu button', () => {
  it('is visually hidden (edge swipe opens the drawer) but stays reachable by keyboard', async () => {
    setup(false);
    const { screen } = await import('@testing-library/react');
    const btn = screen.getByRole('button', { name: 'Open menu' });
    // An invisible left-edge tab: no visible hamburger, but it shows on focus.
    expect(btn.className).toContain('opacity-0');
    expect(btn.className).toContain('focus-visible:opacity-100');
  });
});

describe('MobileNavChrome drawer redesign', () => {
  it('has a hand-inked rule under the logo row and marks the selected row with a soft fill, no underline', async () => {
    setup(true);
    const { screen } = await import('@testing-library/react');
    const divider = screen.getByTestId('drawer-header-divider');
    expect(divider.querySelector('[data-testid="doodle-rule"]')).not.toBeNull();
    expect(divider.className).not.toContain('border-t');
    expect(divider.previousElementSibling).toBe(screen.getByTestId('drawer-wordmark').parentElement);
    const day = screen.getAllByText(/^Day$/)[0].closest('button')!;
    expect(day).toHaveAttribute('aria-current', 'true');
    expect(day.className).toContain('rounded-full');
    expect(day.className).not.toContain('bg-foreground/[0.09]');
    expect(day.querySelector('[data-testid="doodle-underline"]')).toBeNull();
    expect(day.className).toContain('bg-primary/10');
    expect(day.querySelector('[data-testid="nav-label"]')!.className).toContain('font-semibold');
    expect(day.className).not.toContain('glass-thin');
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
