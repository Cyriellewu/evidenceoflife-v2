import { useId, type ReactNode } from 'react';
import type { DishArt } from '@/lib/foodWheel';

// Die-cut food stickers for "What to eat" and the dish moments on the Recap.
// Each one is the real dish, drawn so it reads at a glance at 38px and at the
// size the Recap shows it: flat gouache fills, a thin brown ink line, the
// vessel the dish is really served in (blue-and-white porcelain for the Chinese
// dishes), and a crisp white die-cut rim with a soft lift shadow. Printed
// objects, so the paints are fixed (the same on a light or a dark page).
// 64x64 viewBox. No steam: smoke outside the silhouette blurs into a grey halo.

const INK = 'hsl(22 34% 22%)';
const C = {
  porcelain: 'hsl(40 33% 96%)',
  porcelainShade: 'hsl(36 18% 82%)',
  blue: 'hsl(214 52% 40%)',
  blueSoft: 'hsl(212 40% 62%)',
  cream: 'hsl(40 55% 92%)',
  wood: 'hsl(30 48% 62%)',
  bamboo: 'hsl(40 52% 66%)',
  bambooDark: 'hsl(36 44% 50%)',
  terracotta: 'hsl(14 52% 50%)',
  mustard: 'hsl(40 70% 56%)',
  // greens
  celery: 'hsl(84 52% 64%)',
  celeryRib: 'hsl(94 38% 42%)',
  celeryEnd: 'hsl(70 50% 82%)',
  scallion: 'hsl(104 48% 44%)',
  leaf: 'hsl(118 34% 36%)',
  leafLight: 'hsl(96 42% 52%)',
  bokStem: 'hsl(70 40% 88%)',
  pea: 'hsl(96 50% 48%)',
  lime: 'hsl(86 58% 42%)',
  limeFlesh: 'hsl(72 62% 78%)',
  // meat
  beef: 'hsl(18 44% 30%)',
  beefLight: 'hsl(20 38% 44%)',
  beefPink: 'hsl(8 42% 62%)',
  pork: 'hsl(12 58% 34%)',
  porkFat: 'hsl(34 60% 82%)',
  chicken: 'hsl(30 58% 58%)',
  // reds and yellows
  chili: 'hsl(2 72% 48%)',
  chiliOil: 'hsl(10 74% 46%)',
  tomato: 'hsl(5 72% 54%)',
  tomatoIn: 'hsl(8 80% 68%)',
  egg: 'hsl(47 90% 62%)',
  eggLight: 'hsl(50 92% 78%)',
  yolk: 'hsl(30 92% 55%)',
  carrot: 'hsl(24 86% 56%)',
  peanut: 'hsl(34 52% 68%)',
  // eggplant
  aubergine: 'hsl(284 38% 30%)',
  auberginePale: 'hsl(284 26% 46%)',
  eggplantFlesh: 'hsl(26 46% 42%)',
  glaze: 'hsl(14 54% 36%)',
  // starch and broth
  rice: 'hsl(40 40% 97%)',
  friedRice: 'hsl(42 72% 74%)',
  tofu: 'hsl(44 54% 92%)',
  dough: 'hsl(40 46% 95%)',
  noodle: 'hsl(44 74% 74%)',
  ricenoodle: 'hsl(40 40% 96%)',
  broth: 'hsl(34 62% 56%)',
  brothClear: 'hsl(40 58% 72%)',
  brothPale: 'hsl(46 44% 86%)',
  soy: 'hsl(20 50% 30%)',
  pickle: 'hsl(46 62% 58%)',
  fish: 'hsl(34 22% 84%)',
  fishDark: 'hsl(30 14% 58%)',
  basil: 'hsl(124 36% 34%)',
  sprout: 'hsl(48 40% 94%)',
  bolognese: 'hsl(8 60% 42%)',
  pasta: 'hsl(43 70% 76%)',
  check: 'hsl(6 62% 56%)',
};

function Frame({ children, size, name }: { children: ReactNode; size: number; name: string }) {
  const uid = useId().replace(/:/g, '');
  return (
    <svg
      data-testid={`dish-doodle-${name}`}
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      stroke={INK}
      strokeWidth={1.1}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        {/* Die-cut rim: grow the silhouette and paint it white, crisp (no blur), with a soft lift shadow under it. */}
        <filter id={`${uid}-cut`} x="-15%" y="-15%" width="130%" height="135%" colorInterpolationFilters="sRGB">
          <feMorphology in="SourceAlpha" operator="dilate" radius="2.2" result="grown" />
          <feFlood floodColor="white" result="white" />
          <feComposite in="white" in2="grown" operator="in" result="border" />
          <feGaussianBlur in="grown" stdDeviation="0.9" result="blur" />
          <feOffset in="blur" dy="0.9" result="drop" />
          <feFlood floodColor="hsl(22 30% 10%)" floodOpacity="0.38" result="ink" />
          <feComposite in="ink" in2="drop" operator="in" result="shadow" />
          <feMerge>
            <feMergeNode in="shadow" />
            <feMergeNode in="border" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <g filter={`url(#${uid}-cut)`}>{children}</g>
    </svg>
  );
}

/* ---------- vessels ---------- */

/** An oval plate seen from the front, blue-and-white rim (Chinese) or a red check (Western). */
function Plate({ cy = 44, rx = 29, ry = 12, look = 'blue' }: { cy?: number; rx?: number; ry?: number; look?: 'blue' | 'check' | 'plain' }) {
  return (
    <>
      <ellipse cx="32" cy={cy + 1.8} rx={rx} ry={ry} fill={C.porcelainShade} />
      <ellipse cx="32" cy={cy} rx={rx} ry={ry} fill={C.porcelain} />
      {look === 'blue' && (
        <>
          <ellipse cx="32" cy={cy} rx={rx - 2.2} ry={ry - 1.4} stroke={C.blue} strokeWidth={1.3} />
          <ellipse cx="32" cy={cy} rx={rx - 4.4} ry={ry - 2.6} stroke={C.blueSoft} strokeWidth={0.6} />
        </>
      )}
      {look === 'check' && (
        <ellipse cx="32" cy={cy} rx={rx - 2.3} ry={ry - 1.5} stroke={C.check} strokeWidth={2.2} strokeDasharray="2.2 1.6" />
      )}
      <ellipse cx="32" cy={cy} rx={rx} ry={ry} />
    </>
  );
}

const RIM_Y = 30;
const RIM_RX = 26;
const RIM_RY = 7;

