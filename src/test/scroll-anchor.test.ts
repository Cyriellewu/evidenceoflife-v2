import { describe, expect, it, vi } from 'vitest';
import { scrollAnchorWithinContainers } from '@/lib/scrollAnchor';

function box(el: HTMLElement, top: number, scrollHeight: number, clientHeight: number) {
  el.getBoundingClientRect = () => ({ top, bottom: top + clientHeight, left: 0, right: 0, width: 0, height: clientHeight, x: 0, y: top, toJSON: () => ({}) });
  Object.defineProperty(el, 'scrollHeight', { value: scrollHeight, configurable: true });
  Object.defineProperty(el, 'clientHeight', { value: clientHeight, configurable: true });
}

describe('scrollAnchorWithinContainers', () => {
  it('scrolls the scrollable ancestor to the anchor and never the document', () => {
    const main = document.createElement('main');
    main.style.overflowY = 'auto';
    const anchor = document.createElement('div');
    main.appendChild(anchor);
    document.body.appendChild(main);
    box(main, 50, 2000, 700);
    box(anchor, 650, 0, 0);
    const intoView = vi.fn();
    anchor.scrollIntoView = intoView;
    const docScroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    scrollAnchorWithinContainers(anchor);

    expect(main.scrollTop).toBe(600);
    expect(intoView).not.toHaveBeenCalled();
    expect(docScroll).not.toHaveBeenCalled();
    expect(document.documentElement.scrollTop).toBe(0);
    main.remove();
  });
});
