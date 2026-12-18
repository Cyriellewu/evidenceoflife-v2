import { useId, type ReactNode } from 'react';
import type { DishArt } from '@/lib/foodWheel';

// Cut-out sticker doodles for the "What to eat" wheel: flat gouache fills in a
// warm muted palette, a thin uneven brown ink line, a simple pattern on every
// bowl or plate, and a white die-cut border. They are printed objects, so the
// palette is fixed (it reads the same in light and dark) rather than themed.
// 48x48 viewBox.

const INK = 'hsl(24 32% 25%)';
const C = {
  cream: 'hsl(40 55% 92%)',
  noodle: 'hsl(41 62% 80%)',
  tomato: 'hsl(10 64% 57%)',
  mustard: 'hsl(40 72% 58%)',
  olive: 'hsl(78 30% 44%)',
  sage: 'hsl(96 28% 64%)',
  navy: 'hsl(218 42% 32%)',
  aubergine: 'hsl(292 26% 40%)',
  brown: 'hsl(26 42% 42%)',
  pink: 'hsl(352 56% 82%)',
  broth: 'hsl(34 66% 66%)',
};

type PatternKind = 'stripe' | 'flower' | 'check' | 'dots';

/** Tiles for the vessel patterns. Ids are suffixed per svg so they never clash. */
function Patterns({ uid }: { uid: string }) {
  return (
    <>
      <pattern id={`${uid}-stripe`} width="4.6" height="8" patternUnits="userSpaceOnUse">
        <rect width="4.6" height="8" fill={C.navy} />
        <rect x="1.6" width="1.5" height="8" fill={C.cream} />
      </pattern>
      <pattern id={`${uid}-flower`} width="12" height="12" patternUnits="userSpaceOnUse">
        <rect width="12" height="12" fill={C.tomato} />
        {[[3, 3], [9, 9]].map(([x, y]) => (
          <g key={`${x}${y}`}>
            {[0, 72, 144, 216, 288].map((a) => (
              <circle key={a} cx={x + 1.5 * Math.cos((a * Math.PI) / 180)} cy={y + 1.5 * Math.sin((a * Math.PI) / 180)} r="1.05" fill={C.cream} />
            ))}
            <circle cx={x} cy={y} r="0.8" fill={C.mustard} />
          </g>
        ))}
      </pattern>
      <pattern id={`${uid}-check`} width="8" height="8" patternUnits="userSpaceOnUse">
        <rect width="8" height="8" fill={C.cream} />
        <rect width="4" height="4" fill={C.tomato} />
        <rect x="4" y="4" width="4" height="4" fill={C.tomato} />
      </pattern>
      <pattern id={`${uid}-dots`} width="6" height="6" patternUnits="userSpaceOnUse">
        <rect width="6" height="6" fill={C.mustard} />
        <circle cx="1.5" cy="1.5" r="1" fill={C.cream} />
        <circle cx="4.5" cy="4.5" r="1" fill={C.cream} />
      </pattern>
    </>
  );
}

