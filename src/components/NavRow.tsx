import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { NavDoodleIcon, type DoodleIcon } from '@/components/DoodleIcons';
import { NavLabel } from '@/components/NavLabel';
import { cn } from '@/lib/utils';
import { navActiveStyle } from '@/components/navConfig';

/** Every nav row (desktop rail, desktop panel, phone drawer) shares this icon size. */
export const NAV_ICON_SIZE = 22;

interface NavRowProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** A doodle icon, or `leading` for something else (the profile avatar). */
  icon?: DoodleIcon;
  leading?: ReactNode;
  label: string;
  active: boolean;
  /** Icon-only (the collapsed desktop rail). The label stays as aria-label. */
  collapsed?: boolean;
  /** The icon's own colour class (`NAV_TINT`); without one the icon is ink, primary when selected. */
  tint?: string;
}

/**
 * The one nav row: icon + label, 44px tall, regular weight, each icon in its own colour.
 * The selected row has a soft fill (`?navActive=a`, default) or, with `b`, no fill: its word
 * in ink and the others muted.
 */
export function NavRow({ icon: Icon, leading, label, active, collapsed = false, tint, className, ...rest }: NavRowProps) {
  const filled = navActiveStyle() === 'a';
  return (
    <button
      type="button"
      aria-label={collapsed ? label : undefined}
      title={label}
      aria-current={active ? (rest['aria-current'] ?? 'true') : undefined}
      {...rest}
      className={cn(
        'flex h-11 items-center rounded-[10px] text-left transition-colors',
        collapsed ? 'w-10 justify-center self-center' : 'w-full gap-3 px-3',
        filled
          ? active ? 'bg-muted text-foreground' : 'text-foreground hover:bg-muted/60'
          : active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
        className,
      )}
    >
      {Icon && (
        <NavDoodleIcon
          icon={Icon}
          active={active}
          size={NAV_ICON_SIZE}
          strokeWidth={1.85}
          className={cn('flex-shrink-0', tint ?? (active ? 'text-primary' : 'text-foreground/70'))}
          aria-hidden
        />
      )}
      {leading}
      {!collapsed && (
        <NavLabel active={active} wrapperClassName="min-w-0 flex-1" className="text-title3 font-normal text-inherit">
          {label}
        </NavLabel>
      )}
    </button>
  );
}
