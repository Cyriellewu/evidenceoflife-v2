import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';

/**
 * One hand-drawn icon per activity category (study, work, admin, life, health,
 * event, social, finance, travel, shopping) plus a fallback for anything else.
 * Same marker language as DoodleIcons / DoodlePhaseIcon: 24 grid, round caps and
 * joins, slightly wobbly cubic paths, `currentColor` stroke and no fill, so the
 * colour always comes from the surrounding category colour (activityColors /
 * TAG_CATEGORY_COLORS). It replaces the category emoji and the plain line icons.
 */

export const CATEGORY_DOODLE_KEYS = [
  'study', 'work', 'admin', 'life', 'health', 'event', 'social', 'finance', 'travel', 'shopping',
] as const;

export type DoodleCategory = (typeof CATEGORY_DOODLE_KEYS)[number];

const PATHS: Record<DoodleCategory | 'fallback', string> = {
  // Open book, two uneven pages and a few ruled lines.
  study:
    'M3.6 6.2 C6.2 5.6 9.6 5.7 12 7.4 C12.2 11.6 12 15.6 12.1 19.2 C9.6 17.9 6.4 17.8 3.8 18.4 C3.5 14.4 3.7 10.2 3.6 6.2 ' +
    'M12 7.4 C14.4 5.7 17.9 5.5 20.5 6.1 C20.4 10.3 20.6 14.4 20.2 18.4 C17.6 17.8 14.4 17.9 12.1 19.2 ' +
    'M6.2 9.6 C7.6 9.5 9 9.7 10 10.2 M14.2 10.2 C15.4 9.7 16.8 9.5 18 9.6',
  // Briefcase: handle, a strap across the middle and a little clasp.
  work:
    'M3.6 8.6 C8 8.2 15.8 8.3 20.4 8.7 C20.7 12.6 20.6 16 20.3 19 C15.8 19.4 8.4 19.3 3.8 19 C3.4 15.8 3.5 12 3.6 8.6 ' +
    'M9 8.4 C8.9 7.2 9 5.8 9.4 5.4 C10.8 5.1 13.2 5.1 14.6 5.4 C15 5.9 15.1 7.2 15 8.5 ' +
    'M3.7 13 C8.4 14.1 15.6 14.1 20.4 12.8 M11.2 12.7 C11.1 13.4 11.2 14.1 11.3 14.8 M12.8 12.7 C12.9 13.4 12.8 14.1 12.7 14.8',
  // Folder with a tab and two scribbled lines.
  admin:
    'M3.5 18.2 C3.3 14.2 3.4 9.8 3.6 6.6 C4.6 6.2 6.6 6.2 8.4 6.3 C9.2 6.9 9.8 7.8 10.4 8.4 C13.4 8.2 16.8 8.3 20.3 8.5 C20.6 11.7 20.5 15 20.3 18.3 C14.6 18.8 9 18.7 3.5 18.2 ' +
    'M7.2 12.4 C9.6 12.2 13 12.3 16.8 12.4 M7.3 15.2 C8.8 15 10.6 15.1 12.2 15.1',
  // House: roof, walls and a door.
  life:
    'M3.2 11.8 C6 9.2 9 6.6 12 4.2 C15 6.7 18 9.3 20.8 11.9 ' +
    'M5.6 10.6 C5.4 13.8 5.7 17 5.6 19.8 C9.4 20.2 14.6 20.2 18.4 19.8 C18.5 16.8 18.3 13.6 18.4 10.6 ' +
    'M10.2 19.8 C10.1 17.8 10.3 16.2 10.4 14.8 C11.2 14.6 12.8 14.6 13.6 14.8 C13.7 16.2 13.8 17.8 13.8 19.8',
  // Heart with a heartbeat squiggle.
  health:
    'M12 19.6 C8.6 17 4.2 13.8 3.8 9.6 C3.6 6.8 5.6 4.8 8 4.9 C9.7 5 11.2 6 12 7.6 C12.8 6 14.4 4.8 16.1 4.9 C18.5 5 20.5 7 20.2 9.8 C19.8 13.9 15.4 17 12 19.6 ' +
    'M6.8 11.4 C7.8 11.3 8.6 11.4 9.4 11.3 C9.9 10.2 10.4 9.4 10.9 10.2 C11.5 11.6 11.8 13.4 12.3 13.2 C12.9 12.9 13.2 11.6 13.6 11.3 C14.6 11.4 15.6 11.3 17.2 11.4',
  // Calendar page with a sparkle on the date.
  event:
    'M4.2 6.4 C8 5.8 15.8 6 19.8 6.4 C20.2 10.4 20.1 15.6 19.7 19.4 C15.6 20 8.6 19.9 4.4 19.5 C4 15.6 4.1 10.4 4.2 6.4 ' +
    'M4.3 10.2 C9 9.9 15 10.4 19.8 10.1 M8.2 3.6 C8.1 4.6 8.3 5.4 8.2 6.2 M15.8 3.5 C15.9 4.5 15.7 5.3 15.8 6.1 ' +
    'M12 12.4 C12.3 13.8 12.6 14.4 14.2 14.8 C12.6 15.2 12.3 15.8 12 17.4 C11.7 15.8 11.4 15.2 9.8 14.8 C11.4 14.4 11.7 13.8 12 12.4',
  // Two chat bubbles, the front one with three dots.
  social:
    'M3.8 5.2 C6 4.8 9.4 4.8 11.8 5.2 C12.1 7 12 8.8 11.8 10.4 C10.2 10.8 8.4 10.8 7.2 10.7 C6.4 11.5 5.6 12.2 4.6 12.8 C4.8 11.9 4.9 11.3 4.8 10.6 C4.3 10.4 4 10.2 3.8 10 C3.6 8.4 3.6 6.8 3.8 5.2 ' +
    'M13 11.2 C15.4 10.8 18.4 10.8 20.4 11.2 C20.7 13 20.6 14.8 20.4 16.2 C20 16.4 19.7 16.5 19.4 16.6 C19.5 17.4 19.7 18.2 20 19 C18.9 18.6 18.1 18 17.3 17.2 C16 17.2 14.4 17.2 13.2 16.9 C12.9 15.2 12.9 13 13 11.2 ' +
    'M6.4 7.9 L6.5 7.9 M8 7.8 L8.1 7.8 M9.6 7.9 L9.7 7.9',
  // Coin with a dollar sign.
  finance:
    'M12 3.8 C16.6 3.6 20.4 7.4 20.2 12 C20 16.6 16.4 20.4 11.9 20.2 C7.4 20 3.6 16.4 3.8 11.8 C4 7.4 7.6 4 12 3.8 ' +
    'M14.6 9.2 C14 8.2 12.2 8 11.2 8.6 C10 9.3 10.2 10.8 11.6 11.4 C13 12 14.4 12.5 14.2 14 C14 15.4 12 15.8 10.8 15.2 C10.2 14.9 9.7 14.4 9.5 13.8 ' +
    'M12.1 6.4 C12 7 12.1 7.5 12 8.1 M12 15.8 C12.1 16.4 11.9 16.9 12 17.5',
  // Paper plane in flight.
  travel:
    'M20.8 3.6 C16.6 5.4 8.8 8.4 3.6 10.8 C5.6 11.8 7.6 12.6 9.6 13.4 C10.4 15.4 11.4 17.6 12.4 19.8 C14.6 14.6 18 8.6 20.8 3.6 ' +
    'M9.6 13.4 C12.8 10.8 16.4 7.6 20.8 3.6',
  // Shopping bag with a looped handle.
  shopping:
    'M5.2 8.4 C9 8.1 15.2 8.2 18.8 8.5 C19.2 12.4 19.5 16.4 19.9 19.6 C15 20.2 9 20.1 4.2 19.7 C4.5 16.6 4.9 12.4 5.2 8.4 ' +
    'M8.8 10.6 C8.6 8.6 9.6 5.2 12 5.1 C14.4 5.2 15.4 8.4 15.2 10.6',
  // Unknown category: a loose tag with a punched hole.
  fallback:
    'M4.4 11.6 C4.4 8.8 4.6 6.4 5 4.8 C7.6 4.6 10.4 4.8 12 5 C14.8 8 17.6 10.6 20 13.2 C17.6 15.8 14.6 18.6 12 20.2 C9.4 17.4 6.8 14.4 4.4 11.6 ' +
    'M8.4 8.6 L8.5 8.6',
};

