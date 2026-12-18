import { Children, cloneElement, isValidElement, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { useJustTurnedOn } from '@/components/DoodleCircle';

// Hand-drawn navigation icons in the same marker language as DoodleCircle:
// slightly wobbly paths, round caps and joins, currentColor, 24x24 viewBox.
// Same call shape as lucide (size / className / strokeWidth / style).

export interface DoodleIconProps {
  size?: number | string;
  strokeWidth?: number;
  className?: string;
  style?: CSSProperties;
  /** Replay the draw-on (`.doodle-icon-draw`, under reduced motion it just shows). */
  draw?: boolean;
}

export type DoodleIcon = (props: DoodleIconProps) => JSX.Element;

function make(name: string, children: ReactNode): DoodleIcon {
  // pathLength 1 on every stroke so one dash animation fits any icon.
  const fragment = children as ReactElement<{ children: ReactNode }>;
  const paths = Children.map(fragment.props.children, c => (isValidElement(c) ? cloneElement(c as ReactElement<{ pathLength?: number }>, { pathLength: 1 }) : c));
  const Icon: DoodleIcon = ({ size = 24, strokeWidth = 1.8, className, style, draw }) => (
    <svg
      data-testid={`doodle-icon-${name}`}
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn(className, draw && 'doodle-icon-draw')}
      style={style}
      aria-hidden="true"
      focusable="false"
    >
      {/* A fainter second pass, nudged off the first: the pen went over it twice. */}
      <g data-sketch="" opacity={0.35} transform="translate(0.45 0.35)">
        {paths}
      </g>
      {paths}
    </svg>
  );
  return Icon;
}

/** Sun: a wobbly disc with short uneven rays (Today). */
export const DoodleSun = make(
  'sun',
  <>
    <path d="M12 7.2 C15 6.8 17.4 9.2 16.9 12.2 C16.5 15 13.8 16.9 11.2 16.5 C8.4 16 7 13.4 7.4 10.9 C7.8 8.8 9.6 7.4 12 7.2" />
    <path d="M12 2.6 C12.1 3.6 11.9 4.2 12 4.7 M12 19.4 C11.9 20 12.1 20.8 12 21.5 M2.5 12.1 C3.3 12 4 12.2 4.6 12 M19.5 11.9 C20 12.1 20.7 11.9 21.5 12 M5.3 5.4 C5.8 5.9 6.2 6.2 6.6 6.7 M17.4 17.2 C17.8 17.7 18.2 18 18.7 18.6 M18.6 5.3 C18.1 5.8 17.8 6.2 17.3 6.6 M6.6 17.4 C6.2 17.8 5.8 18.2 5.4 18.7" />
  </>,
);

/** Calendar page with binding rings and a date mark. */
export const DoodleCalendar = make(
  'calendar',
  <>
    <path d="M4.3 6.6 C8 5.9 15.8 6.1 19.7 6.5 C20.2 10.4 20.1 15.6 19.6 19.4 C15.6 20.1 8.6 19.9 4.5 19.5 C4 15.5 4.1 10.6 4.3 6.6" />
    <path d="M4.4 10.4 C9 10.1 15 10.6 19.6 10.3" />
    <path d="M8.2 3.6 C8.1 4.6 8.3 5.4 8.2 6.2 M15.8 3.5 C15.9 4.5 15.7 5.3 15.8 6.1" />
    <path d="M8.4 14.2 C9.1 14.1 9.6 14.3 10.1 14.2 M13.9 14.3 C14.5 14.2 15.1 14.3 15.6 14.2 M8.5 17 C9 16.9 9.5 17.1 10 17" />
  </>,
);

/** Folded map with a creased panel (Places). */
export const DoodleMap = make(
  'map',
  <>
    <path d="M3.4 6.8 C6.2 5.6 8.1 5.2 9.2 5.5 C11.5 6.3 13 6.8 14.8 6.2 C16.6 5.6 18.4 5 20.6 5.7 C20.9 9.8 20.5 14.2 20.7 18 C18.4 17.4 16.8 18 15 18.6 C13 19.2 11.6 18.4 9.3 17.7 C7.4 17.3 5.5 18.1 3.5 18.7 C3.2 14.7 3.6 10.8 3.4 6.8" />
    <path d="M9.3 5.6 C9.1 9.8 9.5 13.7 9.2 17.6 M14.8 6.3 C15 10 14.7 14.4 15 18.5" />
  </>,
);

