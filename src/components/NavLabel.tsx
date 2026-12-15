import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface NavLabelProps {
  active: boolean;
  /** Kept for call sites; no longer changes anything. */
  variant?: number;
  /** Classes for the `nav-label` text itself (size, colour). Font is the app body font. */
  className?: string;
  /** Extra classes for the wrapper, e.g. `min-w-0`. */
  wrapperClassName?: string;
  children: ReactNode;
}

/**
 * Nav label in the app body font. The active item reads semibold; the row
 * itself carries the soft tinted fill (no underline under the label).
 */
export function NavLabel({ active, className, wrapperClassName, children }: NavLabelProps) {
  return (
    <span className={cn('relative inline-block max-w-full align-middle', wrapperClassName)}>
      <span data-testid="nav-label" className={cn('block truncate leading-tight', className, active && 'font-semibold')}>
        {children}
      </span>
    </span>
  );
}