const LABELS: Record<DoodleCategory | 'fallback', string> = {
  study: 'Study', work: 'Work', admin: 'Admin', life: 'Life', health: 'Health',
  event: 'Event', social: 'Social', finance: 'Finance', travel: 'Travel', shopping: 'Shopping',
  fallback: 'Category',
};

export function isDoodleCategory(value: string | null | undefined): value is DoodleCategory {
  return !!value && (CATEGORY_DOODLE_KEYS as readonly string[]).includes(value.trim().toLowerCase());
}

export interface CategoryDoodleProps {
  /** Category word as stored on a task / moment ("study", "work", ...). Unknown words get the fallback tag. */
  category?: string | null;
  /** Pixel number or CSS length. Omitted: 1.1em, the box the emoji it replaces used. */
  size?: number | string;
  className?: string;
  style?: CSSProperties;
  strokeWidth?: number;
  /** A text label sits next to the icon: hide it from assistive tech. Otherwise it is role="img" with a label. */
  decorative?: boolean;
  /** Override the accessible name. */
  label?: string;
  testId?: string;
}

export function CategoryDoodle({
  category, size, className, style, strokeWidth = 1.7, decorative = false, label, testId = 'category-doodle',
}: CategoryDoodleProps) {
  const key = (category ?? '').trim().toLowerCase();
  const name: DoodleCategory | 'fallback' = isDoodleCategory(key) ? key : 'fallback';
  const a11y = decorative
    ? { 'aria-hidden': true as const, focusable: 'false' as const }
    : { role: 'img' as const, 'aria-label': label ?? LABELS[name] };
  return (
    <svg
      data-testid={testId}
      data-category={name}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('inline-block shrink-0 align-[-0.15em]', size === undefined && 'h-[1.1em] w-[1.1em]', className)}
      style={style}
      {...a11y}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
