/**
 * The "about how long?" choice for each running session, kept on this device
 * only (localStorage, like the pause store). No database column: the target is
 * a nudge for the running timer, not a record. An entry belongs to one session
 * (the task id plus its start); a new session starts from the default again.
 */
import { useCallback, useEffect, useState } from 'react';
import { defaultTargetMin } from '@/lib/focusTarget';

const STORAGE_KEY = 'focus-targets';
const CHANGE_EVENT = 'eol:focus-target-change';
const MAX_ENTRIES = 40;

/** `min` 0 = open (no target). */
interface Entry { start: number; min: number }

function load(): Record<string, Entry> {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (raw) return JSON.parse(raw) as Record<string, Entry>;
  } catch {
    // malformed or blocked → start empty
  }
  return {};
}

const entries: Record<string, Entry> = load();

function persist() {
  const keys = Object.keys(entries);
  if (keys.length > MAX_ENTRIES) {
    keys.sort((a, b) => entries[a].start - entries[b].start);
    for (const k of keys.slice(0, keys.length - MAX_ENTRIES)) delete entries[k];
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // private mode / quota: keep in memory
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CHANGE_EVENT));
}

const startMs = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? t : null;
};

/** The chosen target for this session: minutes, `null` = open, `undefined` = not chosen. */
export function readFocusTarget(todoId: string, startedAtISO: string | null | undefined): number | null | undefined {
  const e = entries[todoId];
  const s = startMs(startedAtISO);
  if (!e || s == null || e.start !== s) return undefined;
  return e.min > 0 ? e.min : null;
}

export function writeFocusTarget(todoId: string, startedAtISO: string | null | undefined, min: number | null): void {
  const s = startMs(startedAtISO);
  if (s == null) return;
  entries[todoId] = { start: s, min: min ?? 0 };
  persist();
}

/** The start was corrected: the session's target follows it. */
export function moveFocusTargetStart(todoId: string, fromISO: string | null | undefined, toISO: string): void {
  const e = entries[todoId];
  const from = startMs(fromISO);
  const to = startMs(toISO);
  if (!e || from == null || to == null || e.start !== from) return;
  entries[todoId] = { ...e, start: to };
  persist();
}

/** Tests only. */
export function resetFocusTargetsForTests(): void {
  for (const k of Object.keys(entries)) delete entries[k];
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
}

/**
 * The running session's target. `chosen` is false until the person taps a chip;
 * until then the target is the task's planned length, else 25 min.
 */
export function useFocusTarget(todo: { id: string; timer_started_at: string | null; plan_started_at?: string | null; plan_ended_at?: string | null }) {
  const [, setVersion] = useState(0);
  useEffect(() => {
    const on = () => setVersion(v => v + 1);
    window.addEventListener(CHANGE_EVENT, on);
    return () => window.removeEventListener(CHANGE_EVENT, on);
  }, []);
  const stored = readFocusTarget(todo.id, todo.timer_started_at);
  const target = stored === undefined ? defaultTargetMin(todo) : stored;
  const setTarget = useCallback(
    (min: number | null) => writeFocusTarget(todo.id, todo.timer_started_at, min),
    [todo.id, todo.timer_started_at],
  );
  return { target, chosen: stored !== undefined, setTarget };
}