/** Three upright books and one leaning (Library). */
export const DoodleLibrary = make(
  'library',
  <>
    <path d="M4.2 5.2 C5.6 4.9 7.4 5 8.6 5.2 C8.8 10.2 8.7 15.2 8.5 19.6 C7.2 19.9 5.5 19.8 4.3 19.6 C4 14.6 4.1 9.8 4.2 5.2" />
    <path d="M8.6 7.4 C10 7.2 11.7 7.3 12.9 7.5 C13 11.6 13 15.9 12.8 19.6 C11.5 19.8 9.9 19.8 8.5 19.6" />
    <path d="M14.2 6.2 C15.3 5.7 16.4 5.2 17.6 4.7 C18.9 9.3 20.2 14.4 21.2 18.3 C20 18.8 18.8 19.2 17.6 19.6 C16.3 15.4 15.1 10.8 14.2 6.2" />
    <path d="M4.4 8.6 C5.5 8.5 7.2 8.6 8.5 8.5 M4.4 16.3 C5.6 16.2 7 16.4 8.4 16.2" />
  </>,
);

/** Sticky note with a curled corner and scribbled lines (Notes). */
export const DoodleNote = make(
  'note',
  <>
    <path d="M4.6 4.7 C9 4.3 14.6 4.5 19.4 4.6 C19.7 8.6 19.5 12.4 19.2 14.9 C17.4 15.4 16 16.4 14.9 19.5 C11.2 19.8 7.7 19.6 4.8 19.4 C4.4 14.6 4.5 9.2 4.6 4.7" />
    <path d="M14.9 19.4 C14.8 17.6 15.6 15.8 19.2 15" />
    <path d="M8 9.2 C10.2 8.9 13 9.1 15.8 9 M8 12.6 C9.6 12.4 11.4 12.6 12.6 12.5" />
  </>,
);

/** Spiral-bound notepad: binding loops, a turned-up corner and three handwritten lines (Notes nav). */
export const DoodleNotepad = make(
  'notepad',
  <>
    <path d="M5 6.3 C8.6 6 15.4 6.1 19 6.2 C19.3 10 19.2 13.4 18.9 16.1 L15.7 19.9 C11.4 20.2 8 20.1 5.2 19.9 C4.8 15.4 4.9 10.6 5 6.3" />
    <path d="M15.7 19.9 C15.6 18.3 16.2 16.8 18.9 16.1" />
    <path d="M8.2 3.2 C7.3 3.9 7.3 5.6 8.3 6.9 M12 3 C11.1 3.7 11.1 5.5 12 6.9 M15.8 3.2 C14.9 3.9 14.9 5.6 15.8 6.9" />
    <path d="M8.3 10.6 C10.6 10.3 13.4 10.5 15.8 10.4 M8.3 13.6 C10 13.4 12 13.6 14.4 13.5 M8.3 16.6 C9.2 16.5 10.2 16.6 11.2 16.5" />
  </>,
);

/** A postage stamp with a wobbly postmark ring beside it (Postmarks). */
export const DoodleStamp = make(
  'stamp',
  <>
    <path d="M5.2 6.2 C5.2 4.9 7.4 4.7 8.6 5 C9.4 4 11.6 4 12.4 5 C13.6 4.6 15.4 4.9 15.4 6.2 C16.5 7.2 16.5 9 15.4 9.8 C15.9 11 15.9 12.6 15.4 13.6 C16.6 14.6 16.4 16.6 15.2 17.2 C14.4 18.2 12.6 18.3 11.8 17.4 C10.6 18.4 8.6 18.2 8 17.2 C6.4 17.5 5 16.6 5.4 15.2 C4.5 14.2 4.7 12.4 5.4 11.6 C4.6 10.4 4.6 8.2 5.4 7.4 Z" />
    <path d="M17.2 14.6 C19.8 14 21.6 15.8 21 18.2 C20.4 20.4 17.8 21 16.2 19.6 C14.8 18.2 15.4 15.6 17.2 14.6" />
    <path d="M8.4 9.6 C9.6 8.8 11.2 9 12.2 9.8" />
  </>,
);

/** A sticker with one corner peeling up (Sticker maker). */
export const DoodleSticker = make(
  'sticker',
  <>
    <path d="M5 5.6 C9.2 5.2 14.4 5.3 18.8 5.6 C19.1 9.4 19.1 12.6 18.8 14 C16.6 14.2 15 15.8 14.6 18.8 C11 19 7.4 18.9 5.2 18.7 C4.8 14.6 4.8 9.8 5 5.6" />
    <path d="M14.6 18.8 C14.8 16.8 16.4 14.4 18.8 14" />
    <path d="M9.2 10 C9.8 8.8 11.6 9 11.8 10.2 C12 11.6 9.8 12 9.2 10" />
  </>,
);