/** A bowl from the front. `inside` paints the surface (broth, rice); `food` sits on it; the front of the bowl is drawn last, over the food's lower edge. */
function Bowl({ inside, food, body = 'blue', rimY = RIM_Y }: { inside: string; food?: ReactNode; body?: 'blue' | 'navy' | 'terracotta' | 'white'; rimY?: number }) {
  const y = rimY;
  const front = `M${32 - RIM_RX} ${y} A${RIM_RX} ${RIM_RY} 0 0 0 ${32 + RIM_RX} ${y} C${32 + RIM_RX} ${y + 13} ${32 + 15} ${y + 22} 32 ${y + 22} C${32 - 15} ${y + 22} ${32 - RIM_RX} ${y + 13} ${32 - RIM_RX} ${y} Z`;
  const fill = body === 'terracotta' ? C.terracotta : body === 'navy' ? 'hsl(218 40% 30%)' : C.porcelain;
  return (
    <>
      {/* foot ring */}
      <path d={`M23 ${y + 20} L24 ${y + 25} L40 ${y + 25} L41 ${y + 20}`} fill={C.porcelainShade} />
      {/* back of the rim, the inside wall, then the surface */}
      <ellipse cx="32" cy={y} rx={RIM_RX} ry={RIM_RY} fill={C.porcelainShade} />
      <ellipse cx="32" cy={y + 0.9} rx={RIM_RX - 2.4} ry={RIM_RY - 1.6} fill={inside} />
      <path d={`M${32 + RIM_RX} ${y} A${RIM_RX} ${RIM_RY} 0 0 0 ${32 - RIM_RX} ${y}`} />
      {food}
      <path d={front} fill={fill} />
      {body === 'blue' && (
        <>
          <path d={`M${32 - RIM_RX + 0.8} ${y + 4.2} C${20} ${y + 9.6} ${44} ${y + 9.6} ${32 + RIM_RX - 0.8} ${y + 4.2}`} stroke={C.blue} strokeWidth={1.3} />
          <path d={`M12 ${y + 11} C15 ${y + 8.6} 18 ${y + 13} 21 ${y + 10.6} S27 ${y + 13} 30 ${y + 10.8} S36 ${y + 13} 39 ${y + 10.8} S45 ${y + 13} 48 ${y + 10.6} S52 ${y + 12} 53 ${y + 10.8}`} stroke={C.blue} strokeWidth={1} />
          <path d={`M20 ${y + 18.4} C26 ${y + 20.4} 38 ${y + 20.4} 44 ${y + 18.4}`} stroke={C.blue} strokeWidth={1.1} />
        </>
      )}
      {body === 'navy' && (
        <path d={`M14 ${y + 9} L50 ${y + 9} M17 ${y + 14} L47 ${y + 14}`} stroke={C.cream} strokeWidth={0.9} opacity={0.8} />
      )}
      {body === 'terracotta' && (
        <path d={`M10 ${y + 8} C22 ${y + 12} 42 ${y + 12} 54 ${y + 8}`} stroke={C.cream} strokeWidth={1.4} strokeDasharray="0.1 3" />
      )}
      <path d={front} />
    </>
  );
}

/** A stroke with an ink outline: an ink line one unit wider, the paint on top. */
function Inked({ d, color, w }: { d: string; color: string; w: number }) {
  return (
    <>
      <path d={d} stroke={INK} strokeWidth={w + 1.1} />
      <path d={d} stroke={color} strokeWidth={w} />
    </>
  );
}

function Chopsticks({ x1, y1, x2, y2, gap = 3 }: { x1: number; y1: number; x2: number; y2: number; gap?: number }) {
  return (
    <>
      <Inked d={`M${x1} ${y1} L${x2} ${y2}`} color={C.wood} w={1.8} />
      <Inked d={`M${x1 + gap * 0.3} ${y1 + gap} L${x2 + gap * 0.3} ${y2 + gap * 0.6}`} color={C.wood} w={1.8} />
    </>
  );
}

/** Scallion rings: small green o's. */
function Scallion({ at, r = 1.3 }: { at: Array<[number, number]>; r?: number }) {
  return (
    <>
      {at.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={r} fill={C.leafLight} stroke={C.scallion} strokeWidth={0.9} />
      ))}
    </>
  );
}

/* ---------- dishes ---------- */

/** 芹菜炒牛肉: diagonal-cut celery batons and dark shredded beef, a few chili rings, on a blue-rim plate. */
function Celery({ size }: { size: number }) {
  // [x, y, length, angle]
  const sticks: Array<[number, number, number, number]> = [
    [20, 38, 15, -28], [31, 33, 16, 14], [43, 38, 14, -10], [26, 43, 13, 22],
    [38, 44, 15, -32], [33, 27, 13, -42], [46, 31, 12, 34], [17, 31, 12, 40],
  ];
  // shredded beef: thin, dark, uneven strips
  const beef = [
    'M22 34 C24 33 26 33.4 28.4 32', 'M35 38 C37 37 39 37.4 41.6 36', 'M27 39.6 C29 40.6 31 40.2 33 41.4',
    'M40 30 C41.6 29 43.4 28.8 45.6 27.4', 'M23 37 C25 36.4 26 37.6 28 37', 'M36 33.4 C38 32.6 39.4 33.4 41 32.6',
    'M15 38 C16.6 39.4 18 39 20 40.2', 'M44 42 C45.6 43.4 47.4 43 49 44.4', 'M24 29 C25.6 28 27 28.2 29 27.2',
    'M31 46 C33 46.8 34.6 46.6 36.4 47.4', 'M29 35 C30.6 34.2 32 34.6 33.6 34', 'M45 35.6 C46.4 34.8 48 35 49.4 34',
  ];
  return (
    <Frame size={size} name="celery">
      <Plate cy={42} />
      {beef.slice(0, 6).map((d, i) => <Inked key={`b${i}`} d={d} color={C.beef} w={1.7} />)}
      {sticks.map(([x, y, l, a], i) => {
        const h = l / 2;
        const s = 1.6; // the diagonal cut
        return (
          <g key={i} transform={`translate(${x} ${y}) rotate(${a})`}>
            <path d={`M${-h + s} -2.2 L${h + s} -2.2 L${h - s} 2.2 L${-h - s} 2.2 Z`} fill={C.celery} />
            <path d={`M${-h + s * 0.4} -0.7 L${h + s * 0.4} -0.7 M${-h - s * 0.3} 0.9 L${h - s * 0.3} 0.9`} stroke={C.celeryRib} strokeWidth={0.6} />
            {/* the cut end shows the stalk's U */}
            <path d={`M${h + s} -2.2 L${h - s} 2.2 C${h - s - 1.8} 1.6 ${h - 0.6} -1.6 ${h + s} -2.2 Z`} fill={C.celeryEnd} />
            <path d={`M${-h + s} -2.2 L${h + s} -2.2 L${h - s} 2.2 L${-h - s} 2.2 Z`} />
          </g>
        );
      })}
      {beef.slice(6).map((d, i) => <Inked key={`f${i}`} d={d} color={i % 2 ? C.beefLight : C.beef} w={1.7} />)}
      {[[29, 36], [41, 41], [21, 45]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={1.6} fill={C.cream} stroke={C.chili} strokeWidth={1.2} />
      ))}
    </Frame>
  );
}

