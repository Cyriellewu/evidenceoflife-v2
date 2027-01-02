import { ReactNode } from 'react';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Settings, written like iOS Settings: grouped inset sections with a short
 * muted title, one line per row (coloured icon tile, label, muted value on the
 * right, a chevron only when the row goes somewhere). Owner (2026-12-28):
 * "very redundant, not like anything Apple would design". Owner (2027-01):
 * "Settings is also really ugly": one hand (WenKai) for titles, labels and
 * values, a faint wash instead of a grey card, hairlines that start at the
 * label, and nothing cut short.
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

/**
 * A row whose control may not fit beside its label (Theme's Auto / Light /
 * Dark at a large text size): the control drops to its own line, right-aligned,
 * instead of cutting the label to "The…".
 */
export const WRAP_ROW_CLASS = 'flex min-h-[48px] w-full flex-wrap items-center gap-x-3 px-4 py-2 text-left';

/** A muted value on the right of a row. It wraps rather than being cut. */
export function RowValue({ children }: { children: ReactNode }) {
  return <span className="min-w-0 break-words text-right text-subhead text-muted-foreground">{children}</span>;
}

export function RowChevron() {
  return <ChevronRight size={16} aria-hidden="true" className="flex-shrink-0 text-muted-foreground/60" />;
}

/** One row's insides: icon, label (one line), then whatever sits on the right. */
export function RowBody({ icon, hue, label, children }: { icon?: LucideIcon; hue?: SettingsHue; label: ReactNode; children?: ReactNode }) {
  return (
    <>
      {icon && hue && <SettingsIcon icon={icon} hue={hue} />}
      {/* Never truncated: the label keeps at least its longest word and wraps past that. */}
      <span className="min-w-min flex-1 break-words text-body text-foreground">{label}</span>
      {children}
    </>
  );
}

/**
 * The rows' ground: a faint wash of ink on the paper (not a grey card, no
 * border), WenKai for every word in it, and iOS-style hairlines between rows
 * that start where the label starts (past the 28px icon tile).
 */
export const GROUP_CLASS = cn(
  'overflow-hidden rounded-2xl bg-foreground/[0.025] font-handwriting',
  '[&>*+*]:bg-[linear-gradient(hsl(var(--border)/0.55),hsl(var(--border)/0.55))] [&>*+*]:bg-[length:calc(100%-3.75rem)_1px] [&>*+*]:bg-right-top [&>*+*]:bg-no-repeat',
);

/** A section: a short muted title above one rounded group of rows, and an optional one-line footer. */
export function SettingsGroup({ id, title, footer, status, children }: { id: string; title: string; footer?: string; status?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={`settings-${id}`} data-testid={`settings-section-${id}`}>
      <div className="flex items-baseline justify-between gap-3 px-4 pb-1.5">
        <h2 id={`settings-${id}`} className="font-handwriting text-subhead text-muted-foreground">{title}</h2>
        {status}
      </div>
      <div className={GROUP_CLASS}>
        {children}
      </div>
      {footer && <p className="px-4 pt-1.5 font-handwriting text-footnote text-muted-foreground">{footer}</p>}
    </section>
  );
}
