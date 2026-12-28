import { ReactNode } from 'react';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Settings, written like iOS Settings: grouped inset sections with a short
 * muted title, one line per row (coloured icon tile, label, muted value on the
 * right, a chevron only when the row goes somewhere). Owner (2026-12-28):
 * "very redundant, not like anything Apple would design".
 */

export type SettingsHue = 'peach' | 'sage' | 'cream' | 'lavender' | 'rose' | 'dusty';

// Full class strings so Tailwind sees them; the habit hues flip with the theme.
const HUE_BG: Record<SettingsHue, string> = {
  peach: 'bg-[hsl(var(--habit-hue-peach))]',
  sage: 'bg-[hsl(var(--habit-hue-sage))]',
  cream: 'bg-[hsl(var(--habit-hue-cream))]',
  lavender: 'bg-[hsl(var(--habit-hue-lavender))]',
  rose: 'bg-[hsl(var(--habit-hue-rose))]',
  dusty: 'bg-[hsl(var(--habit-hue-dusty))]',
};

/** A small coloured rounded square holding the row's glyph. */
export function SettingsIcon({ icon: Icon, hue }: { icon: LucideIcon; hue: SettingsHue }) {
  return (
    <span aria-hidden="true" className={cn('flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md text-background', HUE_BG[hue])}>
      <Icon size={16} strokeWidth={2} />
    </span>
  );
}

export const ROW_CLASS = 'flex min-h-[48px] w-full items-center gap-3 px-4 py-2 text-left';

/** A muted value on the right of a row. */
export function RowValue({ children }: { children: ReactNode }) {
  return <span className="min-w-0 truncate text-subhead text-muted-foreground">{children}</span>;
}

export function RowChevron() {
  return <ChevronRight size={16} aria-hidden="true" className="flex-shrink-0 text-muted-foreground/60" />;
}

/** One row's insides: icon, label (one line), then whatever sits on the right. */
export function RowBody({ icon, hue, label, children }: { icon?: LucideIcon; hue?: SettingsHue; label: ReactNode; children?: ReactNode }) {
  return (
    <>
      {icon && hue && <SettingsIcon icon={icon} hue={hue} />}
      <span className="min-w-0 flex-1 truncate text-subhead text-foreground">{label}</span>
      {children}
    </>
  );
}

/** A section: a short muted title above one rounded group of rows, and an optional one-line footer. */
export function SettingsGroup({ id, title, footer, status, children }: { id: string; title: string; footer?: string; status?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={`settings-${id}`} data-testid={`settings-section-${id}`}>
      <div className="flex items-baseline justify-between gap-3 px-4 pb-1.5">
        <h2 id={`settings-${id}`} className="text-footnote text-muted-foreground">{title}</h2>
        {status}
      </div>
      <div className="divide-y divide-border/40 overflow-hidden rounded-xl bg-card">
        {children}
      </div>
      {footer && <p className="px-4 pt-1.5 text-footnote text-muted-foreground">{footer}</p>}
    </section>
  );
}