/** 茄丁肉末: glossy braised eggplant cubes (purple skin on one face), minced pork and scallion in a shallow bowl of glaze. */
function Eggplant({ size }: { size: number }) {
  // [x, y, size, rotation, which side carries the skin]
  const cubes: Array<[number, number, number, number, 0 | 1 | 2]> = [
    [17, 30, 7.6, -12, 0], [26, 26, 8, 8, 1], [36, 27, 7.4, -6, 2], [45, 30, 7.6, 14, 0],
    [21, 36, 7.8, 18, 2], [31, 33, 8.2, -16, 0], [41, 35, 7.6, 6, 1], [28, 21, 7, 20, 2], [38, 20, 6.8, -14, 0],
  ];
  return (
    <Frame size={size} name="eggplant">
      <Bowl
        rimY={31}
        inside={C.glaze}
        food={
          <>
            {cubes.map(([x, y, s, r, skin], i) => {
              const h = s / 2;
              const band = skin === 0 ? `M${-h} ${h - 3} L${h} ${h - 3} L${h} ${h - 1.2} Q${h} ${h} ${h - 1.2} ${h} L${-h + 1.2} ${h} Q${-h} ${h} ${-h} ${h - 1.2} Z`
                : skin === 1 ? `M${h - 3} ${-h} L${h - 1.2} ${-h} Q${h} ${-h} ${h} ${-h + 1.2} L${h} ${h - 1.2} Q${h} ${h} ${h - 1.2} ${h} L${h - 3} ${h} Z`
                : `M${-h} ${-h + 1.2} Q${-h} ${-h} ${-h + 1.2} ${-h} L${-h + 3} ${-h} L${-h + 3} ${h} L${-h + 1.2} ${h} Q${-h} ${h} ${-h} ${h - 1.2} Z`;
              return (
                <g key={i} transform={`translate(${x} ${y}) rotate(${r})`}>
                  <rect x={-h} y={-h} width={s} height={s} rx={2.2} fill={C.eggplantFlesh} />
                  <path d={band} fill={C.aubergine} />
                  <path d={`M${-h + 1.6} ${-h + 1.8} C${-h + 2.6} ${-h + 1.2} ${-h + 3.6} ${-h + 1.2} ${-h + 4.4} ${-h + 1.6}`} stroke="white" strokeWidth={0.9} opacity={0.75} />
                  <rect x={-h} y={-h} width={s} height={s} rx={2.2} />
                </g>
              );
            })}
            {[[23, 31], [34, 30], [42, 25], [17, 35], [29, 37], [46, 35], [32, 24], [24, 24], [38, 32]].map(([x, y], i) => (
              <path key={`m${i}`} d={`M${x - 1.2} ${y} q0.6 -1.3 1.6 -0.8 q1.1 0.6 0.4 1.6 q-1 0.7 -2 -0.8 Z`} fill={C.beef} strokeWidth={0.6} />
            ))}
            <Scallion at={[[20, 26], [33, 19], [44, 27], [27, 33], [39, 37]]} r={1.1} />
          </>
        }
      />
    </Frame>
  );
}

/** 越南粉: a wide bowl of clear brown broth, flat white rice noodles, thin beef slices, bean sprouts, basil and a lime wedge. */
function Pho({ size }: { size: number }) {
  return (
    <Frame size={size} name="pho">
      <Bowl
        rimY={30}
        body="white"
        inside={C.broth}
        food={
          <>
            {/* flat rice noodles: wide white ribbons heaped in the middle */}
            {['M13 31 C17 27 21 33 25 29 S31 32 34 28.6', 'M16 33.4 C20 30 24 35 28 31.6 S35 34 38 30.6', 'M22 27.6 C26 25 29 30 33 26.6'].map((d, i) => (
              <Inked key={i} d={d} color={C.ricenoodle} w={2.6} />
            ))}
            {/* thin beef slices, pink in the middle */}
            {[[24, 27.4, -14], [33, 26.4, 8], [40, 30.4, -6]].map(([x, y, r], i) => (
              <g key={i} transform={`translate(${x} ${y}) rotate(${r})`}>
                <path d="M-5 0.6 C-4 -2.4 4 -2.6 5.2 0 C4 2.2 -3.8 2.6 -5 0.6 Z" fill={C.beefLight} />
                <path d="M-3.4 0.3 C-1 -1.2 1.8 -1 3.6 0.1 C1.6 1.2 -1.6 1.3 -3.4 0.3 Z" fill={C.beefPink} stroke="none" />
                <path d="M-5 0.6 C-4 -2.4 4 -2.6 5.2 0 C4 2.2 -3.8 2.6 -5 0.6 Z" />
              </g>
            ))}
            {/* bean sprouts with their yellow heads */}
            {['M41 25.6 C43 24 45 24.4 47 23.4', 'M43 28.4 C45 26.8 47.4 27.2 49 26', 'M44 31.6 C46 30.6 48 31 50 30'].map((d, i) => (
              <Inked key={i} d={d} color={C.sprout} w={1.3} />
            ))}
            {[[47, 23.4], [49, 26], [50, 30]].map(([x, y], i) => (
              <circle key={`s${i}`} cx={x} cy={y} r={1} fill={C.egg} strokeWidth={0.5} />
            ))}
            {/* Thai basil and cilantro */}
            <path d="M11 29.4 C12 25 17 24 19 26 C18 29.4 14 31 11 29.4 Z" fill={C.basil} />
            <path d="M12.6 28.6 L17.6 26" strokeWidth={0.6} stroke={C.leafLight} />
            <path d="M14 34 C16 31 20 31.4 21 33 C19.4 35.4 16 35.6 14 34 Z" fill={C.leaf} />
            {[[33, 33], [35.4, 32], [31.2, 31.8], [34, 30.6]].map(([x, y], i) => (
              <circle key={i} cx={x} cy={y} r={1.2} fill={C.leafLight} strokeWidth={0.6} />
            ))}
          </>
        }
      />
      {/* a lime wedge on the rim */}
      <path d="M46 26 C48 20 55 19 58.6 22.4 L52.4 29 Z" fill={C.limeFlesh} />
      <path d="M46 26 C48 20 55 19 58.6 22.4" stroke={C.lime} strokeWidth={2.2} />
      <path d="M52.4 29 L49.6 22.4 M52.4 29 L54 21.4" stroke={C.lime} strokeWidth={0.6} />
      <path d="M46 26 C48 20 55 19 58.6 22.4 L52.4 29 Z" />
    </Frame>
  );
}

