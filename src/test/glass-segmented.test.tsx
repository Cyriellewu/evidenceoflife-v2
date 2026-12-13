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

describe('shared glass segmented control', () => {
  it('is a translucent glass pill that scrolls horizontally when it overflows', () => {
    setup();
    const root = screen.getByRole('tablist', { name: 'Demo' });
    expect(root.className).toContain('glass-thin'); // blur + token background + border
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

  it('SheetSwitcher (Notes / Links, Deadlines / Habits) now uses it', () => {
    const onChange = vi.fn();
    render(<SheetSwitcher options={[{ key: 'notes', label: 'Notes' }, { key: 'links', label: 'Links' }]} value="notes" onChange={onChange} />);
    expect(screen.getByRole('tablist').className).toContain('glass-thin');
    fireEvent.click(screen.getByRole('tab', { name: 'Links' }));
    expect(onChange).toHaveBeenCalledWith('links');
  });
});
