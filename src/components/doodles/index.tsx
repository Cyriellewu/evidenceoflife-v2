import type { CSSProperties, ReactNode, SVGProps } from 'react';
import { cn } from '@/lib/utils';

/**
 * The owner-approved hand-drawn doodle set (dd-01 .. dd-39). Each is a 24px-grid
 * (or wider, for dividers and tape) marker drawing in `currentColor`, drawn twice
 * with a fainter pass nudged off the first, the way the nav doodles in
 * `DoodleIcons.tsx` are. Sizing: pass `size` (height in px) or a Tailwind
 * `h-*`/`w-*` class; with neither it is 1em tall. Always decorative: aria-hidden.
 *
 * The daisy (dd-40) was rejected by the owner and is deliberately not here.
 */

/** Sticker artwork keeps its own inks (tape, tack, note, postmark); everything else is currentColor. */
const INK = {
  terracotta: '#B66A47',
  terracottaLight: '#F0CCB4',
  sage: '#4E8B6A',
  cream: '#EAD89A',
  ochre: '#A8852F',
  postmark: '#4E7C9B',
} as const;

export interface DoodleProps {
  /** Height in px; width follows the artwork's aspect ratio. Omit to use 1em or a class. */
  size?: number;
  className?: string;
  style?: CSSProperties;
  strokeWidth?: number;
}

export type DoodleComponent = ((props: DoodleProps) => JSX.Element) & { doodleId: string };

type RootAttrs = Pick<SVGProps<SVGSVGElement>, 'fill' | 'stroke' | 'strokeWidth' | 'strokeLinecap' | 'strokeLinejoin' | 'strokeOpacity'>;