/** 泡饭: loose rice grains in a pale broth, a little heap of pickles and a few greens, a porcelain spoon in a blue-and-white bowl. */
function PaoFan({ size }: { size: number }) {
  const grains: Array<[number, number, number]> = [
    [13, 31, 20], [17, 33.4, -30], [21, 30.4, 60], [24, 34, 10], [28, 31.4, -50], [31, 34.4, 35],
    [35, 31, -15], [39, 33.6, 70], [42, 30.6, 25], [46, 33, -40], [50, 31, 10], [19, 35.6, -10],
    [27, 36.2, 50], [37, 36, -25], [44, 35.4, 15], [16, 29.4, -60], [33, 29.4, 80], [48, 28.8, -20],
    [25, 28.6, 30], [40, 28.4, -70], [30, 36.8, -5], [22, 32.4, 80],
  ];
  return (
    <Frame size={size} name="paofan">
      <Bowl
        rimY={31}
        inside={C.brothPale}
        food={
          <>
            {grains.map(([x, y, r], i) => (
              <ellipse key={i} cx={x} cy={y} rx={1.7} ry={0.9} transform={`rotate(${r} ${x} ${y})`} fill={C.rice} strokeWidth={0.6} />
            ))}
            {/* the broth's surface: light ripples over the grains */}
            <path d="M14 27.8 C17 27 20 27 23 27.8 M27 37.6 C30 37 33 37 36 37.6" stroke="white" strokeWidth={1} opacity={0.85} />
            {/* zhacai pickle shreds */}
            {['M34 27.4 C36 25.6 38 25.6 40 26.4', 'M35 29 C37 27.4 39.4 27.6 41 28.4', 'M33.4 28.6 C34.6 26.8 36.2 26 37.6 26'].map((d, i) => (
              <Inked key={i} d={d} color={C.pickle} w={1.6} />
            ))}
            {/* two small greens */}
            <path d="M22 29.6 C22.6 26 27 25 28.6 26.6 C28 29.6 24.6 30.8 22 29.6 Z" fill={C.leafLight} />
            <path d="M23.4 29 L27.4 26.6" stroke={C.leaf} strokeWidth={0.6} />
            {/* a porcelain spoon resting in the broth, its handle over the rim */}
            <path d="M42 33.6 C40.4 31 44 28.4 47.4 29.4 L55 21 C56 20 57.6 21 57 22.2 L50 31.4 C50.6 34.6 44.6 36.4 42 33.6 Z" fill={C.porcelain} />
            <path d="M43.6 32.6 C43 31 45.6 29.8 47.6 30.6 C48.6 32.4 45.6 34 43.6 32.6 Z" fill={C.brothPale} strokeWidth={0.7} />
            <path d="M51.4 25.6 C52.6 24.4 53.6 23.2 54.6 22.2" stroke={C.blue} strokeWidth={0.9} />
            <path d="M42 33.6 C40.4 31 44 28.4 47.4 29.4 L55 21 C56 20 57.6 21 57 22.2 L50 31.4 C50.6 34.6 44.6 36.4 42 33.6 Z" />
          </>
        }
      />
    </Frame>
  );
}

/** Udon: thick white noodles heaped in a dark broth, a fish cake swirl, scallion and a tempura prawn, in a navy bowl. */
function Udon({ size }: { size: number }) {
  return (
    <Frame size={size} name="udon">
      <Bowl
        rimY={31}
        body="navy"
        inside={C.broth}
        food={
          <>
            {['M11 32 C14 27 18 34 22 29 S29 33 33 28.6', 'M14 35 C18 30.4 22 36.4 27 32 S34 35 38 31', 'M18 29 C22 25 26 31 30 26.6 S36 29 38 26.6', 'M20 33.6 C24 31 28 34.8 32 32.4'].map((d, i) => (
              <Inked key={i} d={d} color={C.cream} w={3.4} />
            ))}
            {/* tempura prawn */}
            <path d="M37 30 C37 24 45 20 51 22 C52 25 49 30 43 32 C40 33 37 32.6 37 30 Z" fill={C.mustard} />
            <path d="M40 28 L42 30 M43 25.6 L45 28 M46.6 23.6 L48 26" strokeWidth={0.7} />
            <path d="M51 22 L54.6 19.4 L53.4 23.4 Z" fill={C.tomato} />
            {/* narutomaki */}
            <ellipse cx="29" cy="34" rx="3.6" ry="2.4" fill="white" />
            <path d="M29 34 C27.8 33.2 27 34.4 28.4 35 C30.2 35.6 31 33.8 29.8 33" stroke={C.tomatoIn} strokeWidth={0.9} />
            <ellipse cx="29" cy="34" rx="3.6" ry="2.4" />
            <Scallion at={[[17, 31.6], [22, 34.6], [36, 34.4], [13, 33.4], [24, 28]]} r={1.1} />
          </>
        }
      />
    </Frame>
  );
}

/** Bolognese: a twirl of spaghetti strands under a spoon of meat sauce with a basil leaf, on a red-check plate. */
function Pasta({ size }: { size: number }) {
  const strands = [
    'M13 40 C11 32 19 26 30 26 C42 25 53 31 51 40',
    'M15 41 C14 34 21 29 31 29 C40 28.6 49 33 48 40.6',
    'M18 42 C17 36 23 32 32 32 C39 32 45 35 45 41',
    'M14 37 C18 30 26 27.6 34 28 C42 28.4 49 32 50 36',
    'M20 40 C21 35.6 27 34.4 33 34.6 C38 35 42 37 42 41.4',
    'M16 34 C21 29 28 27 36 27.4',
    'M23 42 C25 38 30 37.4 35 38 C38 38.6 40 40 40 42',
  ];
  return (
    <Frame size={size} name="pasta">
      <Plate cy={42} look="check" />
      <path d="M12 40 C10 31 20 24.6 31 24.6 C43 24.4 54 31 52 40 C44 45.6 20 45.6 12 40 Z" fill={C.pasta} />
      {strands.map((d, i) => <path key={i} d={d} stroke="hsl(36 50% 48%)" strokeWidth={0.9} />)}
      <path d="M12 40 C10 31 20 24.6 31 24.6 C43 24.4 54 31 52 40 C44 45.6 20 45.6 12 40 Z" />
      {/* the meat sauce: a lumpy, glossy spoonful */}
      <path d="M20 30 C19 25 24 22 28 23.4 C31 21 37 21.6 39 24 C43 24 45 28 43 31 C39 34.6 24 34.6 20 30 Z" fill={C.bolognese} />
      {[[25, 27], [29.6, 25], [35, 26.4], [28, 30.4], [34, 30.6], [39, 28.6], [23, 30]].map(([x, y], i) => (
        <path key={i} d={`M${x - 1.3} ${y} q0.6 -1.4 1.7 -0.9 q1.2 0.6 0.5 1.7 q-1 0.8 -2.2 -0.8 Z`} fill={C.beef} strokeWidth={0.5} />
      ))}
      <path d="M25.6 25.6 C27 24.8 28.4 24.8 29.4 25.4" stroke="white" strokeWidth={0.8} opacity={0.6} />
      {/* basil and a little parmesan */}
      <path d="M34 22 C35 16 42 15 44 18 C43 22 38 24 34 22 Z" fill={C.basil} />
      <path d="M35.6 21.4 L42 18.4" stroke={C.leafLight} strokeWidth={0.6} />
      {[[22, 34.4], [31, 34.6], [38, 33.6], [43, 35.4]].map(([x, y], i) => (
        <rect key={`c${i}`} x={x - 0.8} y={y - 0.6} width={1.6} height={1.2} fill={C.cream} strokeWidth={0.5} />
      ))}
    </Frame>
  );
}

