import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface NavLabelProps {
  /** Kept for call sites; the label looks the same selected or not. */
  active?: boolean;
  /** Kept for call sites; no longer changes anything. */
  variant?: number;
  /** Classes for the `nav-label` text itself (size, colour). Font is the chrome face, WenKai. */
  className?: string;
  /** Extra classes for the wrapper, e.g. `min-w-0`. */
  wrapperClassName?: string;
  children: ReactNode;
}

/**
 * Nav label in the chrome face (LXGW WenKai, `font-handwriting`), always regular weight. The selected row is
 * marked by the row's soft tinted fill, not by the label.
 */
export function NavLabel({ className, wrapperClassName, children }: NavLabelProps) {
  return (
    <span className={cn('relative inline-block max-w-full align-middle', wrapperClassName)}>
      <span data-testid="nav-label" className={cn('block truncate font-handwriting leading-tight', className)}>
        {children}
      </span>
    </span>
  );
}
