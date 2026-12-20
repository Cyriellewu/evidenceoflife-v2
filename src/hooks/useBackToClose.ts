import { useCallback, useEffect, useId, useRef, useState } from 'react';

/**
 * One rule for Back, everywhere (owner, 2026-12: "every time, the back level is
 * different"): Back undoes exactly the last thing you opened. An open layer (a
 * sub-page, a card, a dialog, a sheet, the photo viewer) owns ONE history
 * entry; browser Back, the phone's edge swipe and the in-app back word all
 * close that layer and land on whatever it was opened from. Only with no layer
 * open does Back reach the tabs (useTabNavigation) and, on a phone, the edge
 * swipe open the nav drawer (MobileNavChrome).
 */

/** Layers open right now (field → key), so the edge swipe knows there is somewhere to go back to. */
const openLayers = new Map<string, string>();
/** Every field a layer has used; stale ones are stripped from new entries. */
const knownFields = new Set<string>();
/** Bumped on every entry this module or the tab hook pushes. */
let pushSeq = 0;
let lastPopAt = -Infinity;
/** history.back() calls this module made to drop a closed layer's entry, not yet answered by a popstate. */
let ownBacks = 0;
/** Drops decided after the commit (dropEntry) that have not run yet. */
let pendingDrops = 0;
/** Pushes held while a drop is pending, so a new layer's entry is never the one popped. */
let queuedPushes: Array<() => void> = [];
const popKinds = new WeakMap<Event, boolean>();

function flushPushes() {
  if (ownBacks > 0 || pendingDrops > 0 || queuedPushes.length === 0) return;
  const queue = queuedPushes;
  queuedPushes = [];
  queue.forEach((push) => push());
}

/**
 * True for the popstate of our own history.back() that only dropped a closed
 * layer's entry: listeners (layers, tabs) ignore it, nothing else changed.
 */
export function isOwnPopstate(e: Event): boolean {
  let own = popKinds.get(e);
  if (own === undefined) {
    own = ownBacks > 0;
    if (own) ownBacks -= 1;
    popKinds.set(e, own);
    if (own) window.setTimeout(flushPushes, 0);
  }
  return own;
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', (e) => { lastPopAt = performance.now(); isOwnPopstate(e); }, true);
}

/** True while any back-closable layer is open. */
export function hasBackLayer(): boolean {
  return openLayers.size > 0;
}

/** performance.now() of the last popstate (browser Back, a native swipe, or ours). */
export function lastPopstateAt(): number {
  return lastPopAt;
}

/** The landing page embeds the demo in an iframe (?embed=1); its history is the parent page's. */
export function backNavAllowed(): boolean {
  try {
    return new URLSearchParams(window.location.search).get('embed') !== '1';
  } catch {
    return false;
  }
}

function currentState(): Record<string, unknown> {
  return ((typeof window !== 'undefined' && window.history.state) || {}) as Record<string, unknown>;
}

/** A copy of `state` without markers of layers that are no longer open (they would make a later Back dead). */
export function withoutClosedLayers(state: Record<string, unknown>): Record<string, unknown> {
  const next = { ...state };
  for (const field of knownFields) {
    if (field in next && openLayers.get(field) !== next[field]) delete next[field];
  }
  return next;
}

/** Push one entry on top of the current one (keeps React Router's idx counting). */
export function pushHistoryEntry(extra: Record<string, unknown>) {
  const push = () => {
    const state = withoutClosedLayers(currentState());
    const idx = typeof state.idx === 'number' ? state.idx + 1 : undefined;
    window.history.pushState({ ...state, ...(idx !== undefined ? { idx } : {}), ...extra }, '');
    pushSeq += 1;
  };
  // A layer that just closed is about to pop its entry: push after that, or
  // the pop would land on (and close) the new layer (photo viewer → postcard).
  if (ownBacks > 0 || pendingDrops > 0) queuedPushes.push(push);
  else push();
}

function without(state: Record<string, unknown>, field: string) {
  const rest = { ...state };
  delete rest[field];
  return rest;
}

/**
 * A layer was closed from the UI (or unmounted) while its entry may still be on
 * top: pop it, so the next Back is not dead. Decided after the commit, because
 * the same commit may also have opened another layer or changed the tab; then
 * popping would close that instead, so the marker is only dropped and the
 * entry stays as the page's history.
 */
function dropEntry(field: string, key: string) {
  const seq = pushSeq;
  const snapshot = JSON.stringify(without(currentState(), field));
  pendingDrops += 1;
  window.setTimeout(() => {
    pendingDrops = Math.max(0, pendingDrops - 1);
    try {
      const state = currentState();
      // Still (or again) open, e.g. React StrictMode re-running effects.
      if (state[field] !== key || openLayers.get(field) === key) return;
      if (pushSeq !== seq || JSON.stringify(without(state, field)) !== snapshot) {
        window.history.replaceState(without(state, field), '');
        return;
      }
      ownBacks += 1;
      window.history.back();
      // No popstate (nothing to go back to, a sandboxed frame): don't hold pushes forever.
      window.setTimeout(() => {
        if (ownBacks > 0) { ownBacks = 0; flushPushes(); }
      }, 1000);
    } catch {
      /* sandboxed frames */
    } finally {
      flushPushes();
    }
  }, 0);
}

