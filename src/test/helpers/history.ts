/**
 * Resolves after the next `count` popstate events on window.
 *
 * jsdom runs history.back()/forward()/go() on two chained timer tasks before it
 * fires popstate, so a fixed sleep after calling them races the traversal: when
 * the event loop is stalled (full suite, many workers) the sleep's timer can
 * expire and run before the second hop, and the test asserts on the old entry.
 * Start waiting BEFORE triggering the traversal.
 */
export function nextPopstate(count = 1): Promise<void> {
  return new Promise<void>((resolve) => {
    let seen = 0;
    const onPop = () => {
      seen += 1;
      if (seen < count) return;
      window.removeEventListener('popstate', onPop);
      resolve();
    };
    window.addEventListener('popstate', onPop);
  });
}

/** Moves through history like Back (-1) / Forward (+1) and waits until it has happened. */
export function traverseHistory(delta: number, popstates = 1): Promise<void> {
  const done = nextPopstate(popstates);
  window.history.go(delta);
  return done;
}