/** 番茄炒蛋: soft yellow scrambled-egg curds and glossy tomato wedges with scallion, on a blue-rim plate. */
function TomatoEgg({ size }: { size: number }) {
  // fluffy curds with a scalloped edge
  const curds = [
    'M12 39 C10 35 13 32 16 33 C17 30 21 30 22.6 32 C25 31 27.4 33.6 26.4 36 C28 38 26 41.6 23 41 C21 43 16 43 15 41 C12.6 41.6 11 40.6 12 39 Z',
    'M29 41.6 C27 39 29 36 32 36.4 C33.4 34 37 34 38.4 36 C41 35.4 43.4 38 42 40.6 C42.6 43 39 44.6 37 43.4 C35 45 31 44.6 30.6 43 C29 43.4 28 42.6 29 41.6 Z',
    'M37 30.6 C35.6 27.6 38 25 41 26 C42 23.4 46 23.4 47 25.6 C50 25 52 28 50.4 30.6 C51.4 33 48.4 35 46 34 C44 35.6 40.4 35.2 40 33.4 C37.6 33.6 36.4 32 37 30.6 Z',
    'M20 28 C19 25 21.6 22.6 24.4 23.6 C25.6 21.4 29.4 21.6 30.4 23.6 C33 23.4 34.6 26.4 33 28.4 C33.6 30.6 30.6 32 28.6 31 C26.6 32.4 23 32 22.6 30.4 C20.6 30.6 19.4 29.4 20 28 Z',
    'M43 39.6 C42.4 37.4 44.4 35.6 46.4 36.4 C47.6 34.8 50.4 35.2 51 37 C53 37.4 53.4 40 52 41.4 C51.6 43.4 48.6 43.8 47.4 42.6 C45.4 43.4 43.4 42.4 43.6 41 Z',
  ];
  const wedges: Array<[number, number, number]> = [[30, 31.6, -20], [19, 33, 30], [44, 34, 10], [26, 38.4, -40], [36, 25, 60], [49, 31, -30]];
  return (
    <Frame size={size} name="tomato-egg">
      <Plate cy={42} />
      <ellipse cx="32" cy="40" rx="20" ry="6" fill="hsl(10 70% 60%)" stroke="none" opacity={0.55} />
      {curds.map((d, i) => (
        <g key={i}>
          <path d={d} fill={C.egg} />
          <path d={d} />
        </g>
      ))}
      {/* soft fold lines and a lighter top on each curd */}
      {[[17, 36], [34, 39], [43, 29], [26, 26.4], [47.6, 39]].map(([x, y], i) => (
        <g key={`f${i}`}>
          <ellipse cx={x} cy={y - 0.8} rx={3} ry={1.6} fill={C.eggLight} stroke="none" />
          <path d={`M${x - 2.4} ${y + 1.4} C${x - 1} ${y + 2.2} ${x + 1} ${y + 2.2} ${x + 2.4} ${y + 1.2}`} strokeWidth={0.6} opacity={0.6} />
        </g>
      ))}
      {wedges.map(([x, y, r], i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${r})`}>
          <path d="M-6 1.8 C-5 -3.4 5 -3.4 6 1.8 Z" fill={C.tomato} />
          <path d="M-4.2 1.8 C-3.4 -1.4 3.4 -1.4 4.2 1.8 Z" fill={C.tomatoIn} />
          <path d="M-2 0.6 L-1.4 0.2 M0 0 L0.6 -0.2 M2 0.6 L2.4 0.2" stroke={C.egg} strokeWidth={0.8} />
          <path d="M-3.6 -1.6 C-2 -2.4 0 -2.6 1.6 -2.4" stroke="white" strokeWidth={0.7} opacity={0.7} />
          <path d="M-6 1.8 C-5 -3.4 5 -3.4 6 1.8 Z" />
        </g>
      ))}
      <Scallion at={[[24, 34.6], [35, 33.6], [41, 28], [17, 40], [46, 41.4]]} />
    </Frame>
  );
}

/** 宫保鸡丁: diced chicken, peanuts, dried red chillies and scallion pieces, on a blue-rim plate. */
function KungPao({ size }: { size: number }) {
  const chicken: Array<[number, number, number]> = [[19, 34, 10], [27, 30, -14], [36, 33, 20], [44, 30, -8], [24, 39, 26], [33, 39, -20], [42, 38, 12], [31, 25, 4]];
  const peanuts: Array<[number, number, number]> = [[16, 39, 30], [29, 35, -20], [38, 27, 50], [47, 35, 10], [21, 29, -40], [36, 42, 70], [26, 25, 0]];
  const chilies: Array<[number, number, number]> = [[23, 33, -30], [40, 33, 25], [33, 29, 70], [17, 31, 60], [46, 40, -20]];
  return (
    <Frame size={size} name="kungpao">
      <Plate cy={42} />
      {chicken.map(([x, y, r], i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${r})`}>
          <rect x={-3.4} y={-3} width={6.8} height={6} rx={1.6} fill={C.chicken} />
          <path d="M-2.2 -1.6 L1 -2" stroke={C.eggLight} strokeWidth={0.8} />
          <rect x={-3.4} y={-3} width={6.8} height={6} rx={1.6} />
        </g>
      ))}
      {peanuts.map(([x, y, r], i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${r})`}>
          <ellipse rx={2.2} ry={1.5} fill={C.peanut} />
          <path d="M0 -1.4 L0 1.4" strokeWidth={0.6} />
        </g>
      ))}
      {chilies.map(([x, y, r], i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${r})`}>
          <path d="M-5 0 C-4 -1.8 3 -1.6 4.6 -0.4 C3 1.4 -4 1.8 -5 0 Z" fill={C.chili} />
          <path d="M4.6 -0.4 L6.2 -0.8" stroke={C.leaf} strokeWidth={1.2} />
        </g>
      ))}
      {[[29, 33, 30], [36, 37, -40], [20, 37, -10]].map(([x, y, r], i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${r})`}>
          <rect x={-2.6} y={-1.2} width={5.2} height={2.4} rx={1.1} fill={C.leafLight} />
        </g>
      ))}
    </Frame>
  );
}

/** 麻婆豆腐: white tofu cubes in red chilli oil with minced beef, scallion and Sichuan pepper, in a shallow bowl. */
function Mapo({ size }: { size: number }) {
  const cubes: Array<[number, number]> = [[16, 28], [25, 25], [34, 26], [43, 28], [20, 33], [30, 31], [39, 33], [48, 33], [26, 21], [37, 21]];
  return (
    <Frame size={size} name="mapo">
      <Bowl
        rimY={31}
        inside={C.chiliOil}
        food={
          <>
            {cubes.map(([x, y], i) => (
              <g key={i}>
                {/* a cube in three-quarter view: top, front and side faces */}
                <path d={`M${x} ${y} l2.2 -2 l6 0 l0 5.4 l-2.2 2 Z`} fill="hsl(40 36% 82%)" />
                <path d={`M${x} ${y} l2.2 -2 l6 0 l-2.2 2 Z`} fill="white" />
                <rect x={x} y={y} width={6} height={5.4} fill={C.tofu} />
                <path d={`M${x} ${y} l2.2 -2 l6 0 l0 5.4 l-2.2 2 l-6 0 Z M${x} ${y} l6 0 l2.2 -2 M${x + 6} ${y} l0 5.4`} strokeWidth={0.8} />
              </g>
            ))}
            {[[22, 31], [31, 29.4], [41, 31], [17, 36], [35, 36.6], [45, 37], [28, 36.4]].map(([x, y], i) => (
              <path key={`m${i}`} d={`M${x - 1.2} ${y} q0.6 -1.3 1.6 -0.8 q1.1 0.6 0.4 1.6 q-1 0.7 -2 -0.8 Z`} fill={C.beef} strokeWidth={0.6} />
            ))}
            {[[24, 33.6], [33, 34.6], [43, 35.4], [19, 30.4], [38, 29.4], [29, 24]].map(([x, y], i) => (
              <circle key={`p${i}`} cx={x} cy={y} r={0.6} fill={C.beef} stroke="none" />
            ))}
            <Scallion at={[[21, 27.4], [33, 23.4], [44, 31], [27, 34.4], [40, 25.4]]} r={1.1} />
          </>
        }
      />
    </Frame>
  );
}

/** 饺子: plump pleated crescent dumplings on a plate, a small dish of black vinegar beside them. */
function Dumplings({ size }: { size: number }) {
  const one = (x: number, y: number, r: number, k: number) => (
    <g key={k} transform={`translate(${x} ${y}) rotate(${r})`}>
      <path d="M-9 2.4 C-9 -6 9 -6 9 2.4 C5 4.6 -5 4.6 -9 2.4 Z" fill={C.dough} />
      <path d="M-9 2.4 C-6 0.6 6 0.6 9 2.4" fill="none" strokeWidth={0.8} />
      {/* the pleats along the seam */}
      <path d="M-5.6 -1.6 C-5 -3.4 -4 -4 -3.2 -4 M-2.4 -2.4 C-1.8 -4.4 -0.6 -4.8 0.4 -4.8 M1.4 -2.4 C2 -4.2 3 -4.6 3.8 -4.2 M4.8 -1.4 C5.4 -2.8 6.2 -3 6.8 -2.6" strokeWidth={0.8} />
      <path d="M-9 2.4 C-9 -6 9 -6 9 2.4 C5 4.6 -5 4.6 -9 2.4 Z" />
    </g>
  );
  return (
    <Frame size={size} name="dumplings">
      <Plate cy={42} />
      {one(20, 40, -8, 1)}
      {one(38, 41, 10, 2)}
      {one(28, 33, 4, 3)}
      {one(44, 32, 18, 4)}
      {one(16, 31, -18, 5)}
      {/* a little dish of vinegar */}
      <ellipse cx="52" cy="47.6" rx="7.4" ry="3.6" fill={C.porcelain} />
      <ellipse cx="52" cy="47.2" rx="5.4" ry="2.4" fill={C.soy} />
      <path d="M49.6 46.6 C50.6 46 52 46 53 46.4" stroke="white" strokeWidth={0.7} opacity={0.6} />
      <ellipse cx="52" cy="47.6" rx="7.4" ry="3.6" />
    </Frame>
  );
}

/** 拉面 / 面条: yellow noodles lifted with chopsticks over broth, a halved soft egg, a pork slice and scallion. */
function Noodles({ size }: { size: number }) {
  return (
    <Frame size={size} name="noodles">
      <Bowl
        rimY={33}
        body="terracotta"
        inside={C.broth}
        food={
          <>
            <path d="M12 34 C16 31.6 20 35.4 24 33 S32 35.6 36 33 S44 35.4 50 33" stroke={C.noodle} strokeWidth={2} />
            <path d="M14 36.4 C18 34.4 22 37.6 27 35.4" stroke={C.noodle} strokeWidth={2} />
            {/* the lifted noodles */}
            {[22, 25, 28, 31].map((x, i) => (
              <Inked key={i} d={`M${x} 35 C${x - 1} 28 ${x + 2.4} 22 ${x + 1.4 + i * 0.6} 14`} color={C.noodle} w={1.6} />
            ))}
            {/* chashu */}
            <path d="M36 34 C36 29 46 28 48 32 C47 36 38 37 36 34 Z" fill={C.beefPink} />
            <path d="M38 33.4 C40 31 44 31 46 32.4" stroke={C.porkFat} strokeWidth={0.9} />
            <path d="M36 34 C36 29 46 28 48 32 C47 36 38 37 36 34 Z" />
            {/* half a soft egg */}
            <ellipse cx="14.6" cy="31.4" rx="4.6" ry="3.4" fill="white" />
            <circle cx="14.8" cy="31.4" r="2" fill={C.yolk} />
            <ellipse cx="14.6" cy="31.4" rx="4.6" ry="3.4" />
            <Scallion at={[[34, 36.6], [41, 36.6], [20, 36], [45, 35.4]]} r={1.1} />
          </>
        }
      />
      <Chopsticks x1={18} y1={13} x2={50} y2={4} gap={2.2} />
    </Frame>
  );
}

/** 米饭: a dome of white rice in a blue-and-white bowl, chopsticks resting across it. */
function Rice({ size }: { size: number }) {
  const grains: Array<[number, number, number]> = [
    [20, 27, -20], [26, 23, 30], [32, 21.4, -10], [38, 23, 40], [44, 27, -30], [23, 30, 60],
    [29, 26.4, -50], [35, 26, 10], [41, 30, -60], [32, 30.4, 80], [17, 31, 20], [47, 31, -10],
  ];
  return (
    <Frame size={size} name="rice">
      <Bowl
        rimY={32}
        inside={C.rice}
        food={
          <>
            <path d="M8 32 C9 22 20 17 32 17 C44 17 55 22 56 32 Z" fill={C.rice} stroke="none" />
            <path d="M8 32 C9 22 20 17 32 17 C44 17 55 22 56 32" />
            {grains.map(([x, y, r], i) => (
              <ellipse key={i} cx={x} cy={y} rx={1.8} ry={0.9} transform={`rotate(${r} ${x} ${y})`} fill="white" strokeWidth={0.6} />
            ))}
          </>
        }
      />
    </Frame>
  );
}

/** 炒饭: a golden mound of fried rice with peas, carrot, egg and scallion on a plate. */
function FriedRice({ size }: { size: number }) {
  const grains: Array<[number, number, number]> = [
    [17, 37, -20], [22, 32, 30], [28, 28, -10], [34, 27, 40], [40, 29, -30], [46, 34, 60],
    [24, 38, -50], [31, 34, 10], [38, 36, -60], [44, 39, 80], [19, 41, 20], [35, 40, -10], [27, 42, 40],
  ];
  return (
    <Frame size={size} name="fried-rice">
      <Plate cy={43} />
      <path d="M11 42 C11 31 21 24 32 24 C43 24 53 31 53 42 C45 46 19 46 11 42 Z" fill={C.friedRice} />
      <path d="M11 42 C11 31 21 24 32 24 C43 24 53 31 53 42 C45 46 19 46 11 42 Z" />
      {grains.map(([x, y, r], i) => (
        <ellipse key={i} cx={x} cy={y} rx={1.7} ry={0.85} transform={`rotate(${r} ${x} ${y})`} fill={C.eggLight} strokeWidth={0.5} />
      ))}
      {[[20, 35], [30, 31], [41, 33], [26, 39], [37, 41], [46, 38], [33, 27]].map(([x, y], i) => (
        <circle key={`p${i}`} cx={x} cy={y} r={1.5} fill={C.pea} strokeWidth={0.7} />
      ))}
      {[[24, 30], [36, 32], [17, 40], [42, 41], [30, 37]].map(([x, y], i) => (
        <rect key={`c${i}`} x={x - 1.2} y={y - 1.2} width={2.4} height={2.4} rx={0.5} fill={C.carrot} strokeWidth={0.7} />
      ))}
      {[[28, 34, 20], [39, 37, -30], [22, 43, 10], [44, 31, 50]].map(([x, y, r], i) => (
        <path key={`e${i}`} d={`M${x - 2} ${y} C${x - 2} ${y - 2} ${x + 2} ${y - 2.2} ${x + 2.2} ${y} C${x + 1.4} ${y + 1.6} ${x - 1} ${y + 1.6} ${x - 2} ${y} Z`} transform={`rotate(${r} ${x} ${y})`} fill={C.egg} strokeWidth={0.7} />
      ))}
    </Frame>
  );
}

/** 包子: three white steamed buns with their pleated twist, in a bamboo steamer. */
function Baozi({ size }: { size: number }) {
  const bun = (x: number, y: number, s: number, k: number) => (
    <g key={k} transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-9 3 C-10 -4 -4 -8 0 -8 C4 -8 10 -4 9 3 C5 5 -5 5 -9 3 Z" fill={C.dough} />
      {/* the pleats twist into a knot at the top */}
      <path d="M0 -7.4 C-1.6 -5 -4 -3.6 -6.4 -2.6 M0 -7.4 C-0.4 -4.6 -1.8 -2.6 -3 -1 M0 -7.4 C0.8 -4.8 2 -3 3.4 -1.4 M0 -7.4 C1.8 -5.4 4.4 -4 6.6 -3" strokeWidth={0.8} />
      <circle cx="0" cy="-7.6" r="1.1" fill={C.dough} strokeWidth={0.8} />
      <path d="M-9 3 C-10 -4 -4 -8 0 -8 C4 -8 10 -4 9 3 C5 5 -5 5 -9 3 Z" />
    </g>
  );
  return (
    <Frame size={size} name="baozi">
      {/* the steamer: back rim, buns, then the slatted front */}
      <ellipse cx="32" cy="34" rx="27" ry="8" fill={C.bambooDark} />
      <ellipse cx="32" cy="34" rx="24.6" ry="6.4" fill="hsl(40 40% 86%)" />
      {bun(20, 33, 1, 1)}
      {bun(44, 33, 1, 2)}
      {bun(32, 37, 1.08, 3)}
      <path d="M5 34 A27 8 0 0 0 59 34 L59 45 A27 8 0 0 1 5 45 Z" fill={C.bamboo} />
      <path d="M5 39.6 A27 8 0 0 0 59 39.6" stroke={C.bambooDark} strokeWidth={1.2} />
      <path d="M14 41 L14 50 M23 43 L23 52 M32 44 L32 53 M41 43 L41 52 M50 41 L50 50" stroke={C.bambooDark} strokeWidth={0.7} />
      <path d="M5 34 A27 8 0 0 0 59 34 L59 45 A27 8 0 0 1 5 45 Z" />
      <path d="M59 34 A27 8 0 0 0 5 34" />
    </Frame>
  );
}

/** 火锅: a split pot, red chilli broth on one side and pale broth on the other, with ingredients floating, on its ring handles. */
function HotPot({ size }: { size: number }) {
  return (
    <Frame size={size} name="hotpot">
      {/* handles */}
      <path d="M8 30 C4 30 4 37 9 37" stroke={INK} strokeWidth={3.4} />
      <path d="M8 30 C4 30 4 37 9 37" stroke="hsl(30 10% 70%)" strokeWidth={2.2} />
      <path d="M56 30 C60 30 60 37 55 37" stroke={INK} strokeWidth={3.4} />
      <path d="M56 30 C60 30 60 37 55 37" stroke="hsl(30 10% 70%)" strokeWidth={2.2} />
      {/* the pot */}
      <ellipse cx="32" cy="30" rx="25" ry="8.6" fill="hsl(30 8% 62%)" />
      <ellipse cx="32" cy="30.6" rx="22.6" ry="7" fill={C.brothPale} />
      <path d="M9.4 30.6 A22.6 7 0 0 1 32 23.6 C27 26 37 34 32 37.6 A22.6 7 0 0 1 9.4 30.6 Z" fill={C.chiliOil} />
      <path d="M32 23.6 C27 26 37 34 32 37.6" stroke="hsl(30 10% 70%)" strokeWidth={1.6} />
      <path d="M32 23.6 C27 26 37 34 32 37.6" strokeWidth={0.7} />
      {/* red side: dried chillies and peppercorns */}
      {[[15, 29, -20], [21, 33, 30], [24, 27.4, 70]].map(([x, y, r], i) => (
        <path key={i} transform={`translate(${x} ${y}) rotate(${r})`} d="M-3 0 C-2.4 -1.2 2 -1 3 -0.2 C2 1 -2.4 1.2 -3 0 Z" fill={C.chili} strokeWidth={0.7} />
      ))}
      {[[18, 31], [26, 31.4], [13, 32], [22, 29.6]].map(([x, y], i) => (
        <circle key={`d${i}`} cx={x} cy={y} r={0.7} fill={C.beef} stroke="none" />
      ))}
      {/* pale side: tofu, a mushroom, greens */}
      <rect x="38.6" y="26.6" width="5" height="4" rx="0.6" fill={C.tofu} strokeWidth={0.8} />
      <path d="M45.4 30 C45.4 27.4 50.4 27.4 50.4 30 Z" fill={C.beefLight} strokeWidth={0.8} />
      <path d="M47 30 L47.2 32 L48.6 32 L48.8 30" fill={C.cream} strokeWidth={0.8} />
      <path d="M38 33 C39 31 43 31 44 33 C42 34.6 39.6 34.6 38 33 Z" fill={C.leafLight} strokeWidth={0.8} />
      <ellipse cx="32" cy="30" rx="25" ry="8.6" />
      <path d="M7 30 C7 40 16 47.6 32 47.6 C48 47.6 57 40 57 30 A25 8.6 0 0 1 7 30 Z" fill="hsl(30 8% 54%)" />
      <path d="M10 36 C20 41.6 44 41.6 54 36" stroke="hsl(30 10% 70%)" strokeWidth={1} />
      <path d="M7 30 C7 40 16 47.6 32 47.6 C48 47.6 57 40 57 30 A25 8.6 0 0 1 7 30 Z" />
    </Frame>
  );
}

/** 红烧肉: glossy dark-red braised pork belly cubes with their skin, fat and lean layers, on a plate with a little greens. */
function HongShaoRou({ size }: { size: number }) {
  const cubes: Array<[number, number, number]> = [[18, 34, -8], [29, 30, 6], [40, 32, -4], [23, 40, 10], [35, 39, -12], [46, 39, 8], [33, 23, 4]];
  return (
    <Frame size={size} name="hongshaorou">
      <Plate cy={43} />
      <ellipse cx="32" cy="41" rx="20" ry="6.6" fill={C.glaze} stroke="none" opacity={0.85} />
      {cubes.map(([x, y, r], i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${r})`}>
          <rect x={-5} y={-4.6} width={10} height={9.2} rx={1.8} fill={C.pork} />
          {/* skin, fat, lean, fat, lean */}
          <path d="M-5 -2.6 L5 -2.6" stroke={C.porkFat} strokeWidth={1.4} />
          <path d="M-5 1.2 L5 1.2" stroke={C.porkFat} strokeWidth={1} opacity={0.85} />
          <path d="M-3.4 -3.6 C-2.4 -4.2 -1 -4.2 0 -3.8" stroke="white" strokeWidth={0.8} opacity={0.7} />
          <rect x={-5} y={-4.6} width={10} height={9.2} rx={1.8} />
        </g>
      ))}
      {/* two little bok choy leaves */}
      <path d="M48 31 C50 26 56 26 57 29 C55 32 51 33 48 31 Z" fill={C.leafLight} />
      <path d="M49.6 30.4 L55 28.4" stroke={C.leaf} strokeWidth={0.6} />
      <path d="M7 41 C8 37 13 36 15 38 C13 41 10 42 7 41 Z" fill={C.leafLight} />
    </Frame>
  );
}