/**
 * Sub-pages and cards are React state, not routes, so without this Back
 * skipped them and left the app. While `openKey` is set this keeps one history
 * entry for it: Back pops that entry and calls `close`, so you land on the
 * parent. Closing from the UI drops the entry again, so Back never "reopens"
 * nothing or needs pressing twice.
 *
 * `field` names this layer in history.state; nested layers each use their own
 * field (omit it for a unique one per component instance). `holdKey` is what
 * else changes the page (Index passes the active tab): if it changes in the
 * same commit that closes the layer, the entry is kept as that tab's history.
 */
export function useBackToClose({
  field: fieldProp,
  openKey,
  close,
  enabled: enabledProp = true,
  holdKey,
}: {
  field?: string;
  openKey: string | null;
  close: () => void;
  enabled?: boolean;
  holdKey?: string;
}) {
  const autoId = useId();
  const field = fieldProp ?? `eolLayer${autoId.replace(/[^a-zA-Z0-9]/g, '')}`;
  const enabled = enabledProp && backNavAllowed();
  const closeRef = useRef(close);
  closeRef.current = close;
  const openRef = useRef<string | null>(openKey);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const lastKey = useRef<string | null>(null);
  const lastHold = useRef(holdKey);
  const fromPop = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    const onPop = (e: PopStateEvent) => {
      if (isOwnPopstate(e)) return;
      const open = openRef.current;
      if (!open) return;
      const state = e.state as Record<string, unknown> | null;
      if (state?.[field] === open) return;
      fromPop.current = true;
      if (openLayers.get(field) === open) openLayers.delete(field);
      closeRef.current();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [enabled, field]);

  useEffect(() => {
    openRef.current = openKey;
    const prev = lastKey.current;
    const holdChanged = lastHold.current !== holdKey;
    lastKey.current = openKey;
    lastHold.current = holdKey;
    if (!enabled) return;
    knownFields.add(field);
    if (openKey) openLayers.set(field, openKey);
    else if (prev && openLayers.get(field) === prev) openLayers.delete(field);
    if (prev === openKey) return;
    if (fromPop.current) {
      fromPop.current = false;
      return;
    }
    try {
      const state = currentState();
      if (openKey && !prev) {
        // A marker left on the page's entry by an earlier, unmounted copy of
        // this layer would make Back land "still open": clear it first.
        if (field in state) window.history.replaceState(without(state, field), '');
        pushHistoryEntry({ [field]: openKey });
      } else if (openKey && prev) {
        // Switched within the layer (Deadlines → Habits): same entry.
        window.history.replaceState({ ...state, [field]: openKey }, '');
      } else if (prev && state[field] === prev) {
        // Closed from the UI while our entry is on top.
        if (holdChanged) window.history.replaceState(without(state, field), '');
        else dropEntry(field, prev);
      }
    } catch {
      /* sandboxed frames */
    }
  }, [openKey, holdKey, enabled, field]);

  // Unmounted while open (a conditionally rendered overlay closing): same as closing from the UI.
  useEffect(() => () => {
    const open = openRef.current;
    if (!open || !enabledRef.current) return;
    if (openLayers.get(field) === open) openLayers.delete(field);
    dropEntry(field, open);
  }, [field]);
}

/** For an overlay that is only rendered while open (`{x && <Overlay onClose />}`): Back calls `close`. */
export function useBackToCloseWhileMounted(close: () => void, enabled = true) {
  useBackToClose({ openKey: 'open', close, enabled });
}

type OpenProps = { open?: boolean; defaultOpen?: boolean; onOpenChange?: (open: boolean) => void };

/**
 * For dialog/sheet/drawer roots (src/components/ui): makes every one of them a
 * back-closable layer, controlled or not, so Back closes the dialog instead of
 * leaving the app or switching the page underneath it.
 */
export function useBackClosableRoot<P extends OpenProps>(props: P): P {
  const { open: openProp, defaultOpen, onOpenChange: onOpenChangeProp } = props;
  const controlled = openProp !== undefined;
  const [inner, setInner] = useState(!!defaultOpen);
  const open = controlled ? !!openProp : inner;
  const onChangeRef = useRef(onOpenChangeProp);
  onChangeRef.current = onOpenChangeProp;
  const onOpenChange = useCallback((next: boolean) => {
    if (!controlled) setInner(next);
    onChangeRef.current?.(next);
  }, [controlled]);
  useBackToClose({
    openKey: open ? 'open' : null,
    close: () => onOpenChange(false),
    // A controlled dialog nobody can close (no onOpenChange) keeps no entry.
    enabled: !controlled || !!onOpenChangeProp,
  });
  return { ...props, open, defaultOpen: undefined, onOpenChange };
}

/** For tests: forget registered layers between cases. */
export function resetBackLayersForTests() {
  openLayers.clear();
  knownFields.clear();
  pushSeq = 0;
  lastPopAt = -Infinity;
  ownBacks = 0;
  pendingDrops = 0;
  queuedPushes = [];
}