function defineDoodle(id: string, viewBox: string, root: RootAttrs, children: ReactNode): DoodleComponent {
  const [, , vw, vh] = viewBox.split(' ').map(Number);
  const aspect = vw / vh;
  const Doodle = ({ size, className, style, strokeWidth }: DoodleProps) => (
    <svg
      data-testid={`doodle-${id}`}
      data-doodle={id}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={viewBox}
      width={size ? size * aspect : `${aspect}em`}
      height={size ?? '1em'}
      {...root}
      strokeWidth={strokeWidth ?? root.strokeWidth}
      className={cn('shrink-0', className)}
      style={style}
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
  return Object.assign(Doodle, { doodleId: id });
}

/** dd-01 Loose date circle: Circle today / a picked date in the week strip and month wall (replaces a perfect ring) */
export const DoodleDateCircle = defineDoodle('dd-01', '0 0 24 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M9.5 4.8 C10.5 4.9 13.9 4.4 15.5 5.2 C17.2 6.1 18.9 8.1 19.4 9.9 C19.9 11.6 19.6 14.2 18.6 15.9 C17.7 17.5 15.6 19.3 13.8 19.8 C12 20.2 9.3 19.5 7.8 18.4 C6.3 17.3 5.3 15.1 5 13.3 C4.6 11.5 4.8 9 5.8 7.5 C6.8 6 9.2 4.5 11 4.4 C12.7 4.2 15.5 6.2 16.4 6.5" />
    </g>
    <path d="M9.5 4.8 C10.5 4.9 13.9 4.4 15.5 5.2 C17.2 6.1 18.9 8.1 19.4 9.9 C19.9 11.6 19.6 14.2 18.6 15.9 C17.7 17.5 15.6 19.3 13.8 19.8 C12 20.2 9.3 19.5 7.8 18.4 C6.3 17.3 5.3 15.1 5 13.3 C4.6 11.5 4.8 9 5.8 7.5 C6.8 6 9.2 4.5 11 4.4 C12.7 4.2 15.5 6.2 16.4 6.5" />
  </>,
);

/** dd-02 Sunrise over a line: Wake-up marker at the top of the timeline */
export const DoodleSunrise = defineDoodle('dd-02', '0 0 24 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M3 16.4 C8 15.8 15 16.6 21 15.9" />
      <path d="M7.6 16.1 C7.4 12.9 9.6 10.7 12.2 10.7 C14.8 10.8 16.6 13 16.5 16" />
      <path d="M12.1 5.6 C12 6.6 12.2 7.4 12.1 8.2 M6.4 8.4 C7 8.9 7.4 9.4 7.9 9.9 M17.9 8.3 C17.4 8.9 17 9.3 16.4 9.8 M4 12.8 C4.8 12.9 5.4 12.8 6 12.9 M18.4 12.8 C19.1 12.7 19.6 12.9 20.2 12.8" />
      <path d="M6 19.2 C7.6 19 9.2 19.2 10.6 19.1" />
    </g>
    <path d="M3 16.4 C8 15.8 15 16.6 21 15.9" />
    <path d="M7.6 16.1 C7.4 12.9 9.6 10.7 12.2 10.7 C14.8 10.8 16.6 13 16.5 16" />
    <path d="M12.1 5.6 C12 6.6 12.2 7.4 12.1 8.2 M6.4 8.4 C7 8.9 7.4 9.4 7.9 9.9 M17.9 8.3 C17.4 8.9 17 9.3 16.4 9.8 M4 12.8 C4.8 12.9 5.4 12.8 6 12.9 M18.4 12.8 C19.1 12.7 19.6 12.9 20.2 12.8" />
    <path d="M6 19.2 C7.6 19 9.2 19.2 10.6 19.1" />
  </>,
);

/** dd-03 Sleepy zzz: Bedtime marker at the end of the timeline */
export const DoodleZzz = defineDoodle('dd-03', '0 0 24 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M13.2 4.6 C14.8 4.5 16.2 4.7 17.6 4.5 C16.2 6 14.8 7.6 13.2 9.2 C14.8 9.3 16.3 9.1 17.8 9.3" />
      <path d="M7.6 10.8 C8.8 10.7 9.8 10.9 10.9 10.8 C9.9 12 8.9 13.1 7.8 14.3 C9 14.4 10 14.2 11.1 14.3" />
      <path d="M4.2 16.6 C5 16.5 5.6 16.7 6.3 16.6 C5.7 17.4 5 18.1 4.4 18.9 C5.2 19 5.8 18.8 6.5 18.9" />
    </g>
    <path d="M13.2 4.6 C14.8 4.5 16.2 4.7 17.6 4.5 C16.2 6 14.8 7.6 13.2 9.2 C14.8 9.3 16.3 9.1 17.8 9.3" />
    <path d="M7.6 10.8 C8.8 10.7 9.8 10.9 10.9 10.8 C9.9 12 8.9 13.1 7.8 14.3 C9 14.4 10 14.2 11.1 14.3" />
    <path d="M4.2 16.6 C5 16.5 5.6 16.7 6.3 16.6 C5.7 17.4 5 18.1 4.4 18.9 C5.2 19 5.8 18.8 6.5 18.9" />
  </>,
);

/** dd-04 "Now" pointer: The now line on the timeline: an inked arrowhead in the margin instead of a red dot */
export const DoodleNowPointer = defineDoodle('dd-04', '0 0 24 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M3.8 8.1 C6.6 9.5 9.6 10.9 12.6 12.1 C9.8 13.2 7 14.6 4.1 16 C4.5 13.4 4.4 10.6 3.8 8.1" fill="currentColor" fillOpacity=".22" />
      <path d="M14 12 C16.2 11.8 18.4 12.1 20.8 11.9" />
    </g>
    <path d="M3.8 8.1 C6.6 9.5 9.6 10.9 12.6 12.1 C9.8 13.2 7 14.6 4.1 16 C4.5 13.4 4.4 10.6 3.8 8.1" fill="currentColor" fillOpacity=".22" />
    <path d="M14 12 C16.2 11.8 18.4 12.1 20.8 11.9" />
  </>,
);

/** dd-05 Long-tail tick: Completing a task: the tick is drawn on (stroke animation) with a light haptic */
export const DoodleTickLong = defineDoodle('dd-05', '0 0 24 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M4.2 12.9 C5.6 13.7 7.4 15.4 9 17.8 C11.4 12.6 15.4 7.8 20.4 4.4" />
    </g>
    <path d="M4.2 12.9 C5.6 13.7 7.4 15.4 9 17.8 C11.4 12.6 15.4 7.8 20.4 4.4" />
  </>,
);

/** dd-06 Tick that escapes the box: Done state of a checklist item in Notes / habits */
export const DoodleTickEscape = defineDoodle('dd-06', '0 0 24 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M4.8 7.2 C8 6.8 11.4 7 14.4 7.1 C14.7 10.6 14.6 14.6 14.3 18.4 C11 18.7 8 18.6 5 18.4 C4.6 14.6 4.7 10.8 4.8 7.2" />
      <path d="M7.4 12.4 C8.4 13.2 9.6 14.6 10.4 15.8 C12.6 10.8 16.4 6.6 20.8 3.6" />
    </g>
    <path d="M4.8 7.2 C8 6.8 11.4 7 14.4 7.1 C14.7 10.6 14.6 14.6 14.3 18.4 C11 18.7 8 18.6 5 18.4 C4.6 14.6 4.7 10.8 4.8 7.2" />
    <path d="M7.4 12.4 C8.4 13.2 9.6 14.6 10.4 15.8 C12.6 10.8 16.4 6.6 20.8 3.6" />
  </>,
);

/** dd-07 Gentle streak flame: Streak count beside a habit (shown only when on; missing a day just hides it, no red) */
export const DoodleFlame = defineDoodle('dd-07', '0 0 24 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M12.2 20.3 C8.4 20.2 6 17.6 6.2 14.6 C6.4 11.8 8.4 10.6 9 8.2 C10.4 9.4 10.6 10.8 10.4 11.8 C12 10.2 12.6 7 11.8 3.8 C15.6 6 18.2 10.2 17.8 14.6 C17.5 17.8 15.4 20.2 12.2 20.3" />
      <path d="M12.1 18.2 C10.6 18.1 9.8 17 10 15.8 C10.2 14.6 11.4 14 11.6 12.8 C13.2 13.8 14.2 15.2 14 16.4 C13.8 17.6 13.1 18.2 12.1 18.2" />
    </g>
    <path d="M12.2 20.3 C8.4 20.2 6 17.6 6.2 14.6 C6.4 11.8 8.4 10.6 9 8.2 C10.4 9.4 10.6 10.8 10.4 11.8 C12 10.2 12.6 7 11.8 3.8 C15.6 6 18.2 10.2 17.8 14.6 C17.5 17.8 15.4 20.2 12.2 20.3" />
    <path d="M12.1 18.2 C10.6 18.1 9.8 17 10 15.8 C10.2 14.6 11.4 14 11.6 12.8 C13.2 13.8 14.2 15.2 14 16.4 C13.8 17.6 13.1 18.2 12.1 18.2" />
  </>,
);

/** dd-08 Sprout: Guilt-free streak: a plant that grows a leaf per logged day and simply waits (never wilts) when you skip */
export const DoodleSprout = defineDoodle('dd-08', '0 0 24 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M12 20.2 C12.1 17.2 11.8 14 12.1 10.8" />
      <path d="M12 14.2 C9.6 14.4 7 12.8 6.4 9.8 C9 9.4 11.4 11 12 14.2" />
      <path d="M12.1 11 C12.6 8 15 5.8 18 6 C17.8 9 15.4 11 12.1 11" />
      <path d="M7.4 20.4 C10.4 20.1 13.8 20.5 16.8 20.2" />
    </g>
    <path d="M12 20.2 C12.1 17.2 11.8 14 12.1 10.8" />
    <path d="M12 14.2 C9.6 14.4 7 12.8 6.4 9.8 C9 9.4 11.4 11 12 14.2" />
    <path d="M12.1 11 C12.6 8 15 5.8 18 6 C17.8 9 15.4 11 12.1 11" />
    <path d="M7.4 20.4 C10.4 20.1 13.8 20.5 16.8 20.2" />
  </>,
);

/** dd-09 Sun behind a cloud: Weather auto-context on a day heading */
export const DoodleSunCloud = defineDoodle('dd-09', '0 0 24 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M14.2 8.4 C14.8 6.2 17.2 5.1 19 6.3 C20.6 7.3 20.8 9.6 19.7 11" />
      <path d="M16.8 2.6 C16.8 3.2 16.9 3.7 16.8 4.2 M21.2 4.2 C20.8 4.6 20.5 4.9 20.1 5.2 M22.2 8.9 C21.8 8.9 21.4 9 21 8.9" />
      <path d="M6.6 18.6 C4.4 18.7 3 17.2 3.2 15.4 C3.4 13.6 5 12.6 6.6 12.9 C7 10.4 9.2 8.8 11.6 9 C14 9.2 15.6 11 15.8 13 C17.8 12.6 19.6 14 19.6 15.8 C19.6 17.6 18.2 18.7 16.4 18.6 C13 18.8 9.8 18.7 6.6 18.6" />
    </g>
    <path d="M14.2 8.4 C14.8 6.2 17.2 5.1 19 6.3 C20.6 7.3 20.8 9.6 19.7 11" />
    <path d="M16.8 2.6 C16.8 3.2 16.9 3.7 16.8 4.2 M21.2 4.2 C20.8 4.6 20.5 4.9 20.1 5.2 M22.2 8.9 C21.8 8.9 21.4 9 21 8.9" />
    <path d="M6.6 18.6 C4.4 18.7 3 17.2 3.2 15.4 C3.4 13.6 5 12.6 6.6 12.9 C7 10.4 9.2 8.8 11.6 9 C14 9.2 15.6 11 15.8 13 C17.8 12.6 19.6 14 19.6 15.8 C19.6 17.6 18.2 18.7 16.4 18.6 C13 18.8 9.8 18.7 6.6 18.6" />
  </>,
);

/** dd-10 Rain cloud: Weather auto-context; also a "rainy day" mood tag */
export const DoodleRainCloud = defineDoodle('dd-10', '0 0 24 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M6.8 13.6 C4.8 13.7 3.4 12.4 3.6 10.6 C3.8 9 5.2 8 6.8 8.3 C7.2 5.8 9.4 4.2 11.8 4.4 C14.2 4.6 15.8 6.4 16 8.4 C18 8 19.8 9.4 19.8 11.2 C19.8 12.8 18.4 13.7 16.6 13.6 C13.2 13.8 10 13.7 6.8 13.6" />
      <path d="M8 16.4 C7.7 17.4 7.4 18.2 7 19 M12.2 16.6 C11.9 17.8 11.6 18.8 11.2 20 M16.2 16.4 C15.9 17.3 15.6 18 15.3 18.8" />
    </g>
    <path d="M6.8 13.6 C4.8 13.7 3.4 12.4 3.6 10.6 C3.8 9 5.2 8 6.8 8.3 C7.2 5.8 9.4 4.2 11.8 4.4 C14.2 4.6 15.8 6.4 16 8.4 C18 8 19.8 9.4 19.8 11.2 C19.8 12.8 18.4 13.7 16.6 13.6 C13.2 13.8 10 13.7 6.8 13.6" />
    <path d="M8 16.4 C7.7 17.4 7.4 18.2 7 19 M12.2 16.6 C11.9 17.8 11.6 18.8 11.2 20 M16.2 16.4 C15.9 17.3 15.6 18 15.3 18.8" />
  </>,
);

/** dd-11 Content face: One-tap mood (1 of 5 faces), drawn not emoji */
export const DoodleFaceContent = defineDoodle('dd-11', '0 0 24 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M9.5 4.7 C10.4 4.7 13.4 4.3 15.1 4.9 C16.8 5.5 19 6.9 19.7 8.5 C20.5 10.2 20.5 12.8 19.8 14.6 C19.2 16.4 17.6 18.2 16 19.1 C14.4 20 11.9 20.2 10.2 19.8 C8.4 19.4 6.3 18.1 5.3 16.6 C4.3 15.1 3.9 12.7 4.2 10.9 C4.4 9.1 5.4 6.8 6.8 5.7 C8.2 4.6 11.4 4.5 12.4 4.3" />
      <path d="M9 9.4 C9.1 10 9 10.5 9.1 11 M15 9.3 C15 9.9 15.1 10.4 15 10.9" />
      <path d="M8 14 C9.6 16.4 14.2 16.6 16.2 13.8" />
    </g>
    <path d="M9.5 4.7 C10.4 4.7 13.4 4.3 15.1 4.9 C16.8 5.5 19 6.9 19.7 8.5 C20.5 10.2 20.5 12.8 19.8 14.6 C19.2 16.4 17.6 18.2 16 19.1 C14.4 20 11.9 20.2 10.2 19.8 C8.4 19.4 6.3 18.1 5.3 16.6 C4.3 15.1 3.9 12.7 4.2 10.9 C4.4 9.1 5.4 6.8 6.8 5.7 C8.2 4.6 11.4 4.5 12.4 4.3" />
    <path d="M9 9.4 C9.1 10 9 10.5 9.1 11 M15 9.3 C15 9.9 15.1 10.4 15 10.9" />
    <path d="M8 14 C9.6 16.4 14.2 16.6 16.2 13.8" />
  </>,
);

/** dd-12 Tired face: One-tap mood (1 of 5 faces) */
export const DoodleFaceTired = defineDoodle('dd-12', '0 0 24 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M9.5 4.6 C10.4 4.7 13.4 4.2 15.1 4.9 C16.8 5.6 18.8 7.1 19.5 8.7 C20.2 10.3 20.1 12.8 19.5 14.5 C18.9 16.2 17.4 18.1 15.9 18.9 C14.3 19.8 12 20.1 10.2 19.7 C8.4 19.3 6.4 18.1 5.3 16.6 C4.2 15.1 3.4 12.7 3.6 10.8 C3.8 9 5.2 6.6 6.7 5.6 C8.1 4.6 11.4 5 12.3 4.8" />
      <path d="M7.8 10.6 C8.4 10 9.4 10 10 10.6 M14 10.6 C14.6 10 15.6 10 16.2 10.6" />
      <path d="M8.8 15.4 C10.4 15 13.4 15.6 15.4 15.1" />
    </g>
    <path d="M9.5 4.6 C10.4 4.7 13.4 4.2 15.1 4.9 C16.8 5.6 18.8 7.1 19.5 8.7 C20.2 10.3 20.1 12.8 19.5 14.5 C18.9 16.2 17.4 18.1 15.9 18.9 C14.3 19.8 12 20.1 10.2 19.7 C8.4 19.3 6.4 18.1 5.3 16.6 C4.2 15.1 3.4 12.7 3.6 10.8 C3.8 9 5.2 6.6 6.7 5.6 C8.1 4.6 11.4 5 12.3 4.8" />
    <path d="M7.8 10.6 C8.4 10 9.4 10 10 10.6 M14 10.6 C14.6 10 15.6 10 16.2 10.6" />
    <path d="M8.8 15.4 C10.4 15 13.4 15.6 15.4 15.1" />
  </>,
);

/** dd-13 Coffee with steam: Café moments / "coffee" category; morning routine habit */
export const DoodleCoffee = defineDoodle('dd-13', '0 0 24 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M5.2 9.4 C8.6 9.1 12.6 9.2 15.6 9.4 C15.6 13.6 14.8 18.2 13.2 19.6 C11.2 20 9.4 20 7.6 19.6 C6 18.2 5.2 13.6 5.2 9.4" />
      <path d="M15.4 11.2 C17.6 10.6 19.2 11.8 18.8 13.6 C18.4 15.2 16.6 15.8 14.9 15.4" />
      <path d="M8.4 7.2 C7.6 6 9.2 5 8.4 3.6 M11.8 7.2 C11 6 12.6 5 11.8 3.4" />
      <path d="M3.6 20.8 C7.8 21.4 13.4 21.4 17.2 20.8" />
    </g>
    <path d="M5.2 9.4 C8.6 9.1 12.6 9.2 15.6 9.4 C15.6 13.6 14.8 18.2 13.2 19.6 C11.2 20 9.4 20 7.6 19.6 C6 18.2 5.2 13.6 5.2 9.4" />
    <path d="M15.4 11.2 C17.6 10.6 19.2 11.8 18.8 13.6 C18.4 15.2 16.6 15.8 14.9 15.4" />
    <path d="M8.4 7.2 C7.6 6 9.2 5 8.4 3.6 M11.8 7.2 C11 6 12.6 5 11.8 3.4" />
    <path d="M3.6 20.8 C7.8 21.4 13.4 21.4 17.2 20.8" />
  </>,
);

/** dd-14 Rice ball: "What to eat" picks and the food log */
export const DoodleRiceBall = defineDoodle('dd-14', '0 0 24 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M12 4.2 C14.6 6.8 18.4 12.4 19.4 16.2 C19.8 18.6 18 19.8 15.6 19.8 C13.2 19.9 10.6 19.9 8.2 19.8 C5.8 19.8 4.2 18.4 4.8 16 C6 12 9.4 6.8 12 4.2" />
      <path d="M9.2 19.8 C9.1 17.6 9.2 15.4 9.4 13.8 C11.2 13.6 13 13.7 14.7 13.8 C14.8 15.6 14.9 17.6 14.8 19.8" fill="currentColor" fillOpacity=".5" />
      <path d="M10.6 9.4 C10.9 9 11.3 8.9 11.6 9" />
    </g>
    <path d="M12 4.2 C14.6 6.8 18.4 12.4 19.4 16.2 C19.8 18.6 18 19.8 15.6 19.8 C13.2 19.9 10.6 19.9 8.2 19.8 C5.8 19.8 4.2 18.4 4.8 16 C6 12 9.4 6.8 12 4.2" />
    <path d="M9.2 19.8 C9.1 17.6 9.2 15.4 9.4 13.8 C11.2 13.6 13 13.7 14.7 13.8 C14.8 15.6 14.9 17.6 14.8 19.8" fill="currentColor" fillOpacity=".5" />
    <path d="M10.6 9.4 C10.9 9 11.3 8.9 11.6 9" />
  </>,
);

/** dd-15 Paper plane with trail: Travel day marker; "sent" confirmation for a letter-to-future-self */
export const DoodlePaperPlane = defineDoodle('dd-15', '0 0 24 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M3.4 11.6 C9 9.4 14.8 7 20.6 4.4 C18.8 10 17 15 15 20 C13.4 17.6 12 15.6 10.6 13.6 C8.2 13 5.8 12.4 3.4 11.6" />
      <path d="M10.6 13.6 C13.8 10.8 17 8 20.6 4.4" />
      <path d="M2.6 17 C3.4 17.4 4.2 17.6 5 17.8 M6.8 18.6 C7.6 19 8.4 19.2 9.2 19.4" />
    </g>
    <path d="M3.4 11.6 C9 9.4 14.8 7 20.6 4.4 C18.8 10 17 15 15 20 C13.4 17.6 12 15.6 10.6 13.6 C8.2 13 5.8 12.4 3.4 11.6" />
    <path d="M10.6 13.6 C13.8 10.8 17 8 20.6 4.4" />
    <path d="M2.6 17 C3.4 17.4 4.2 17.6 5 17.8 M6.8 18.6 C7.6 19 8.4 19.2 9.2 19.4" />
  </>,
);

/** dd-16 Envelope: Letter to future self / a weekly prompt that arrives like mail */
export const DoodleEnvelope = defineDoodle('dd-16', '0 0 24 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M3.8 7 C9 6.6 15.4 6.7 20.2 7 C20.5 10.6 20.4 14.4 20.2 17.6 C15 18 9 17.9 3.9 17.6 C3.5 14 3.6 10.4 3.8 7" />
      <path d="M4 7.2 C6.8 9.6 9.4 11.8 12 13 C14.8 11.6 17.4 9.4 20.1 7.2" />
    </g>
    <path d="M3.8 7 C9 6.6 15.4 6.7 20.2 7 C20.5 10.6 20.4 14.4 20.2 17.6 C15 18 9 17.9 3.9 17.6 C3.5 14 3.6 10.4 3.8 7" />
    <path d="M4 7.2 C6.8 9.6 9.4 11.8 12 13 C14.8 11.6 17.4 9.4 20.1 7.2" />
  </>,
);

/** dd-17 Scribbled heart: Favourite a moment (tap to fill in) */
export const DoodleHeart = defineDoodle('dd-17', '0 0 24 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M12 19.6 C8.4 17 4 13.8 4.2 9.6 C4.4 6.6 7.6 5.2 9.8 6.8 C10.8 7.4 11.6 8.4 12 9.4 C12.6 7.8 14 6.2 16 6 C18.6 5.8 20.2 8 19.8 10.4 C19.2 14 15.4 16.8 12.4 19.9" />
    </g>
    <path d="M12 19.6 C8.4 17 4 13.8 4.2 9.6 C4.4 6.6 7.6 5.2 9.8 6.8 C10.8 7.4 11.6 8.4 12 9.4 C12.6 7.8 14 6.2 16 6 C18.6 5.8 20.2 8 19.8 10.4 C19.2 14 15.4 16.8 12.4 19.9" />
  </>,
);

/** dd-18 Sleeping cat: Empty-day hint: "nothing logged yet, the cat is napping" (one handwritten line under it) */
export const DoodleSleepingCat = defineDoodle('dd-18', '0 0 32 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M11.6 17.4 C12.8 15.2 11.8 11.8 8.6 11.6 C5.6 11.6 4.2 14.2 4.8 16.6 C5.2 18.4 6.8 19.4 8.6 19.4" />
      <path d="M5.4 12.8 C5.2 11.6 5.3 10.4 5.6 9.4 C6.4 10 7 10.6 7.4 11.6 M9.8 11.6 C10.4 10.6 11 9.8 11.6 9.2 C11.9 10.2 12 11.2 11.9 12.4" />
      <path d="M6.1 15.2 C6.4 15.6 6.9 15.6 7.2 15.2 M9.1 15.2 C9.4 15.6 9.9 15.6 10.2 15.2" />
      <path d="M11.8 12.2 C16 10.4 22.6 11 25.4 14.6 C27 16.8 26 19.6 22.8 19.7 C18.4 19.9 13 19.8 8.6 19.4" />
      <path d="M25.8 17.2 C28.4 17.4 29.4 14.8 27.8 13" />
      <path d="M20.6 4.6 C21.4 4.5 22 4.7 22.7 4.6 C22.1 5.4 21.4 6.1 20.8 6.9 C21.6 7 22.2 6.8 22.9 6.9 M25.2 2.4 C25.7 2.3 26.1 2.4 26.6 2.3 C26.2 2.9 25.7 3.4 25.3 3.9 C25.8 4 26.2 3.9 26.7 3.9" />
    </g>
    <path d="M11.6 17.4 C12.8 15.2 11.8 11.8 8.6 11.6 C5.6 11.6 4.2 14.2 4.8 16.6 C5.2 18.4 6.8 19.4 8.6 19.4" />
    <path d="M5.4 12.8 C5.2 11.6 5.3 10.4 5.6 9.4 C6.4 10 7 10.6 7.4 11.6 M9.8 11.6 C10.4 10.6 11 9.8 11.6 9.2 C11.9 10.2 12 11.2 11.9 12.4" />
    <path d="M6.1 15.2 C6.4 15.6 6.9 15.6 7.2 15.2 M9.1 15.2 C9.4 15.6 9.9 15.6 10.2 15.2" />
    <path d="M11.8 12.2 C16 10.4 22.6 11 25.4 14.6 C27 16.8 26 19.6 22.8 19.7 C18.4 19.9 13 19.8 8.6 19.4" />
    <path d="M25.8 17.2 C28.4 17.4 29.4 14.8 27.8 13" />
    <path d="M20.6 4.6 C21.4 4.5 22 4.7 22.7 4.6 C22.1 5.4 21.4 6.1 20.8 6.9 C21.6 7 22.2 6.8 22.9 6.9 M25.2 2.4 C25.7 2.3 26.1 2.4 26.6 2.3 C26.2 2.9 25.7 3.4 25.3 3.9 C25.8 4 26.2 3.9 26.7 3.9" />
  </>,
);

/** dd-19 Train ticket stub: Edge for a transport moment in Recap; trip day header */
export const DoodleTicketStub = defineDoodle('dd-19', '0 0 48 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M3.4 5.2 C14 4.8 28 5 44.6 5.3 C44.4 7.4 44.8 8.8 43.4 9.6 C42.2 10.6 42.3 13.4 43.6 14.4 C44.8 15.4 44.5 17 44.6 18.8 C30 19.2 15 19 3.6 18.7 C3.5 16.8 3.8 15.2 4.6 14.4 C5.8 13.2 5.6 10.6 4.4 9.6 C3.6 8.8 3.3 7.2 3.4 5.2" />
      <path d="M33.4 6.8 L33.4 7.6 M33.5 9.6 L33.4 10.4 M33.4 12.4 L33.5 13.2 M33.4 15.2 L33.4 16 M33.5 17.2 L33.4 17.6" />
      <path d="M9 10 C13 9.7 18 9.9 24 9.8 M9 13.8 C12 13.6 15 13.8 18.6 13.7" />
      <path d="M36.8 12 C38.4 11.9 39.8 12.1 40.6 12 M39.2 10.8 C39.8 11.2 40.4 11.6 40.7 12 C40.3 12.4 39.8 12.8 39.2 13.2" />
    </g>
    <path d="M3.4 5.2 C14 4.8 28 5 44.6 5.3 C44.4 7.4 44.8 8.8 43.4 9.6 C42.2 10.6 42.3 13.4 43.6 14.4 C44.8 15.4 44.5 17 44.6 18.8 C30 19.2 15 19 3.6 18.7 C3.5 16.8 3.8 15.2 4.6 14.4 C5.8 13.2 5.6 10.6 4.4 9.6 C3.6 8.8 3.3 7.2 3.4 5.2" />
    <path d="M33.4 6.8 L33.4 7.6 M33.5 9.6 L33.4 10.4 M33.4 12.4 L33.5 13.2 M33.4 15.2 L33.4 16 M33.5 17.2 L33.4 17.6" />
    <path d="M9 10 C13 9.7 18 9.9 24 9.8 M9 13.8 C12 13.6 15 13.8 18.6 13.7" />
    <path d="M36.8 12 C38.4 11.9 39.8 12.1 40.6 12 M39.2 10.8 C39.8 11.2 40.4 11.6 40.7 12 C40.3 12.4 39.8 12.8 39.2 13.2" />
  </>,
);

/** dd-20 Loop arrow: Onboarding by doing: points from a hint to the composer ("write it here") */
export const DoodleLoopArrow = defineDoodle('dd-20', '0 0 24 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M3.4 16.6 C6 17.6 8.6 16.8 9.6 14.6 C10.6 12.4 9 10.6 7.6 11.6 C6.2 12.6 7.4 15.2 10 15.8 C13.6 16.6 17.4 13.6 19.8 9.6" />
      <path d="M16.2 9.4 C17.4 9.6 18.6 9.8 19.9 9.5 C20 10.8 19.8 12 19.5 13.1" />
    </g>
    <path d="M3.4 16.6 C6 17.6 8.6 16.8 9.6 14.6 C10.6 12.4 9 10.6 7.6 11.6 C6.2 12.6 7.4 15.2 10 15.8 C13.6 16.6 17.4 13.6 19.8 9.6" />
    <path d="M16.2 9.4 C17.4 9.6 18.6 9.8 19.9 9.5 C20 10.8 19.8 12 19.5 13.1" />
  </>,
);

/** dd-21 Curved arrow down: Margin note pointing at a photo or line ("this one!") */
export const DoodleCurvedArrow = defineDoodle('dd-21', '0 0 24 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M20.4 4.4 C16 4.6 10.6 6.8 8 11.4 C6.6 13.8 6 16.4 6.2 19.4" />
      <path d="M3.4 16.4 C4.4 17.4 5.2 18.4 6.1 19.6 C7.2 18.4 8.2 17.4 9.4 16.6" />
    </g>
    <path d="M20.4 4.4 C16 4.6 10.6 6.8 8 11.4 C6.6 13.8 6 16.4 6.2 19.4" />
    <path d="M3.4 16.4 C4.4 17.4 5.2 18.4 6.1 19.6 C7.2 18.4 8.2 17.4 9.4 16.6" />
  </>,
);

/** dd-22 Highlighter swipe: Behind one key word of the day (the day's visual centre); never on whole paragraphs */
export const DoodleHighlighter = defineDoodle('dd-22', '0 0 96 24', { fill: 'none' },
  <>
    <path d="M5 9.8 C22 8.2 52 9.4 91.4 7.8 C90.2 10.6 91.8 13.6 90.8 15.8 C62 17 31 15.4 5.4 16.6 C6.6 14.6 4.2 12.2 5 9.8 Z" fill="currentColor" fillOpacity=".26" />
    <path d="M8 12.6 C30 11.8 60 12.8 87 11.6" stroke="currentColor" strokeOpacity=".14" strokeWidth="3" strokeLinecap="round" />
  </>,
);

/** dd-23 Curly brace: Group several moments with one handwritten note ("the whole afternoon at the lake") */
export const DoodleCurlyBrace = defineDoodle('dd-23', '0 0 24 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M9.4 3.4 C6.6 3.5 6.8 5.6 6.9 8 C7 10.2 6.6 11.6 4.2 12 C6.6 12.4 7 13.8 6.9 16 C6.8 18.4 6.6 20.5 9.4 20.6" />
      <path d="M12 12 C14.4 11.9 17 12.1 19.8 11.9" />
    </g>
    <path d="M9.4 3.4 C6.6 3.5 6.8 5.6 6.9 8 C7 10.2 6.6 11.6 4.2 12 C6.6 12.4 7 13.8 6.9 16 C6.8 18.4 6.6 20.5 9.4 20.6" />
    <path d="M12 12 C14.4 11.9 17 12.1 19.8 11.9" />
  </>,
);

/** dd-24 Tally marks: Count of revisits / days in a row, written as tallies instead of a number badge */
export const DoodleTally = defineDoodle('dd-24', '0 0 32 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M6 5.4 C6.2 10 5.9 14.6 6.2 19 M10.4 5 C10.2 9.8 10.5 14.4 10.3 19.2 M14.6 5.6 C14.8 10.2 14.5 14.8 14.8 18.8 M19 5.2 C18.8 9.8 19.1 14.6 18.9 19" />
      <path d="M3.2 15.8 C9 12.6 15.4 9.6 22.4 7.4" />
      <path d="M25.6 6 C25.8 10.4 25.5 14.6 25.8 18.8" />
    </g>
    <path d="M6 5.4 C6.2 10 5.9 14.6 6.2 19 M10.4 5 C10.2 9.8 10.5 14.4 10.3 19.2 M14.6 5.6 C14.8 10.2 14.5 14.8 14.8 18.8 M19 5.2 C18.8 9.8 19.1 14.6 18.9 19" />
    <path d="M3.2 15.8 C9 12.6 15.4 9.6 22.4 7.4" />
    <path d="M25.6 6 C25.8 10.4 25.5 14.6 25.8 18.8" />
  </>,
);

/** dd-25 Hand-lettered 1 2 3: Week numbers, step numbers in onboarding, ranking in "what to eat" */
export const DoodleNumerals = defineDoodle('dd-25', '0 0 48 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M6 8.2 C7 7.2 8 6 9.2 5 C9.1 10 9.3 14 9.1 19 M6.6 19.1 C8 19.2 9.6 19 11.4 19.1" />
      <path d="M16 8.4 C16.6 5.6 21 5 21.8 7.8 C22.4 10 20 12.4 15.6 18.8 C18 18.9 20.4 18.7 22.8 18.9" />
      <path d="M27.6 7.2 C29.2 5 33.4 5.2 33.6 8 C33.8 10.2 31.6 11.4 30.2 11.8 C32.6 11.8 34.4 13.4 34.2 15.8 C34 18.6 29.6 19.8 27.4 17.8" />
    </g>
    <path d="M6 8.2 C7 7.2 8 6 9.2 5 C9.1 10 9.3 14 9.1 19 M6.6 19.1 C8 19.2 9.6 19 11.4 19.1" />
    <path d="M16 8.4 C16.6 5.6 21 5 21.8 7.8 C22.4 10 20 12.4 15.6 18.8 C18 18.9 20.4 18.7 22.8 18.9" />
    <path d="M27.6 7.2 C29.2 5 33.4 5.2 33.6 8 C33.8 10.2 31.6 11.4 30.2 11.8 C32.6 11.8 34.4 13.4 34.2 15.8 C34 18.6 29.6 19.8 27.4 17.8" />
  </>,
);

/** dd-26 Short wavy divider: Between days in a week agenda; short and centred, never full-width */
export const DoodleWavyDivider = defineDoodle('dd-26', '0 0 120 16', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M10.5 6.8 C11.7 7.5 15.1 11.7 17.4 11.4 C19.7 11 22.1 4.7 24.5 4.9 C26.8 5 29.1 12.4 31.3 12.2 C33.6 11.9 35.6 3.5 38 3.6 C40.5 3.6 43.9 12.2 46.2 12.2 C48.5 12.3 49.7 4 51.9 3.9 C54.1 3.9 57.1 11.8 59.6 11.7 C62.1 11.7 64.2 3.5 66.7 3.6 C69.2 3.6 72.4 12 74.7 12.2 C77 12.4 78.3 4.6 80.5 4.6 C82.7 4.6 85.6 12.3 88 12.3 C90.4 12.3 92.3 4.7 95 4.6 C97.6 4.5 101.5 11.3 103.8 11.8 C106.2 12.2 108.3 7.8 109.2 7" />
    </g>
    <path d="M10.5 6.8 C11.7 7.5 15.1 11.7 17.4 11.4 C19.7 11 22.1 4.7 24.5 4.9 C26.8 5 29.1 12.4 31.3 12.2 C33.6 11.9 35.6 3.5 38 3.6 C40.5 3.6 43.9 12.2 46.2 12.2 C48.5 12.3 49.7 4 51.9 3.9 C54.1 3.9 57.1 11.8 59.6 11.7 C62.1 11.7 64.2 3.5 66.7 3.6 C69.2 3.6 72.4 12 74.7 12.2 C77 12.4 78.3 4.6 80.5 4.6 C82.7 4.6 85.6 12.3 88 12.3 C90.4 12.3 92.3 4.7 95 4.6 C97.6 4.5 101.5 11.3 103.8 11.8 C106.2 12.2 108.3 7.8 109.2 7" />
  </>,
);

/** dd-27 Leafy sprig divider: Section break on Recap / end of the day page ("that's the day") */
export const DoodleSprigDivider = defineDoodle('dd-27', '0 0 120 16', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M14 9 C34 7.6 52 9.8 70 8.4 C82 7.6 96 8.8 106 8" />
      <path d="M26 8.6 C27.2 4.1 32 3.3499999999999996 32.8 4.6 C30.4 6.85 28 8.1 26 8.6" />
      <path d="M44 8.6 C45.2 13.1 50 13.85 50.8 12.6 C48.4 10.35 46 9.1 44 8.6" />
      <path d="M62 8.6 C63.2 4.1 68 3.3499999999999996 68.80000000000001 4.6 C66.4 6.85 64 8.1 62 8.6" />
      <path d="M80 8.6 C81.2 13.1 86 13.85 86.80000000000001 12.6 C84.4 10.35 82 9.1 80 8.6" />
      <path d="M96 8.6 C97.2 4.1 102 3.3499999999999996 102.80000000000001 4.6 C100.4 6.85 98 8.1 96 8.6" />
      <path d="M8 8.6 C8.6 8.4 9 8.8 8.6 9.2 M110.6 7.8 C111.2 7.6 111.6 8 111.2 8.4" />
    </g>
    <path d="M14 9 C34 7.6 52 9.8 70 8.4 C82 7.6 96 8.8 106 8" />
    <path d="M26 8.6 C27.2 4.1 32 3.3499999999999996 32.8 4.6 C30.4 6.85 28 8.1 26 8.6" />
    <path d="M44 8.6 C45.2 13.1 50 13.85 50.8 12.6 C48.4 10.35 46 9.1 44 8.6" />
    <path d="M62 8.6 C63.2 4.1 68 3.3499999999999996 68.80000000000001 4.6 C66.4 6.85 64 8.1 62 8.6" />
    <path d="M80 8.6 C81.2 13.1 86 13.85 86.80000000000001 12.6 C84.4 10.35 82 9.1 80 8.6" />
    <path d="M96 8.6 C97.2 4.1 102 3.3499999999999996 102.80000000000001 4.6 C100.4 6.85 98 8.1 96 8.6" />
    <path d="M8 8.6 C8.6 8.4 9 8.8 8.6 9.2 M110.6 7.8 C111.2 7.6 111.6 8 111.2 8.4" />
  </>,
);

/** dd-28 Loop-de-loop underline: Under a title that marks something special (birthday, trip start) */
export const DoodleLoopUnderline = defineDoodle('dd-28', '0 0 96 16', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M4 10 C14 9.6 20 10.4 26 9.4 C31 8.4 32 3.4 29 3.6 C26 3.8 27 9.6 33 10 C42 10.6 50 9 56 9.6 C61 10 62 4.6 59.4 4.4 C56.6 4.4 57.4 10 63 10.4 C72 10.8 82 9.6 92 9.2" />
    </g>
    <path d="M4 10 C14 9.6 20 10.4 26 9.4 C31 8.4 32 3.4 29 3.6 C26 3.8 27 9.6 33 10 C42 10.6 50 9 56 9.6 C61 10 62 4.6 59.4 4.4 C56.6 4.4 57.4 10 63 10.4 C72 10.8 82 9.6 92 9.2" />
  </>,
);

/** dd-29 Torn paper edge: Top edge of a pasted note or the bottom of a Recap photo strip */
export const DoodleTornEdge = defineDoodle('dd-29', '0 0 120 16', { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <path d="M0 7.7 L3.5 6.6 L7.2 7.7 L10.6 8 L13.9 3.9 L18.2 7.6 L21.1 5.2 L26.1 5.6 L28.7 4.9 L32.9 7.5 L35.7 4.9 L39.4 4.6 L42.5 4.3 L45.9 5.1 L47.8 7.7 L50.2 3.7 L54.3 5.9 L57.8 7.2 L60.3 7 L63.7 6.3 L66.1 4.5 L70.3 6.2 L73 7.8 L77.3 4.7 L79.2 4.7 L81 5.9 L83.4 6.3 L85.6 5.5 L90.4 7.3 L93.5 7.6 L95.7 4.6 L99.4 8 L104.3 6.5 L109.4 5 L113.2 5 L117.1 5 L119.8 8 L120 6 L120 16 L0 16 Z" fill="currentColor" fillOpacity=".12" stroke="none" />
    <path d="M0 7.7 L3.5 6.6 L7.2 7.7 L10.6 8 L13.9 3.9 L18.2 7.6 L21.1 5.2 L26.1 5.6 L28.7 4.9 L32.9 7.5 L35.7 4.9 L39.4 4.6 L42.5 4.3 L45.9 5.1 L47.8 7.7 L50.2 3.7 L54.3 5.9 L57.8 7.2 L60.3 7 L63.7 6.3 L66.1 4.5 L70.3 6.2 L73 7.8 L77.3 4.7 L79.2 4.7 L81 5.9 L83.4 6.3 L85.6 5.5 L90.4 7.3 L93.5 7.6 L95.7 4.6 L99.4 8 L104.3 6.5 L109.4 5 L113.2 5 L117.1 5 L119.8 8 L120 6" strokeWidth="1.1" />
    <path d="M35.7 4.9 l-0.5 -2.5 M45.9 5.1 l0.4 -1.2 M47.8 7.7 l0.2 -1.5 M99.4 8 l0.3 -2 M109.4 5 l-0.7 -2.5 M35.7 4.9 l0 -1.1 M113.2 5 l0.2 -1.4 M70.3 6.2 l-0.3 -2 M66.1 4.5 l-0.5 -1.4" strokeWidth=".6" strokeOpacity=".6" />
  </>,
);

/** dd-30 Speech bubble frame: A quoted line someone said today; Life Replay's "you wrote this" note */
export const DoodleSpeechBubble = defineDoodle('dd-30', '0 0 24 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M5 5.4 C9.6 4.6 15 4.8 19.4 5.6 C20.6 8 20.8 11.4 19.6 13.8 C16.4 14.6 12.8 14.6 10.6 14.4 C9.2 16 7.8 17.6 5.8 18.8 C6.4 17.2 6.8 15.8 6.8 14.2 C5.4 13.8 4.2 13.2 4 12 C3.6 9.6 3.8 7.2 5 5.4" />
    </g>
    <path d="M5 5.4 C9.6 4.6 15 4.8 19.4 5.6 C20.6 8 20.8 11.4 19.6 13.8 C16.4 14.6 12.8 14.6 10.6 14.4 C9.2 16 7.8 17.6 5.8 18.8 C6.4 17.2 6.8 15.8 6.8 14.2 C5.4 13.8 4.2 13.2 4 12 C3.6 9.6 3.8 7.2 5 5.4" />
  </>,
);

/** dd-31 Photo corners: Hold a photo print on the page (two opposite corners only) */
export const DoodlePhotoCorners = defineDoodle('dd-31', '0 0 24 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M3.4 3.6 C8.8 3.4 14.6 3.6 19.6 3.5 C14.4 8.6 9 14 3.6 19.4 C3.3 14 3.5 8.8 3.4 3.6" fill="currentColor" fillOpacity=".14" />
      <path d="M6.6 6.6 C9 6.5 11.2 6.6 13.2 6.5" />
    </g>
    <path d="M3.4 3.6 C8.8 3.4 14.6 3.6 19.6 3.5 C14.4 8.6 9 14 3.6 19.4 C3.3 14 3.5 8.8 3.4 3.6" fill="currentColor" fillOpacity=".14" />
    <path d="M6.6 6.6 C9 6.5 11.2 6.6 13.2 6.5" />
  </>,
);

/** dd-32 Drawn-twice photo frame: A hand-inked frame around a single photo in the day's visual centre (instead of a card) */
export const DoodlePhotoFrame = defineDoodle('dd-32', '0 0 64 48', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <path d="M4.5 3 Q18 3.4 31.9 3.4 Q46.1 3.9 60.6 4 Q60.3 13.9 60 23.3 Q59.8 33.3 59.5 44.1 Q45.7 43.6 31.3 43.5 Q18.3 43.9 4.5 43.9 Q4.4 34.6 4.4 24.8 Q4.1 13.8 4.5 3 L10.6 3.5" />
    <path d="M4.5 5.3 Q18.6 4.9 32.4 5.3 Q46.1 4.6 60.6 4.9 Q60.8 14.4 60.9 24.1 Q60.9 34.1 60.4 43.5 Q46.2 43.6 32.9 43.9 Q19.1 43.9 5.6 43.9 Q5 34.9 4.9 26 Q4.3 16 4.5 5.3 L10.7 5.8" strokeOpacity=".45" strokeWidth="1" />
    <path d="M47 41.4 C47.4 40 49.4 40.2 49.6 41.6 C49.8 40.2 52 40 52 41.6 C52 43.2 50 44 49.6 44.8 C49 44 47 43 47 41.4" />
  </>,
);

/** dd-33 Page curl corner: Bottom-right of the Recap page: drag/tap to go to yesterday (a visible swipe affordance) */
export const DoodlePageCurl = defineDoodle('dd-33', '0 0 24 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g opacity=".35" transform="translate(0.45 0.35)">
      <path d="M3.4 4 C9 3.8 15 4.1 20.6 3.9 C20.8 8 20.5 11.6 20.6 14.6" />
      <path d="M3.4 4.2 C3.2 9.6 3.5 15 3.4 20.6 C7.6 20.4 11.4 20.7 14.6 20.6" />
      <path d="M14.6 20.6 C14.2 18.4 14.5 16.2 15.3 15.3 C16.3 14.6 18.5 14.4 20.6 14.6 C18.6 16.6 16.6 18.6 14.6 20.6" fill="currentColor" fillOpacity=".18" />
    </g>
    <path d="M3.4 4 C9 3.8 15 4.1 20.6 3.9 C20.8 8 20.5 11.6 20.6 14.6" />
    <path d="M3.4 4.2 C3.2 9.6 3.5 15 3.4 20.6 C7.6 20.4 11.4 20.7 14.6 20.6" />
    <path d="M14.6 20.6 C14.2 18.4 14.5 16.2 15.3 15.3 C16.3 14.6 18.5 14.4 20.6 14.6 C18.6 16.6 16.6 18.6 14.6 20.6" fill="currentColor" fillOpacity=".18" />
  </>,
);

/** dd-34 Washi tape, terracotta stripes: Holds a photo print at a slight angle (max two strips a day; colour picked from the photo when possible) */
export const DoodleWashiTerracotta = defineDoodle('dd-34', '0 0 72 24', { fill: 'none' },
  <>
    <g transform="rotate(-4 36 12)">
      <path d="M6.2 4 C24 3.6 46 4.4 65.6 4 L64.7 6 L64.6 8 L65.6 10 L67 12 L66.7 14 L65.1 16 L65.6 18 L66.3 20 C46 20.4 24 19.6 6.2 20 L6.2 18 L5.4 16 L6.4 14 L6.2 12 L4.9 10 L4.7 8 L4.8 6 L6.2 4 Z" fill={INK.terracotta} fillOpacity=".55" />
      <path d="M12 19 L17 5 M18.2 19 L23.2 5 M24.4 19 L29.4 5 M30.6 19 L35.6 5 M36.8 19 L41.8 5 M43 19 L48 5 M49.2 19 L54.2 5 M55.4 19 L60.4 5 M61.6 19 L66.6 5" stroke={INK.terracottaLight} strokeOpacity=".55" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M6.2 4 C24 3.6 46 4.4 65.6 4 L64.7 6 L64.6 8 L65.6 10 L67 12 L66.7 14 L65.1 16 L65.6 18 L66.3 20 C46 20.4 24 19.6 6.2 20 L6.2 18 L5.4 16 L6.4 14 L6.2 12 L4.9 10 L4.7 8 L4.8 6 L6.2 4 Z" stroke="currentColor" strokeOpacity=".35" strokeWidth=".8" strokeLinejoin="round" />
    </g>
  </>,
);

/** dd-35 Washi tape, sage dots: Second tape style for calm / health days */
export const DoodleWashiSage = defineDoodle('dd-35', '0 0 72 24', { fill: 'none' },
  <>
    <g transform="rotate(-4 36 12)">
      <path d="M5.2 4 C24 3.6 46 4.4 65 4 L65.3 6 L65.6 8 L65.5 10 L64.7 12 L64.6 14 L66.7 16 L66 18 L64.8 20 C46 20.4 24 19.6 6.5 20 L7.3 18 L6.3 16 L6.4 14 L5.3 12 L5.6 10 L5.7 8 L5.5 6 L5.2 4 Z" fill={INK.sage} fillOpacity=".55" />
      <g fill={INK.cream} fillOpacity=".7">
        <circle cx="13" cy="15" r="1.3" />
        <circle cx="20" cy="9" r="1.3" />
        <circle cx="27" cy="15" r="1.3" />
        <circle cx="34" cy="9" r="1.3" />
        <circle cx="41" cy="15" r="1.3" />
        <circle cx="48" cy="9" r="1.3" />
        <circle cx="55" cy="15" r="1.3" />
        <circle cx="62" cy="9" r="1.3" />
      </g>
      <path d="M5.2 4 C24 3.6 46 4.4 65 4 L65.3 6 L65.6 8 L65.5 10 L64.7 12 L64.6 14 L66.7 16 L66 18 L64.8 20 C46 20.4 24 19.6 6.5 20 L7.3 18 L6.3 16 L6.4 14 L5.3 12 L5.6 10 L5.7 8 L5.5 6 L5.2 4 Z" stroke="currentColor" strokeOpacity=".35" strokeWidth=".8" strokeLinejoin="round" />
    </g>
  </>,
);

/** dd-36 Sticky note with folded corner: Life Replay / "on this day" note: slight tilt, tape on top */
export const DoodleStickyNote = defineDoodle('dd-36', '0 0 24 24', { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g transform="rotate(-5 12 12)">
      <path d="M4.6 4.4 C9 4.1 14.8 4.3 19.4 4.5 C19.6 8.6 19.5 12.6 19.3 15.2 L15.2 19.6 C11.4 19.8 7.8 19.7 4.8 19.5 C4.4 14.6 4.4 9.2 4.6 4.4 Z" fill={INK.cream} fillOpacity=".85" />
      <path d="M15.2 19.6 C15.1 17.8 15.4 16 19.3 15.2 C17.6 16.8 16.4 18 15.2 19.6 Z" fill={INK.ochre} fillOpacity=".55" />
      <path d="M4.6 4.4 C9 4.1 14.8 4.3 19.4 4.5 C19.6 8.6 19.5 12.6 19.3 15.2 L15.2 19.6 C11.4 19.8 7.8 19.7 4.8 19.5 C4.4 14.6 4.4 9.2 4.6 4.4" stroke="currentColor" strokeOpacity=".5" strokeWidth="1" />
      <path d="M7.6 9 C10 8.8 13 9 16 8.9 M7.6 12.2 C9.4 12 11.4 12.2 13.2 12.1" stroke={INK.ochre} strokeWidth="1.2" />
    </g>
  </>,
);

/** dd-37 Round thumbtack: Pin a note or a must-do to the top of Plan */
export const DoodleThumbtack = defineDoodle('dd-37', '0 0 24 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <path d="M16.4 14.6 C15.2 16.4 13 17.4 10.6 17.2" strokeOpacity=".35" strokeWidth="2.2" />
    <path d="M9 4.6 C9.7 4.7 12.1 4.5 13.4 5.1 C14.6 5.6 16.1 6.8 16.6 8 C17.2 9.2 17.2 11.1 16.7 12.4 C16.3 13.7 15.2 15 14 15.7 C12.9 16.4 11.1 17.1 9.8 16.8 C8.5 16.6 7 15.4 6.1 14.2 C5.3 13.1 4.7 11.4 4.8 10 C4.9 8.7 5.9 7.1 6.9 6.2 C7.9 5.3 10.2 5 10.9 4.7" fill={INK.terracotta} fillOpacity=".8" />
    <path d="M9.9 7.5 C10.3 7.5 11.6 7.3 12.3 7.6 C12.9 7.9 13.5 8.6 13.8 9.3 C14.1 9.9 14.3 10.8 14.1 11.5 C13.9 12.1 13.3 12.8 12.6 13.2 C12 13.6 11.2 13.9 10.5 13.8 C9.8 13.7 8.9 13.2 8.5 12.7 C8 12.1 7.8 11.2 7.8 10.5 C7.8 9.7 8.1 8.7 8.6 8.3 C9.1 7.8 10.4 7.8 10.8 7.7" fill={INK.terracottaLight} fillOpacity=".5" strokeOpacity=".55" />
    <path d="M8.2 8.2 C8.6 7.4 9.4 6.8 10.2 6.7" stroke={INK.terracottaLight} strokeWidth="1.2" />
  </>,
);

/** dd-38 Paperclip: Attach a receipt / ticket photo to a moment */
export const DoodlePaperclip = defineDoodle('dd-38', '0 0 24 24', { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' },
  <>
    <g transform="rotate(18 12 12)">
      <g opacity=".35" transform="translate(0.45 0.35)">
        <path d="M10.7 8.4 C10.6 11 10.8 14 10.6 16.6 C10.6 18.4 13.5 18.5 13.4 16.6 C13.3 12.8 13.5 9 13.4 5.2 C13.3 2.6 8.1 2.5 8 5.2 C7.9 9.6 8.1 14 8 18.4 C8 21.9 16.1 21.8 16 18.4 C15.9 14.8 16.1 11.2 16 7.6" />
      </g>
      <path d="M10.7 8.4 C10.6 11 10.8 14 10.6 16.6 C10.6 18.4 13.5 18.5 13.4 16.6 C13.3 12.8 13.5 9 13.4 5.2 C13.3 2.6 8.1 2.5 8 5.2 C7.9 9.6 8.1 14 8 18.4 C8 21.9 16.1 21.8 16 18.4 C15.9 14.8 16.1 11.2 16 7.6" />
    </g>
  </>,
);

/** dd-39 Worn postmark: Date stamp on Life Replay's last line and on everyday keepsakes (dusty-blue ink, gaps like worn rubber) */
export const DoodlePostmark = defineDoodle('dd-39', '0 0 48 24', { fill: 'none', stroke: INK.postmark, strokeLinecap: 'round', strokeLinejoin: 'round', strokeOpacity: '.9' },
  <>
    <path d="M9.9 3 C11 3.1 14.6 2.7 16.6 3.5 C18.5 4.3 20.6 6.1 21.5 7.9 C22.5 9.8 22.7 12.6 22.1 14.6 C21.6 16.6 19.8 18.8 18 19.9 C16.3 21 13.6 21.4 11.5 21.1 C9.5 20.7 7.2 19.4 5.9 17.8 C4.5 16.3 3.4 13.7 3.5 11.6 C3.6 9.6 4.8 6.9 6.3 5.6 C7.8 4.2 11.3 3.7 12.3 3.3 M10.8 5.5 C11.6 5.5 14.2 5.1 15.6 5.7 C17 6.2 18.5 7.6 19.2 8.9 C19.8 10.3 20 12.3 19.6 13.7 C19.2 15.2 18.1 16.8 16.8 17.6 C15.6 18.5 13.7 19 12.1 18.9 C10.6 18.7 8.7 17.9 7.7 16.7 C6.6 15.6 5.8 13.6 5.8 12.1 C5.8 10.5 6.5 8.4 7.6 7.3 C8.6 6.3 11.3 5.9 12.1 5.6" strokeWidth="1.2" />
    <path d="M9.4 12.4 C11.6 12.2 14.4 12.4 16.6 12.2 M10.6 9.4 C12.2 9.2 13.8 9.4 15.4 9.2 M11.4 15.4 C12.4 15.3 13.6 15.4 14.6 15.3" strokeWidth="1" />
    <path d="M24.6 7.5 C27.4 5.9 30.4 9.1 33.2 7.5 C36 5.9 39 9.1 41.8 7.5 C43 6.8 44.2 7 45.4 7.5 M24.6 12 C27.4 10.4 30.4 13.6 33.2 12 C36 10.4 39 13.6 41.8 12 C43 11.3 44.2 11.5 45.4 12 M24.6 16.5 C27.4 14.9 30.4 18.1 33.2 16.5 C36 14.9 39 18.1 41.8 16.5 C43 15.8 44.2 16 45.4 16.5" strokeWidth="1.1" strokeDasharray="7 1.4 11 2 5 1.2" />
  </>,
);

export const DOODLE_REGISTRY = {
  'dd-01': { Component: DoodleDateCircle, name: "Loose date circle", nameZh: "随手圈日期", group: 'markers' },
  'dd-02': { Component: DoodleSunrise, name: "Sunrise over a line", nameZh: "日出起床", group: 'markers' },
  'dd-03': { Component: DoodleZzz, name: "Sleepy zzz", nameZh: "困了 zzz", group: 'markers' },
  'dd-04': { Component: DoodleNowPointer, name: "\"Now\" pointer", nameZh: "此刻箭头", group: 'markers' },
  'dd-05': { Component: DoodleTickLong, name: "Long-tail tick", nameZh: "一笔勾", group: 'markers' },
  'dd-06': { Component: DoodleTickEscape, name: "Tick that escapes the box", nameZh: "打勾出框", group: 'markers' },
  'dd-07': { Component: DoodleFlame, name: "Gentle streak flame", nameZh: "小火苗", group: 'markers' },
  'dd-08': { Component: DoodleSprout, name: "Sprout", nameZh: "发芽", group: 'markers' },
  'dd-09': { Component: DoodleSunCloud, name: "Sun behind a cloud", nameZh: "多云转晴", group: 'icons' },
  'dd-10': { Component: DoodleRainCloud, name: "Rain cloud", nameZh: "下雨", group: 'icons' },
  'dd-11': { Component: DoodleFaceContent, name: "Content face", nameZh: "开心", group: 'icons' },
  'dd-12': { Component: DoodleFaceTired, name: "Tired face", nameZh: "累了", group: 'icons' },
  'dd-13': { Component: DoodleCoffee, name: "Coffee with steam", nameZh: "一杯咖啡", group: 'icons' },
  'dd-14': { Component: DoodleRiceBall, name: "Rice ball", nameZh: "饭团", group: 'icons' },
  'dd-15': { Component: DoodlePaperPlane, name: "Paper plane with trail", nameZh: "纸飞机", group: 'icons' },
  'dd-16': { Component: DoodleEnvelope, name: "Envelope", nameZh: "信封", group: 'icons' },
  'dd-17': { Component: DoodleHeart, name: "Scribbled heart", nameZh: "手绘爱心", group: 'icons' },
  'dd-18': { Component: DoodleSleepingCat, name: "Sleeping cat", nameZh: "打盹的猫", group: 'icons' },
  'dd-19': { Component: DoodleTicketStub, name: "Train ticket stub", nameZh: "车票存根", group: 'frames' },
  'dd-20': { Component: DoodleLoopArrow, name: "Loop arrow", nameZh: "绕一圈的箭头", group: 'annotations' },
  'dd-21': { Component: DoodleCurvedArrow, name: "Curved arrow down", nameZh: "弯箭头", group: 'annotations' },
  'dd-22': { Component: DoodleHighlighter, name: "Highlighter swipe", nameZh: "荧光笔一抹", group: 'annotations' },
  'dd-23': { Component: DoodleCurlyBrace, name: "Curly brace", nameZh: "大括号", group: 'annotations' },
  'dd-24': { Component: DoodleTally, name: "Tally marks", nameZh: "画正字", group: 'annotations' },
  'dd-25': { Component: DoodleNumerals, name: "Hand-lettered 1 2 3", nameZh: "手写数字", group: 'annotations' },
  'dd-26': { Component: DoodleWavyDivider, name: "Short wavy divider", nameZh: "小波浪分隔", group: 'dividers' },
  'dd-27': { Component: DoodleSprigDivider, name: "Leafy sprig divider", nameZh: "小树枝分隔", group: 'dividers' },
  'dd-28': { Component: DoodleLoopUnderline, name: "Loop-de-loop underline", nameZh: "打圈下划线", group: 'dividers' },
  'dd-29': { Component: DoodleTornEdge, name: "Torn paper edge", nameZh: "撕纸边", group: 'dividers' },
  'dd-30': { Component: DoodleSpeechBubble, name: "Speech bubble frame", nameZh: "对话气泡框", group: 'frames' },
  'dd-31': { Component: DoodlePhotoCorners, name: "Photo corners", nameZh: "相角", group: 'frames' },
  'dd-32': { Component: DoodlePhotoFrame, name: "Drawn-twice photo frame", nameZh: "画了两遍的相框", group: 'frames' },
  'dd-33': { Component: DoodlePageCurl, name: "Page curl corner", nameZh: "卷起的页角", group: 'frames' },
  'dd-34': { Component: DoodleWashiTerracotta, name: "Washi tape, terracotta stripes", nameZh: "和纸胶带·陶土斜纹", group: 'stickers' },
  'dd-35': { Component: DoodleWashiSage, name: "Washi tape, sage dots", nameZh: "和纸胶带·鼠尾草点点", group: 'stickers' },
  'dd-36': { Component: DoodleStickyNote, name: "Sticky note with folded corner", nameZh: "折角便利贴", group: 'stickers' },
  'dd-37': { Component: DoodleThumbtack, name: "Round thumbtack", nameZh: "图钉", group: 'stickers' },
  'dd-38': { Component: DoodlePaperclip, name: "Paperclip", nameZh: "回形针", group: 'stickers' },
  'dd-39': { Component: DoodlePostmark, name: "Worn postmark", nameZh: "旧邮戳", group: 'stickers' },
} as const;

export type DoodleId = keyof typeof DOODLE_REGISTRY;
export const DOODLE_IDS = Object.keys(DOODLE_REGISTRY) as DoodleId[];

/** Look a doodle up by its id, e.g. `<Doodle id="dd-13" className="h-5" />`. */
export function Doodle({ id, ...props }: DoodleProps & { id: DoodleId }) {
  const { Component } = DOODLE_REGISTRY[id];
  return <Component {...props} />;
}