/** Two chain links (Links). */
export const DoodleLink = make(
  'link',
  <>
    <path d="M10.6 13.6 C8.8 12.4 8.6 10.2 9.8 8.8 L12.2 6.3 C13.6 4.9 16 4.9 17.4 6.3 C18.8 7.7 18.8 10 17.4 11.4 L16.2 12.6" />
    <path d="M13.4 10.4 C15.2 11.6 15.4 13.8 14.2 15.2 L11.8 17.7 C10.4 19.1 8 19.1 6.6 17.7 C5.2 16.3 5.2 14 6.6 12.6 L7.8 11.4" />
  </>,
);

/** Steaming bowl (What to eat). */
export const DoodleBowl = make(
  'bowl',
  <>
    <path d="M3.8 11.6 C8.6 12.3 15.6 12.2 20.3 11.5 C20.2 16.2 16.8 19.8 12 19.9 C7.3 19.8 3.9 16.3 3.8 11.6" />
    <path d="M8.6 20.6 C10.6 21.1 13.7 21.1 15.5 20.5" />
    <path d="M9 8.4 C8 7 9.8 5.8 9 4.2 M14.2 8.6 C13.2 7.2 15 6 14.2 4.5" />
  </>,
);

/** Pushpin on a note (Upcoming). */
export const DoodlePin = make(
  'pin',
  <>
    <path d="M9.2 3.8 C11.4 3.5 14 3.6 15.2 3.9 C15 6.2 15.4 8.4 17 10.6 C14.6 11 9.6 11.1 7.2 10.7 C8.9 8.6 9.3 6.2 9.2 3.8" />
    <path d="M12.1 10.9 C12 13.8 12.2 17.2 12 20.6" />
  </>,
);

/** Clock face with an uneven rim (Deadlines). */
export const DoodleClock = make(
  'clock',
  <>
    <path d="M12.2 3.6 C16.8 3.4 20.6 7.2 20.4 11.9 C20.2 16.6 16.5 20.5 11.8 20.3 C7.2 20.1 3.5 16.4 3.7 11.8 C3.9 7.3 7.6 3.8 12.2 3.6" />
    <path d="M12 7.6 C11.9 9.2 12.1 10.6 12 12.2 C13.2 12.7 14.4 13.5 15.4 14.3" />
  </>,
);

/** Stopwatch: an uneven face, a crown on top and one hand (task timer). */
export const DoodleTimer = make(
  'timer',
  <>
    <path d="M12.1 7.4 C16 7.2 19.3 10.2 19.2 14.1 C19.1 17.8 16 20.7 12.2 20.5 C8.3 20.4 5.2 17.4 5.4 13.7 C5.6 10.1 8.5 7.6 12.1 7.4" />
    <path d="M10.2 3.6 C11.3 3.4 12.8 3.5 13.9 3.6 M12 3.7 C12.1 4.8 11.9 6 12 7.2" />
    <path d="M12 10.6 C11.9 11.7 12.1 12.6 12 14 C12.7 14.4 13.4 14.9 14.1 15.6" />
  </>,
);

/** A small hand-drawn "more" arrow pointing right (expand steps). */
export const DoodleChevron = make(
  'chevron',
  <>
    <path d="M9.2 5.6 C10.8 7.4 13.2 9.9 14.9 11.8 C13.4 13.9 11 16.4 9.1 18.5" />
  </>,
);

/** Looping arrows (Habits). */
export const DoodleHabit = make(
  'habit',
  <>
    <path d="M18.6 8.4 C17.2 5.6 13.8 4.4 10.8 5.2 C7.4 6.2 5.4 9.6 6.2 13" />
    <path d="M19.2 4.6 C18.9 5.8 18.8 7 18.6 8.4 C17.4 8.2 16.2 8 15 8" />
    <path d="M5.6 15.8 C7 18.6 10.4 19.8 13.4 19 C16.8 18 18.8 14.6 18 11.2" />
    <path d="M5 19.6 C5.3 18.4 5.4 17.2 5.6 15.8 C6.8 16 8 16.2 9.2 16.2" />
  </>,
);

