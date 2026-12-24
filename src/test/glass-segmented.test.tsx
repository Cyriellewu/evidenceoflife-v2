import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SlidingSegmented } from '@/components/SlidingSegmented';
import { SheetSwitcher } from '@/components/sheet/SheetSwitcher';

let reduce = false;

beforeEach(() => {
  reduce = false;
  window.matchMedia = ((query: string) => ({
    get matches() { return reduce && query.includes('reduce'); },
    media: query, onchange: null,
    addListener: () => {}, removeListener: () => {},
    addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true,
  })) as unknown as typeof window.matchMedia;
  // jsdom has no layout: give every button a width so the thumb can be placed.
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get() { return 60; } });
  Object.defineProperty(HTMLElement.prototype, 'offsetLeft', { configurable: true, get() { return 0; } });
});
afterEach(() => {
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).offsetWidth;
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).offsetLeft;
});

function setup(onSelect = vi.fn(), value = 'a') {
  render(
    <SlidingSegmented
      ariaLabel="Demo"
      value={value}
      options={[
        { value: 'a', label: 'Alpha', onSelect: () => onSelect('a') },
        { value: 'b', label: 'Beta', onSelect: () => onSelect('b') },
        { value: 'c', label: 'Gamma', onSelect: () => onSelect('c') },
      ]}
    />,
  );
  return onSelect;
}

describe('shared segmented control', () => {
  it('is ink on the page by default (a sliding pen stroke, no glass pill) and scrolls when it overflows', () => {
    setup();
    const root = screen.getByRole('tablist', { name: 'Demo' });
    expect(root).toHaveAttribute('data-variant', 'ink');
    expect(root.className).not.toMatch(/glass|rounded-full/);
    expect(screen.getByTestId('sliding-ink')).toBeTruthy();
    expect(root.className).toContain('overflow-x-auto');
    expect(root.className).toContain('max-w-full');
    expect(screen.getByTestId('sliding-thumb')).toBeTruthy();
  });

  it('keeps tab roles and selection semantics', () => {
    const onSelect = setup();
    expect(screen.getAllByRole('tab')).toHaveLength(3);
    expect(screen.getByRole('tab', { name: 'Alpha' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: 'Gamma' }));
    expect(onSelect).toHaveBeenCalledWith('c');
  });

  it('slides the thumb with an easing transition, and not at all under reduced motion', () => {
    const { rerender } = render(
      <SlidingSegmented ariaLabel="x" value="a" options={[{ value: 'a', label: 'A', onSelect: () => {} }, { value: 'b', label: 'B', onSelect: () => {} }]} />,
    );
    const thumb = screen.getByTestId('sliding-thumb');
    rerender(
      <SlidingSegmented ariaLabel="x" value="b" options={[{ value: 'a', label: 'A', onSelect: () => {} }, { value: 'b', label: 'B', onSelect: () => {} }]} />,
    );
    expect(thumb.style.transition).toContain('transform');
    reduce = true;
    rerender(
      <SlidingSegmented ariaLabel="x" value="a" options={[{ value: 'a', label: 'A', onSelect: () => {} }, { value: 'b', label: 'B', onSelect: () => {} }]} />,
    );
    expect(thumb.style.transition).toBe('none');
  });

  it('variant="glass" keeps the floating glass pill (phone Today dock)', () => {
    render(<SlidingSegmented variant="glass" ariaLabel="g" value="a" options={[{ value: 'a', label: 'A', onSelect: () => {} }, { value: 'b', label: 'B', onSelect: () => {} }]} />);
    const root = screen.getByRole('tablist', { name: 'g' });
    expect(root.className).toContain('glass-thin');
    expect(screen.queryByTestId('sliding-ink')).toBeNull();
  });

  it('SheetSwitcher (Deadlines / Habits) is the slashed word pair, not the underline ink (owner, 2026-12-24)', () => {
    const onChange = vi.fn();
    render(<SheetSwitcher options={[{ key: 'dues', label: 'Deadlines' }, { key: 'habits', label: 'Habits' }]} value="dues" onChange={onChange} />);
    const list = screen.getByRole('tablist');
    expect(list).not.toHaveAttribute('data-variant');
    expect(list.className).toContain('font-handwriting');
    expect(list).toHaveTextContent('Deadlines/Habits');
    expect(screen.queryByTestId('sliding-ink')).toBeNull();
    expect(screen.getByRole('tab', { name: 'Deadlines' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Habits' }).className).toContain('text-muted-foreground');
    fireEvent.click(screen.getByRole('tab', { name: 'Habits' }));
    expect(onChange).toHaveBeenCalledWith('habits');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Deadlines' }), { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith('habits');
  });
});

describe('SlidingSegmented overflow scroll stays inside the track', () => {
  it('scrolls only the track horizontally and never calls scrollIntoView (which also scrolled the page)', () => {
    const intoView = vi.fn();
    const origIntoView = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = intoView;
    // Buttons at 0, 60, 120 (60px wide each) in a 100px-wide track that is 180px long.
    Object.defineProperty(HTMLElement.prototype, 'offsetLeft', {
      configurable: true,
      get(this: HTMLElement) { return Number(this.dataset.idx ?? 0) * 60; },
    });
    const scrollTo = vi.fn();
    const origScrollTo = HTMLElement.prototype.scrollTo;
    HTMLElement.prototype.scrollTo = scrollTo as unknown as typeof HTMLElement.prototype.scrollTo;
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', { configurable: true, get() { return 180; } });
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return 100; } });
    try {
      const opts = ['a', 'b', 'c'].map(v => ({ value: v, label: v.toUpperCase(), onSelect: () => {} }));
      const { rerender } = render(<SlidingSegmented ariaLabel="x" value="a" options={opts} />);
      screen.getAllByRole('tab').forEach((b, i) => { (b as HTMLElement).dataset.idx = String(i); });
      rerender(<SlidingSegmented ariaLabel="x" value="c" options={opts} />);
      expect(intoView).not.toHaveBeenCalled();
      // "C" spans 120..180, so the track scrolls to 180 - 100 = 80.
      expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ left: 80 }));
      expect(scrollTo.mock.calls.every(([arg]) => !('top' in (arg as object)))).toBe(true);
    } finally {
      Element.prototype.scrollIntoView = origIntoView;
      HTMLElement.prototype.scrollTo = origScrollTo;
      delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollWidth;
      delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
    }
  });
});
