import { Scissors } from 'lucide-react';
import { cn } from '@/lib/utils';
import { keepsakeProgressKey } from '@/lib/keepsakeCapture';
import type { SegmentProgress } from '@/lib/sticker/segment';

/** The composer's "Cut out" mode switch: the next photo becomes a keepsake sticker. */
export function KeepsakeToggle({ on, disabled, label, hint, onToggle }: {
  on: boolean;
  disabled?: boolean;
  label: string;
  hint: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      data-testid="keepsake-toggle"
      aria-pressed={on}
      disabled={disabled}
      aria-label={label}
      title={hint}
      onClick={onToggle}
      className={cn(
        'flex h-11 min-w-11 flex-shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full text-footnote transition-colors disabled:opacity-40',
        on
          ? 'bg-primary/15 px-3 text-primary'
          : 'text-muted-foreground hover:bg-[hsl(var(--surface-soft-hover))] hover:text-foreground',
      )}
    >
      <Scissors size={18} aria-hidden />
      {/* The label shows while the mode is on; at rest it is an icon so the composer keeps its width. */}
      {on && <span>{label}</span>}
    </button>
  );
}

/** Inline, non-blocking status of a cut-out: the one-time download question, the progress, a fallback note. */
export function KeepsakeStatus({ t, pending, busy, fellBack, onConfirm, onCancel }: {
  t: (key: string) => string;
  pending: boolean;
  busy: SegmentProgress | 'reading' | null;
  fellBack: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (pending) {
    return (
      <div data-testid="keepsake-confirm" role="group" aria-label={t('recap.keep')} className="flex flex-col gap-2 px-3 pt-2.5 text-footnote">
        <p className="text-foreground/85">{t('recap.keepConfirm')}</p>
        <div className="flex gap-2">
          <button type="button" onClick={onConfirm} className="h-11 rounded-full bg-primary px-4 text-footnote font-medium text-primary-foreground">{t('recap.keepContinue')}</button>
          <button type="button" onClick={onCancel} className="h-11 rounded-full px-4 text-footnote text-muted-foreground hover:text-foreground">{t('recap.keepCancel')}</button>
        </div>
      </div>
    );
  }
  if (busy) {
    const p = busy === 'reading' ? null : busy;
    const pct = p?.phase === 'downloading-model' ? p.percent : null;
    return (
      <div data-testid="keepsake-progress" role="status" aria-live="polite" className="flex flex-col gap-1.5 px-3 pt-2.5 text-footnote">
        <div className="flex items-center justify-between gap-2">
          <p className="min-w-0 truncate text-foreground/85">{t(keepsakeProgressKey(p))}{pct !== null ? ` ${pct}%` : ''}</p>
          <button type="button" onClick={onCancel} className="flex h-11 flex-shrink-0 items-center px-2 text-muted-foreground hover:text-foreground">{t('recap.keepCancel')}</button>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className={pct === null ? 'h-full w-1/3 rounded-full bg-primary motion-safe:animate-pulse' : 'h-full rounded-full bg-primary'}
            style={pct === null ? undefined : { width: `${pct}%` }}
          />
        </div>
      </div>
    );
  }
  if (fellBack) {
    return <p data-testid="keepsake-fallback" role="status" className="px-3 pt-2.5 text-footnote text-muted-foreground">{t('recap.keepNoObject')}</p>;
  }
  return null;
}