/** Head and shoulders (Profile). */
export const DoodleProfile = make(
  'profile',
  <>
    <path d="M12.1 3.9 C14.4 3.7 16 5.6 15.8 7.8 C15.6 10 14 11.5 12 11.4 C9.9 11.3 8.4 9.7 8.5 7.6 C8.6 5.6 10.1 4 12.1 3.9" />
    <path d="M4.6 20.2 C4.8 16.6 7.6 14.2 12 14.3 C16.4 14.4 19.2 16.7 19.4 20.3" />
  </>,
);

/** Gear with eight stubby teeth (Settings). */
export const DoodleSettings = make(
  'settings',
  <>
    <path d="M12.1 8.9 C13.9 8.8 15.3 10.2 15.2 12 C15.1 13.8 13.7 15.1 11.9 15.1 C10.2 15 8.8 13.6 8.9 11.9 C9 10.2 10.4 9 12.1 8.9" />
    <path d="M10.6 3.8 C11.5 3.6 12.6 3.7 13.5 3.8 C13.7 4.6 13.8 5.2 14 5.7 C14.6 5.9 15.1 6.2 15.6 6.5 C16.2 6.2 16.8 5.9 17.4 5.6 C18 6.1 18.5 6.7 18.9 7.3 C18.5 7.9 18.2 8.4 17.9 8.9 C18.2 9.5 18.3 10 18.4 10.6 C19 10.8 19.7 11 20.3 11.2 C20.4 12 20.4 12.8 20.3 13.6 C19.7 13.8 19 14 18.4 14.2 C18.3 14.8 18.1 15.3 17.9 15.8 C18.3 16.3 18.6 16.9 18.9 17.5 C18.3 18.1 17.7 18.6 17.1 19 C16.6 18.6 16 18.3 15.5 18 C15 18.3 14.5 18.5 13.9 18.6 C13.7 19.3 13.5 20 13.3 20.6 C12.5 20.7 11.7 20.7 10.9 20.6 C10.7 19.9 10.5 19.3 10.3 18.6 C9.7 18.5 9.2 18.3 8.7 18 C8.1 18.4 7.5 18.7 6.9 19.1 C6.3 18.6 5.8 18 5.4 17.4 C5.7 16.8 6.1 16.3 6.4 15.8 C6.2 15.3 6 14.7 5.9 14.2 C5.2 14 4.5 13.8 3.8 13.6 C3.7 12.8 3.7 12 3.8 11.2 C4.5 11 5.2 10.8 5.9 10.6 C6 10 6.2 9.5 6.4 9 C6 8.5 5.7 7.9 5.4 7.4 C5.9 6.8 6.5 6.3 7.1 5.8 C7.6 6.2 8.2 6.5 8.8 6.8 C9.3 6.5 9.8 6.2 10.4 6.1 C10.5 5.4 10.5 4.6 10.6 3.8" />
  </>,
);

/** Crescent moon with a wobbly inner edge (Sleep). */
export const DoodleMoon = make(
  'moon',
  <>
    <path d="M19.8 14.6 C18.4 15.5 16.7 16 14.9 15.9 C10.9 15.6 7.9 12.4 8.1 8.5 C8.2 7 8.7 5.6 9.5 4.5 C6.4 5.3 4.1 8.2 4.3 11.7 C4.5 15.9 8 19.3 12.2 19.2 C15.5 19.1 18.5 17.3 19.8 14.6" />
  </>,
);

/** Three uneven pen strokes (the phone menu button). */
export const DoodleMenu = make(
  'menu',
  <>
    <path d="M4.6 7.2 C8.4 6.7 15.6 6.9 19.4 7.1" />
    <path d="M4.4 12.1 C8.6 11.7 15.2 11.9 19.6 12.2" />
    <path d="M4.7 17 C8.2 16.7 12.6 16.9 16.4 16.8" />
  </>,
);

interface NavDoodleIconProps extends Omit<DoodleIconProps, 'draw'> {
  icon: DoodleIcon;
  /** Whether this icon's route is the active one. Redraws once when it turns on while mounted, never on first render. */
  active: boolean;
}

/** A nav icon that redraws itself once when its route becomes active, and tilts on hover. */
export function NavDoodleIcon({ icon: Icon, active, className, ...rest }: NavDoodleIconProps) {
  const justActive = useJustTurnedOn(active);
  return <Icon {...rest} className={cn('doodle-nav-icon', className)} draw={active && justActive} />;
}