/** 青菜: halved bok choy, white stems and dark green leaves, glossy with garlic, on a blue-rim plate. */
function Greens({ size }: { size: number }) {
  const choy = (x: number, y: number, r: number, k: number) => (
    <g key={k} transform={`translate(${x} ${y}) rotate(${r})`}>
      <path d="M-2 6 C-4 2 -9 -2 -10 -7 C-6 -11 -1 -8 0 -4 C1 -8 6 -11 10 -7 C9 -2 4 2 2 6 Z" fill={C.leaf} />
      <path d="M-2.6 6 C-3 2 -2.4 -2 0 -5 C2.4 -2 3 2 2.6 6 Z" fill={C.bokStem} />
      <path d="M0 -5 L0 5 M-6 -6 C-4 -4 -3 -2 -2 0 M6 -6 C4 -4 3 -2 2 0" stroke={C.leafLight} strokeWidth={0.7} />
      <path d="M-2 6 C-4 2 -9 -2 -10 -7 C-6 -11 -1 -8 0 -4 C1 -8 6 -11 10 -7 C9 -2 4 2 2 6 Z" />
    </g>
  );
  return (
    <Frame size={size} name="greens">
      <Plate cy={43} />
      {choy(20, 36, -60, 1)}
      {choy(44, 36, 60, 2)}
      {choy(32, 32, 0, 3)}
      {choy(27, 41, -30, 4)}
      {choy(38, 41, 30, 5)}
    </Frame>
  );
}

