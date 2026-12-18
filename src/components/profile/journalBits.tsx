import { cn } from '@/lib/utils';
import { postmarkTiltFor } from '@/components/views/PostmarkAlbumView';

/** A deterministic crooked angle for a print, from its id: about -6..6 degrees, never flat. */
export function printTiltFor(id: string): number {
  return Math.round(postmarkTiltFor(id) * 0.8 * 10) / 10;
}

/**
 * A short strip of washi tape with torn ends, holding a print on the page.
 * Not a sticker: a faint primary tint. Absolutely positioned, so put it in a `relative` box.
 */
export function WashiTape({ className, rotate = -3 }: { className?: string; rotate?: number }) {
  return (
    <span
      aria-hidden="true"
      data-testid="washi-tape"
      className={cn('pointer-events-none absolute z-10 block h-3.5 w-14 bg-primary/20', className)}
      style={{
        transform: `rotate(${rotate}deg)`,
        clipPath: 'polygon(0 8%, 5% 0, 9% 12%, 14% 0, 100% 0, 96% 30%, 100% 55%, 95% 80%, 100% 100%, 12% 100%, 7% 88%, 3% 100%, 0 90%, 3% 50%)',
      }}
    />
  );
}

/**
 * Profile's one short line under the name: how many days are recorded so far.
 * Owner (2026-12-17): today's focus/log counts made it two lines, too much.
 * Empty for a brand-new account (no "0 days").
 */
export function profileTodayNote({ days }: { days: number; logged?: number; focusSeconds?: number }, lang: string): string {
  if (days <= 0) return '';
  if (lang === 'zh') return `已记录 ${days} 天。`;
  return `${days} ${days === 1 ? 'day' : 'days'} recorded so far.`;
}