function Frame({ children, size, name }: { children: (uid: string) => ReactNode; size: number; name: string }) {
  const uid = useId().replace(/:/g, '');
  return (
    <svg
      data-testid={`dish-doodle-${name}`}
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      stroke={INK}
      strokeWidth={1.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <Patterns uid={uid} />
        {/* Die-cut border: grow the silhouette, blur it a touch, paint it white. */}
        <filter id={`${uid}-cut`} x="-12%" y="-12%" width="124%" height="124%">
          <feMorphology in="SourceAlpha" operator="dilate" radius="1.7" result="grown" />
          <feGaussianBlur in="grown" stdDeviation="0.6" result="soft" />
          <feFlood floodColor="white" result="white" />
          <feComposite in="white" in2="soft" operator="in" result="border" />
          <feMerge>
            <feMergeNode in="border" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <g filter={`url(#${uid}-cut)`} transform="translate(0 1)">
        {children(uid)}
      </g>
    </svg>
  );
}

const pat = (uid: string, k: PatternKind) => `url(#${uid}-${k})`;

const Steam = ({ x = 0 }: { x?: number }) => (
  <path d={`M${18 + x} 13 C${15.6 + x} 10 ${20.4 + x} 8 ${18 + x} 4.6 M${26 + x} 13.4 C${23.6 + x} 10.4 ${28.4 + x} 8.4 ${26 + x} 5.2`} stroke={INK} strokeWidth={1} opacity={0.5} />
);

/** Deep bowl with a patterned body and a rim ellipse holding the broth. */
function PatternBowl({ uid, kind, broth }: { uid: string; kind: PatternKind; broth: string }) {
  const body = 'M6.4 24.6 C6.2 33.6 13 41.4 24.2 41.6 C35 41.7 41.6 34 41.6 24.4 C33 26.8 15 27 6.4 24.6 Z';
  return (
    <>
      <path d={body} fill={pat(uid, kind)} />
      <path d={body} />
      <path d="M17.4 42 C20 43.2 28.6 43.3 31.2 41.9" strokeWidth={1.1} />
      <ellipse cx="24" cy="24.5" rx="17.7" ry="3.9" fill={broth} />
    </>
  );
}

function Udon({ size }: { size: number }) {
  return (
    <Frame size={size} name="udon">
      {(uid) => (
        <>
          <Steam />
          <PatternBowl uid={uid} kind="stripe" broth={C.broth} />
          <path d="M10.4 24.6 C11.6 17 17.4 22.4 18.6 15.8 C19.6 11.6 24.6 14.4 25.6 19.4 C26.2 22.4 22.4 22.8 21.4 20.4" stroke={C.noodle} strokeWidth={3.6} fill="none" />
          <path d="M10.4 24.6 C11.6 17 17.4 22.4 18.6 15.8 C19.6 11.6 24.6 14.4 25.6 19.4 C26.2 22.4 22.4 22.8 21.4 20.4" strokeWidth={0.9} fill="none" opacity={0.6} />
          <path d="M20.4 25 C22 19 27.6 22.4 29 17.6 C30 14.4 34.4 16.8 35 21.4" stroke={C.noodle} strokeWidth={3.6} fill="none" />
          <path d="M20.4 25 C22 19 27.6 22.4 29 17.6 C30 14.4 34.4 16.8 35 21.4" strokeWidth={0.9} fill="none" opacity={0.6} />
          <circle cx="32.4" cy="25.2" r="3.4" fill={C.cream} />
          <path d="M32.4 25.2 C31 23.6 29.6 25.6 31.4 26.8 C33 28 34.6 26 33.4 24.6 C32.6 23.8 31.6 24.8 32.4 25.2" stroke={C.pink} strokeWidth={1.2} />
          <path d="M13.2 25.8 L15 24.4 M17.2 26.2 L18.8 24.8 M27 26 L28.4 24.6" stroke={C.olive} strokeWidth={2} />
        </>
      )}
    </Frame>
  );
}

function Pho({ size }: { size: number }) {
  return (
    <Frame size={size} name="pho">
      {(uid) => (
        <>
          <Steam x={-1} />
          <PatternBowl uid={uid} kind="flower" broth={C.broth} />
          <path d="M11 24.8 C14 19.6 17 22.8 19.6 18.2 M18.4 25 C21.8 19.6 24.6 23 27.6 19" stroke={C.cream} strokeWidth={3} fill="none" />
          <path d="M11 24.8 C14 19.6 17 22.8 19.6 18.2 M18.4 25 C21.8 19.6 24.6 23 27.6 19" strokeWidth={0.8} opacity={0.55} fill="none" />
          <path d="M27 21.6 C28.6 15.8 34 14.6 36.2 17 C35.4 22.4 31 24.2 27 21.6 Z" fill={C.olive} />
          <path d="M28.6 20.6 C30.8 19.4 33 18.4 35 17.8" strokeWidth={0.9} />
          <path d="M33.6 26 C33.4 22.2 38 20 40.6 21.8 C40.8 25.2 37.4 27.4 33.6 26 Z" fill={C.sage} />
          <path d="M35.4 24.8 L39.6 22.6" strokeWidth={0.9} />
          <circle cx="14.4" cy="26" r="1.6" fill={C.tomato} />
        </>
      )}
    </Frame>
  );
}

function Celery({ size }: { size: number }) {
  return (
    <Frame size={size} name="celery">
      {(uid) => (
        <>
          <ellipse cx="24" cy="31.4" rx="21" ry="10.6" fill={pat(uid, 'dots')} />
          <ellipse cx="24" cy="31.4" rx="21" ry="10.6" />
          <ellipse cx="24" cy="31" rx="14.6" ry="6.8" fill={C.cream} />
          <path d="M10.6 31 L15.4 16 C16.2 13.6 19.6 14.6 18.8 17 L14.6 31.4" fill={C.sage} />
          <path d="M18.4 31.6 L23 12.6 C23.6 10.2 27 11.2 26.4 13.6 L22.8 31.8" fill={C.olive} />
          <path d="M26.6 31.6 L29.6 16 C30.1 13.6 33.4 14.4 33 16.8 L31 31.4" fill={C.sage} />
          <path d="M16.4 20 L17.6 20.2 M24.2 17 L25.4 17.2 M30.4 20.4 L31.4 20.6" strokeWidth={0.8} opacity={0.6} />
          <path d="M33.4 32 C34.6 28.2 38.8 28.6 38.8 31.8 C38.6 34.4 34.6 34.8 33.4 32 Z" fill={C.brown} />
          <path d="M11 33.6 C11.2 31 14.6 31.2 14.8 33.2 C14.8 35 11.8 35.6 11 33.6 Z" fill={C.brown} />
          <path d="M21 35 C21.4 32.6 24.6 32.8 24.8 34.6 C24.8 36.4 21.6 37 21 35 Z" fill={C.brown} />
        </>
      )}
    </Frame>
  );
}

function Eggplant({ size }: { size: number }) {
  return (
    <Frame size={size} name="eggplant">
      {(uid) => (
        <>
          <ellipse cx="24" cy="38" rx="19" ry="7" fill={pat(uid, 'check')} />
          <ellipse cx="24" cy="38" rx="19" ry="7" />
          <ellipse cx="24" cy="37.6" rx="12.6" ry="4.4" fill={C.cream} />
          <path d="M30.6 11.6 C40.6 12.6 43 25.4 36.6 33.4 C31.6 39.4 20.6 39.6 15.4 34.4 C10.4 29 14.6 20.6 21.4 18.6 C26.4 17 27 14 30.6 11.6 Z" fill={C.aubergine} />
          <path d="M30 12.4 C27.2 9.6 28.6 6 32 4.4 C31.6 7.2 34 8.6 36.4 8.2 C36.4 10.8 33.6 13 30 12.4 Z" fill={C.olive} />
          <path d="M20.4 31.6 C20.2 28 22 24.6 24.6 22.6" stroke={C.cream} strokeWidth={1.6} opacity={0.5} />
          <circle cx="15" cy="39.2" r="1.3" fill={C.brown} />
          <circle cx="19.6" cy="40.6" r="1.2" fill={C.brown} />
          <circle cx="29" cy="40.6" r="1.3" fill={C.brown} />
          <circle cx="34" cy="39.2" r="1.2" fill={C.brown} />
        </>
      )}
    </Frame>
  );
}

function PaoFan({ size }: { size: number }) {
  return (
    <Frame size={size} name="paofan">
      {(uid) => (
        <>
          <Steam />
          <PatternBowl uid={uid} kind="dots" broth={C.cream} />
          <path d="M10 24.4 C12 15.6 36 15.4 38.2 24.4 C32 26.4 16 26.6 10 24.4 Z" fill={C.cream} />
          {[[16, 22], [21, 19.6], [27, 20.4], [32, 22.2], [24, 23.6], [18.6, 24]].map(([x, y], i) => (
            <ellipse key={i} cx={x} cy={y} rx="2.2" ry="1.2" transform={`rotate(${i * 37 - 40} ${x} ${y})`} fill={C.cream} strokeWidth={0.9} />
          ))}
          <path d="M27.6 25 C28.8 22.4 31.8 23 31.8 25.2" stroke={C.tomato} strokeWidth={2} />
          <path d="M20 20 C21 18.6 23 18.8 23.4 20.2" stroke={C.olive} strokeWidth={2} />
        </>
      )}
    </Frame>
  );
}

function Pasta({ size }: { size: number }) {
  return (
    <Frame size={size} name="pasta">
      {(uid) => (
        <>
          <ellipse cx="24" cy="30" rx="22" ry="12" fill={pat(uid, 'check')} />
          <ellipse cx="24" cy="30" rx="22" ry="12" />
          <ellipse cx="24" cy="29.6" rx="15.2" ry="7.8" fill={C.cream} />
          <path d="M11.6 29.4 C10.4 20.6 18.6 16.6 24.4 18.6 C31.6 16.4 39 21.4 37.2 29.2 C30 32.4 18 32.4 11.6 29.4 Z" fill={C.noodle} />
          <path d="M14 28 C15.4 22.8 20 21.6 24 22.8 C28.6 21.4 33.6 23.4 35 27.6 M17 30 C16.6 26 19.6 24.4 22.6 25 M31.6 29.4 C32.4 26.6 30.4 25.2 28 25.8" strokeWidth={0.9} fill="none" opacity={0.65} />
          <path d="M17.6 20.4 C18.4 13.6 30 13.4 30.8 20 C27.4 23.2 21 23.4 17.6 20.4 Z" fill={C.tomato} />
          <path d="M21.4 17.6 C22.6 16.8 24 17 25 17.8 M25.8 19.8 C27 19.2 28 19.6 28.6 20.2" stroke={C.cream} strokeWidth={1} opacity={0.7} />
          <path d="M26.4 15.6 C28 10.8 33 10.6 35 13 C34.4 17 30 18.4 26.4 15.6 Z" fill={C.olive} />
          <path d="M28 15 L33.2 13" strokeWidth={0.9} />
        </>
      )}
    </Frame>
  );
}

function Bowl({ size }: { size: number }) {
  return (
    <Frame size={size} name="bowl">
      {(uid) => (
        <>
          <Steam />
          <PatternBowl uid={uid} kind="stripe" broth={C.broth} />
          <path d="M23.8 22.4 C20 19.2 21.2 15.8 24 16.8 C26.8 15.8 28 19.2 23.8 22.4 Z" fill={C.tomato} />
        </>
      )}
    </Frame>
  );
}

const ART: Record<DishArt, (p: { size: number }) => JSX.Element> = {
  udon: Udon,
  pho: Pho,
  celery: Celery,
  eggplant: Eggplant,
  paofan: PaoFan,
  pasta: Pasta,
  bowl: Bowl,
};

/** Renders at `size` px; the art keeps a margin inside the 48 box for the die-cut border. */
export function DishDoodle({ art, size = 48 }: { art: DishArt; size?: number }) {
  const Art = ART[art] ?? Bowl;
  return <Art size={size} />;
}
