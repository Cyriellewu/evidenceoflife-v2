import { useEffect, useRef, type MouseEvent } from 'react';
import { cn } from '@/lib/utils';
import { StorageImage } from '@/components/StorageImage';
import { DoodleX } from '@/components/DoodleCircle';
import { useBackToCloseWhileMounted } from '@/hooks/useBackToClose';

/**
 * The one full-screen photo viewer. Tapping the backdrop (anywhere that is not
 * the photo or a thumbnail) or pressing Escape closes it. The close button is a
 * small doodle X kept for keyboard and screen-reader users. Photos load through
 * StorageImage, so private photos keep using signed URLs.
 */
export function PhotoLightbox({
  photos,
  index = 0,
  onIndexChange,
  onClose,
  closeLabel = 'Close',
  className,
  kind = 'photo',
  action,
  note,
}: {
  photos: string[];
  index?: number;
  onIndexChange?: (index: number) => void;
  onClose: () => void;
  closeLabel?: string;
  /** Override the stacking class (default z-[260]). */
  className?: string;
  /** 'sticker': a cut-out keepsake, shown on a paper-toned backdrop so its edge reads. */
  kind?: 'photo' | 'sticker';
  /** One optional action button under the photo (e.g. "Postcard"). Tapping it does not close the viewer by itself. */
  action?: { label: string; onClick: () => void; testId?: string };
  /** A quiet handwritten line in the action's place (e.g. "Main photo"), when there is no action. */
  note?: string;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  // Back (browser, phone swipe) closes the viewer, not the page under it.
  useBackToCloseWhileMounted(onClose);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCloseRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const onBackdrop = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-lightbox-keep]')) return;
    onClose();
  };

  const current = photos[Math.min(Math.max(index, 0), photos.length - 1)];
  if (!current) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="photo-lightbox"
      data-kind={kind === 'sticker' ? 'sticker' : undefined}
      className={cn(
        'fixed inset-0 z-[260] flex flex-col items-center justify-center gap-3 p-4 backdrop-blur-sm animate-fade-in',
        kind === 'sticker' ? 'bg-[hsl(var(--surface-cream-shell))] dark:bg-[hsl(var(--surface-cream-shell-dark))]' : 'bg-background/95',
        className,
      )}
      onClick={onBackdrop}
    >
      <button
        ref={closeRef}
        type="button"
        onClick={onClose}
        aria-label={closeLabel}
        className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10 flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <DoodleX animate className="doodle-x-in h-4 w-4" />
      </button>
      <StorageImage
        data-lightbox-keep
        src={current}
        alt=""
        className="doodle-lightbox-photo max-h-[78vh] max-w-[92vw] rounded-xl object-contain"
      />
      {action && (
        <button
          type="button"
          data-lightbox-keep
          data-testid={action.testId ?? 'postcard-open'}
          onClick={action.onClick}
          className="flex min-h-11 items-center rounded-full px-4 font-handwriting text-subhead text-muted-foreground underline decoration-dotted underline-offset-4 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {action.label}
        </button>
      )}
      {!action && note && (
        <p data-lightbox-keep data-testid="lightbox-main-note" className="flex min-h-11 items-center px-4 font-handwriting text-subhead text-muted-foreground/70">
          {note}
        </p>
      )}
      {photos.length > 1 && (
        <div data-lightbox-keep className="flex max-w-full gap-2 overflow-x-auto rounded-full bg-background/75 px-2 py-2 shadow-sm">
          {photos.map((photo, i) => (
            <button
              key={`${photo}-${i}`}
              type="button"
              onClick={() => onIndexChange?.(i)}
              aria-label={`${i + 1} / ${photos.length}`}
              className={cn(
                'h-10 w-10 flex-shrink-0 overflow-hidden rounded-xl border transition-opacity',
                i === index ? 'border-primary opacity-100' : 'border-border/50 opacity-60 hover:opacity-90',
              )}
            >
              <StorageImage src={photo} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
