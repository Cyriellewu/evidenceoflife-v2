import type { ReactNode } from 'react';
import { DoodleUnderline, useJustTurnedOn } from '@/components/DoodleCircle';
import { cn } from '@/lib/utils';

interface NavLabelProps {
  active: boolean;
  /** Picks which marker stroke to draw, so neighbouring rows never look stamped. */
  variant?: number;
  /** Classes for the `nav-label` text itself (size, colour). Font is the app body font. */
  className?: string;
  /** Extra classes for the wrapper, e.g. `min-w-0`. */
  wrapperClassName?: string;
  children: ReactNode;
}

/**
 * Nav label in the app body font. The active item is marked by a hand-inked
 * underline (the one bold gesture in the nav) that draws itself when the route
 * turns on while mounted, never on first render.
 */
export function NavLabel({ active, variant = 0, className, wrapperClassName, children }: NavLabelProps) {
  const justOn = useJustTurnedOn(active);
  return (
    <span className={cn('relative inline-block max-w-full pb-0.5 align-middle', wrapperClassName)}>
      <span data-testid="nav-label" className={cn('block truncate leading-tight', active && 'font-semibold', className)}>
        {children}
      </span>
      {active && <DoodleUnderline variant={variant} animate={justOn} strokeWidth={3} className="-bottom-0.5" />}
    </span>
  );
}
