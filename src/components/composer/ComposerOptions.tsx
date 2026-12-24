import type { ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DoodlePhotoFrame } from '@/components/doodles';
import { DoodleClock, DoodleLink, DoodleNote, DoodlePin } from '@/components/DoodleIcons';

/**
 * The composer's "+", the same in the Tasks and Recap panes: one round button
 * that opens ONE inline row of ink icons with handwritten words just above the
 * composer (no sheet, no box). Each pane passes only the options that work there.
 */
export function ComposerPlusButton({
  open,
  onClick,
  active,
  label,
}: {
  open: boolean;
  onClick: () => void;
  /** Something chosen through the row is in effect (tint the button). */
  active?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      data-testid="composer-plus"
      aria-label={label}
      title={label}
      aria-expanded={open}
      onClick={onClick}
      className={cn(
        'flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full transition-colors',
        open || active
          ? 'bg-[hsl(var(--surface-inset))] text-foreground'
          : 'text-muted-foreground hover:bg-[hsl(var(--surface-soft-hover))] hover:text-foreground',
      )}
    >
      <Plus size={19} className={cn('transition-transform motion-reduce:transition-none', open && 'rotate-45')} />
    </button>
  );
}

export type ComposerOptionId = 'photo' | 'link' | 'reminder' | 'place' | 'note';

const OPTION_ICONS: Record<ComposerOptionId, (props: { size?: number; className?: string }) => JSX.Element> = {
  photo: DoodlePhotoFrame,
  link: DoodleLink,
  reminder: DoodleClock,
  place: DoodlePin,
  note: DoodleNote,
};

export interface ComposerOption {
  id: ComposerOptionId;
  label: string;
  onSelect: () => void;
  /** A short value shown after the word (a count, "7d"). */
  badge?: string;
  /** Already set on the draft (tint the word). */
  active?: boolean;
}

/** The row of options. `panel` (a link field, reminder presets) replaces the row in place. */
export function ComposerOptionRow({
  options,
  panel,
  label,
  className,
}: {
  options: ComposerOption[];
  panel?: ReactNode;
  /** Accessible name of the group. */
  label: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      data-testid="composer-options"
      className={cn('mb-1.5 rounded-2xl bg-background/95 animate-fade-in', className)}
      // On a phone the composer is narrowed by the pane pill beside it; the row spans the pill's width too.
      style={{ marginLeft: 'calc(-1 * var(--today-pill-w, 0px))' }}
    >
      {panel ?? (
        <div className="flex flex-wrap items-center">
          {options.map((option) => {
            const Icon = OPTION_ICONS[option.id];
            return (
              <button
                key={option.id}
                type="button"
                data-testid={`composer-option-${option.id}`}
                onClick={option.onSelect}
                className={cn(
                  'inline-flex min-h-11 items-center gap-1 rounded-full px-1 font-handwriting text-subhead transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60',
                  option.active ? 'text-primary' : 'text-foreground/80 hover:text-foreground',
                )}
              >
                <Icon size={Icon === DoodlePhotoFrame ? 20 : 22} />
                <span className="whitespace-nowrap leading-none">{option.label}</span>
                {option.badge && <span className="text-footnote text-primary">{option.badge}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
