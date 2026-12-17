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

function focusText(minutes: number, zh: boolean): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (zh) return h <= 0 ? `${m}分钟` : m <= 0 ? `${h}小时` : `${h}小时${m}分钟`;
  return h <= 0 ? `${m}m` : m <= 0 ? `${h}h` : `${h}h ${m}m`;
}

/**
 * Profile's one quiet line about today. Each clause appears only when it has
 * something to say: no "0m focused", no "0 logged", no "0 days".
 */
export function profileTodayNote({ days, logged, focusSeconds }: { days: number; logged: number; focusSeconds: number }, lang: string): string {
  const zh = lang === 'zh';
  const minutes = Math.max(0, Math.round(focusSeconds / 60));
  const today: string[] = [];
  if (minutes > 0) today.push(zh ? `专注 ${focusText(minutes, true)}` : `${focusText(minutes, false)} focused`);
  if (logged > 0) today.push(zh ? `记录 ${logged} 条` : `${logged} logged`);
  const parts: string[] = [];
  if (today.length > 0) parts.push(zh ? `今天${today.join('，')}。` : `Today: ${today.join(', ')}.`);
  if (days > 0) parts.push(zh ? `已记录 ${days} 天。` : `${days} ${days === 1 ? 'day' : 'days'} recorded so far.`);
  return parts.join(zh ? '' : ' ');
}
