// Live pane-swipe progress shared between the swipe hook and the switcher, so
// the thumb tracks the finger while swiping content. null = not swiping.

let value: number | null = null;
const listeners = new Set<() => void>();

export function setPaneProgress(next: number | null) {
  if (next === value) return;
  value = next;
  listeners.forEach(l => l());
}

export function subscribePaneProgress(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getPaneProgress(): number | null {
  return value;
}