/** 鱼: a whole steamed fish under shredded scallion and ginger, in soy, on a long plate. */
function Fish({ size }: { size: number }) {
  return (
    <Frame size={size} name="fish">
      <Plate cy={40} rx={28} ry={12.4} />
      <ellipse cx="32" cy="40" rx="21" ry="7.2" fill={C.soy} stroke="none" opacity={0.9} />
      {/* body, tail, head */}
      <path d="M12 38 C17 30 35 28 45 34 L52 28.4 C52 33 51.4 37 53 43 L45 39 C35 46 17 45 12 38 Z" fill={C.fish} />
      <path d="M20 34 C19 37 19 40 21 42" strokeWidth={0.9} />
      <circle cx="16.4" cy="37" r="1.2" fill="white" strokeWidth={0.7} />
      <circle cx="16.6" cy="37" r="0.5" fill={INK} stroke="none" />
      <path d="M26 33.4 C30 32.6 34 32.6 38 33.6 M26 42 C30 43 34 43 38 41.8" stroke={C.fishDark} strokeWidth={0.7} />
      <path d="M12 38 C17 30 35 28 45 34 L52 28.4 C52 33 51.4 37 53 43 L45 39 C35 46 17 45 12 38 Z" />
      {/* the shredded scallion and ginger on top */}
      {['M24 35 C28 34 32 36 36 34.6', 'M27 37.6 C31 36.6 35 38.4 40 37', 'M22 38.6 C26 37.8 29 39.6 33 38.6'].map((d, i) => (
        <Inked key={i} d={d} color={i === 1 ? C.eggLight : C.leafLight} w={1.1} />
      ))}
      <path d="M30 35.6 L33 35 M35 39 L38 38.4" stroke={C.chili} strokeWidth={0.9} />
    </Frame>
  );
}

