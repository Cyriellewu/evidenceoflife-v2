import { useCallback, useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';

/** 'saved' = on the account; 'local' = this device only (demo / signed out); 'failed' = not saved. */
export type SaveOutcome = 'saved' | 'local' | 'failed';
type CueState = 'idle' | 'saving' | SaveOutcome;

const SHOW_MS = 2000;

/**
 * Settings apply instantly; this tracks the write behind a change so a quiet
 * "Saved" can confirm it took (and a failure is not silent).
 */
export function useSaveCue() {
  const [state, setState] = useState<CueState>('idle');
  const seq = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);

  const track = useCallback((write: Promise<SaveOutcome | boolean | void>) => {
    const id = ++seq.current;
    clearTimeout(timer.current);
    setState('saving');
    void Promise.resolve(write)
      .then(
        (r): SaveOutcome => (r === false ? 'failed' : r === true || !r ? 'saved' : r),
        (): SaveOutcome => 'failed',
      )
      .then(outcome => {
        if (id !== seq.current) return; // a newer change owns the cue
        setState(outcome);
        // A failure stays until the next change; success fades.
        if (outcome !== 'failed') timer.current = setTimeout(() => setState('idle'), SHOW_MS);
      });
  }, []);

  return { state, track };
}

export function SaveCue({ state, zh }: { state: CueState; zh: boolean }) {
  const text =
    state === 'saving' ? (zh ? '保存中…' : 'Saving…')
    : state === 'saved' || state === 'local' ? (zh ? '已保存' : 'Saved')
    : state === 'failed' ? (zh ? '没保存上，再改一次试试' : "Couldn't save, try again")
    : '';
  return (
    <span
      role="status"
      aria-live="polite"
      data-testid="save-cue"
      data-state={state}
      className={`inline-flex items-center gap-1 text-footnote transition-opacity duration-300 ${
        state === 'failed' ? 'text-destructive' : 'text-muted-foreground'
      } ${text ? 'opacity-100' : 'opacity-0'}`}
    >
      {(state === 'saved' || state === 'local') && <Check size={12} aria-hidden />}
      {text}
    </span>
  );
}
