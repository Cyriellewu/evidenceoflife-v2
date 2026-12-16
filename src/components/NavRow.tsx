import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { NavDoodleIcon, type DoodleIcon } from '@/components/DoodleIcons';
import { NavLabel } from '@/components/NavLabel';
import { cn } from '@/lib/utils';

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
}

/**
 * The one nav row: icon + label, 44px tall, regular weight. The selected row
 * differs only by a soft tinted fill and a primary-coloured icon.
 */
export function NavRow({ icon: Icon, leading, label, active, collapsed = false, className, ...rest }: NavRowProps) {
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
        active ? 'bg-primary/10 text-foreground' : 'text-foreground hover:bg-foreground/[0.04]',
        className,
      )}
    >
      {Icon && (
        <NavDoodleIcon
          icon={Icon}
          active={active}
          size={NAV_ICON_SIZE}
          strokeWidth={1.85}
          className={cn('flex-shrink-0', active ? 'text-primary' : 'text-foreground/70')}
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
