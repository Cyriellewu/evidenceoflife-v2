/**
 * Scroll `anchor` to the top of its nearest scrollable ancestors, never the
 * document itself. `Element.scrollIntoView` also scrolls <html>, which slides
 * the whole `h-screen` app shell up and takes the sticky top bar (and the
 * Calendar view switcher inside it) off screen, with nothing to scroll it back.
 */
export function scrollAnchorWithinContainers(
  anchor: HTMLElement,
  /** Pixels at the top of a scroller covered by something sticky (the anchor lands just below them). */
  topInset: (scroller: HTMLElement) => number = () => 0,
): void {
  let el: HTMLElement | null = anchor.parentElement;
  while (el && el !== document.body && el !== document.documentElement) {
    const { overflowY } = getComputedStyle(el);
    if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight) {
      const delta = anchor.getBoundingClientRect().top - el.getBoundingClientRect().top - topInset(el);
      el.scrollTop += delta;
    }
    el = el.parentElement;
  }
}