/** The fallback for a dish with no picture of its own: a lidded blue-and-white bowl, so it never shows the wrong food. */
function PlainBowl({ size }: { size: number }) {
  return (
    <Frame size={size} name="bowl">
      <Bowl rimY={33} inside={C.porcelainShade} />
      {/* the lid sits on the rim */}
      <path d="M6 33 C6 24 18 19 32 19 C46 19 58 24 58 33 A26 7 0 0 1 6 33 Z" fill={C.porcelain} />
      <path d="M11 28 C20 31 44 31 53 28" stroke={C.blue} strokeWidth={1.3} />
      <path d="M15 24.4 C18 23 21 25.4 24 24 S30 25.6 32 24.2 S38 25.4 40 24 S46 25.4 49 24.4" stroke={C.blue} strokeWidth={0.9} />
      <path d="M6 33 C6 24 18 19 32 19 C46 19 58 24 58 33 A26 7 0 0 1 6 33 Z" />
      <path d="M27 19.4 L27.6 15.6 L36.4 15.6 L37 19.4" fill={C.porcelain} />
      <ellipse cx="32" cy="15.6" rx="4.4" ry="1.5" fill={C.porcelain} />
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
  'tomato-egg': TomatoEgg,
  kungpao: KungPao,
  mapo: Mapo,
  dumplings: Dumplings,
  noodles: Noodles,
  rice: Rice,
  'fried-rice': FriedRice,
  baozi: Baozi,
  hotpot: HotPot,
  hongshaorou: HongShaoRou,
  greens: Greens,
  fish: Fish,
  bowl: PlainBowl,
};

/** Renders at `size` px; the art keeps a margin inside the 64 box for the die-cut rim. */
export function DishDoodle({ art, size = 48 }: { art: DishArt; size?: number }) {
  const Art = ART[art] ?? PlainBowl;
  return <Art size={size} />;
}
