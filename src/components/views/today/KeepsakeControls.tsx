import { Scissors, ShieldCheck, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { KEEPSAKE_NOTE_KEYS, keepsakeProgressKey, type KeepsakeConsentKind, type KeepsakeNote } from '@/lib/keepsakeCapture';
import type { SegmentProgress } from '@/lib/sticker/segment';

/** Sits by the draft's one photo: cut the object out and keep it as a sticker. */
export function KeepsakeCutButton({ label, hint, onCut }: { label: string; hint: string; onCut: () => void }) {
  return (
    <button
      type="button"
      data-testid="keepsake-cut"
      aria-label={label}
      title={hint}
      onClick={onCut}
      className="flex h-11 min-w-11 flex-shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[hsl(var(--surface-inset))] px-3 text-footnote text-foreground/85 transition-colors hover:text-foreground"
    >
      <Scissors size={16} aria-hidden />
      <span>{label}</span>
    </button>
  );
}

/** Quiet opt-in: cut out a single attached photo automatically. Remembered on this device. */
export function KeepsakeAutoSwitch({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label data-testid="keepsake-auto" title={hint} className="flex h-11 cursor-pointer items-center gap-2 text-footnote text-muted-foreground">
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
      <span>{label}</span>
    </label>
  );
}

/** Inline, non-blocking status of a cut-out: the one-time notice, the progress, a note when the photo stays a photo. */
export function KeepsakeStatus({ t, pendingKind, busy, note, onConfirm, onCancel }: {
  t: (key: string) => string;
  pendingKind: KeepsakeConsentKind | null;
  busy: SegmentProgress | 'reading' | null;
  note: KeepsakeNote | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (pendingKind) {
    const server = pendingKind === 'server';
    const Icon = server ? ShieldCheck : Download;
    return (
      <div data-testid="keepsake-confirm" role="group" aria-label={t('recap.keep')} className="px-2.5 pt-2.5">
        <div className="flex flex-col gap-3 rounded-2xl bg-[hsl(var(--surface-inset))] p-3">
          <div className="flex items-start gap-2.5">
            <Icon size={18} aria-hidden className="mt-0.5 flex-shrink-0 text-muted-foreground" />
            <div className="min-w-0">
              <p className="text-footnote font-medium text-foreground">{t(server ? 'recap.keepSendTitle' : 'recap.keepModelTitle')}</p>
              <p className="mt-0.5 text-caption text-muted-foreground">{t(server ? 'recap.keepSendBody' : 'recap.keepConfirm')}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={onConfirm} className="h-11 rounded-full px-4 text-footnote">{t(server ? 'recap.keepSend' : 'recap.keepContinue')}</Button>
            <Button type="button" variant="ghost" onClick={onCancel} className="h-11 rounded-full px-4 text-footnote text-muted-foreground">{t('recap.keepCancel')}</Button>
          </div>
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
          <p className="min-w-0 text-foreground/85">{t(keepsakeProgressKey(p))}{pct !== null ? ` ${pct}%` : ''}</p>
          <button type="button" onClick={onCancel} className="flex h-11 flex-shrink-0 items-center px-2 text-muted-foreground hover:text-foreground">{t('recap.keepCancel')}</button>
        </div>
        <p className="text-caption text-muted-foreground">{t('recap.keepBackground')}</p>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className={pct === null ? 'h-full w-1/3 rounded-full bg-primary motion-safe:animate-pulse' : 'h-full rounded-full bg-primary'}
            style={pct === null ? undefined : { width: `${pct}%` }}
          />
        </div>
      </div>
    );
  }
  if (note) {
    return <p data-testid="keepsake-fallback" data-note={note} role="status" className="px-3 pt-2.5 text-footnote text-muted-foreground">{t(KEEPSAKE_NOTE_KEYS[note])}</p>;
  }
  return null;
}
