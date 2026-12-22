import { useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { DoodleCircle } from '@/components/DoodleCircle';
import { cn } from '@/lib/utils';
import {
  HOLIDAY_DECOR_EVENT,
  HOLIDAY_DECOR_KEY,
  holidayLabel,
  isHolidayDecorEnabled,
  parseHolidayParams,
  resolveHolidayDecor,
  type HolidayId,
  type HolidayVariant,
} from '@/lib/holidays';

/*
 * Holiday decorations: small marker drawings in the doodle set's style (an ink
 * line drawn twice, the second pass fainter and nudged off), each with one or
 * two muted inks from the existing surface tokens. Always decorative
 * (aria-hidden, pointer-events none) and static, so there is no motion to
 * switch off under prefers-reduced-motion.
 */

const INK = {
  sage: 'hsl(var(--surface-sage-accent))',
  terracotta: 'hsl(var(--surface-peach-accent))',
  ochre: 'hsl(var(--surface-cream-accent))',
  rose: 'hsl(var(--surface-rose-accent))',
  blue: 'hsl(var(--surface-dusty-blue-accent))',
  ink: 'hsl(var(--foreground) / 0.7)',
  /** Fur trim: the same white as the snow cap. */
  snow: 'white',
} as const;

function subscribePref(onChange: () => void) {
  const onStorage = (e: StorageEvent) => { if (e.key === null || e.key === HOLIDAY_DECOR_KEY) onChange(); };
  window.addEventListener(HOLIDAY_DECOR_EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(HOLIDAY_DECOR_EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
}

/** The device preference (Settings → Look → Holiday decorations). On by default. */
export function useHolidayDecorPref(): boolean {
  return useSyncExternalStore(subscribePref, isHolidayDecorEnabled, () => true);
}

/** What to draw today, or null. Reads `?holiday=a|b|c|off` and `?holidayDate=YYYY-MM-DD`. */
export function useHolidayDecor(): { holiday: HolidayId; variant: HolidayVariant; year: number } | null {
  // Read straight from the address bar (not useLocation): TodayView also renders outside a Router in tests.
  const search = typeof window !== 'undefined' ? window.location.search : '';
  const enabled = useHolidayDecorPref();
  return useMemo(() => {
    const params = parseHolidayParams(search);
    const now = new Date();
    const decor = resolveHolidayDecor(now, params, enabled);
    return decor && { ...decor, year: (params.previewDate ?? now).getFullYear() };
  }, [search, enabled]);
}

/* ---------- the motifs (24px grid) ---------- */

/** Draw `children` twice: a faint pass nudged off, then the line itself. */
function Inked({ children }: { children: ReactNode }) {
  return (
    <>
      <g opacity=".35" transform="translate(0.45 0.35)">{children}</g>
      {children}
    </>
  );
}

const STROKE = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** A holly leaf lying along +x from the origin: three points a side with scalloped dips between them. */
const HOLLY_LEAF = 'M0 0 C0.8 -1.4 1.6 -2.4 2.8 -2.8 C3.2 -2.2 3.8 -2.2 4.4 -2.4 C4.6 -3.2 5.2 -3.8 6 -3.8 C6.2 -3.1 6.8 -2.8 7.6 -2.8 C8 -3.4 8.8 -3.4 9.4 -3.1 C9.4 -2 10 -0.8 10.8 0 C10 0.8 9.4 2 9.4 3.1 C8.8 3.4 8 3.4 7.6 2.8 C6.8 2.8 6.2 3.1 6 3.8 C5.2 3.8 4.6 3.2 4.4 2.4 C3.8 2.2 3.2 2.2 2.8 2.8 C1.6 2.4 0.8 1.4 0 0 Z';

function MotifArt({ id }: { id: HolidayId }) {
  switch (id) {
    case 'christmas':
      return (
        <>
          <g {...STROKE} stroke={INK.sage} strokeWidth={1.5}>
            <Inked>
              <g transform="translate(12 13) rotate(-152)">
                <path d={HOLLY_LEAF} fill={INK.sage} fillOpacity=".5" />
                <path d="M0.6 0 C3.6 0.3 6.6 -0.3 9.6 0" strokeWidth={0.9} />
              </g>
              <g transform="translate(12 13) rotate(-28)">
                <path d={HOLLY_LEAF} fill={INK.sage} fillOpacity=".5" />
                <path d="M0.6 0 C3.6 0.3 6.6 -0.3 9.6 0" strokeWidth={0.9} />
              </g>
            </Inked>
          </g>
          <g fill={INK.terracotta}>
            <circle cx="12" cy="14.4" r="2" />
            <circle cx="9.8" cy="16.6" r="1.8" />
            <circle cx="14.2" cy="16.7" r="1.8" />
          </g>
        </>
      );
    case 'newYear':
      return (
        <>
          <g {...STROKE} stroke={INK.terracotta} strokeWidth={1.6}>
            <Inked>
              <path d="M4 19 C6 15 9.5 17.5 9 14 C8.6 11.2 5.6 12.4 6.6 14.6 C7.6 16.8 11.6 14.6 12.4 11.4 C13.2 8.2 10.4 8 10.8 10.4 C11.2 12.8 15.6 11 16.6 7.6 C17.2 5.6 18.6 4.6 20 4.4" />
            </Inked>
          </g>
          <g fill={INK.sage}><circle cx="17.6" cy="12.6" r="1.1" /><circle cx="5.4" cy="7.2" r="1" /></g>
          <g fill={INK.ochre}><circle cx="19.4" cy="17.2" r="1" /><circle cx="14" cy="18.6" r="1.1" /></g>
          <g fill={INK.rose}><circle cx="8.6" cy="4.8" r="1" /></g>
        </>
      );
    case 'lunarNewYear':
    case 'midAutumn':
      if (id === 'midAutumn') {
        return (
          <g {...STROKE} stroke={INK.ochre} strokeWidth={1.5}>
            <Inked>
              <path
                d="M12 4.2 C13.2 4 13.8 5 14.8 5 C15.8 5 16.8 5.6 17 6.6 C17.4 7.6 18.6 8 18.8 9.2 C19 10.2 19.6 11 19.6 12 C19.6 13 18.8 13.8 18.8 14.8 C18.6 16 17.4 16.4 17 17.4 C16.8 18.4 15.8 19 14.8 19 C13.8 19 13.2 20 12 19.8 C10.8 20 10.2 19 9.2 19 C8.2 19 7.2 18.4 7 17.4 C6.6 16.4 5.4 16 5.2 14.8 C5 13.8 4.4 13 4.4 12 C4.4 11 5.2 10.2 5.2 9.2 C5.4 8 6.6 7.6 7 6.6 C7.2 5.6 8.2 5 9.2 5 C10.2 5 10.8 4 12 4.2 Z"
                fill={INK.ochre}
                fillOpacity=".2"
              />
              <path d="M12 8.4 C14.2 8.4 15.6 10 15.6 12 C15.6 14 14.2 15.6 12 15.6 C9.8 15.6 8.4 14 8.4 12 C8.4 10 9.8 8.4 12 8.4 Z M12 9.6 C12 11 12 13 12 14.4 M9.6 12 C11 12 13 12 14.4 12" strokeWidth={1} />
            </Inked>
          </g>
        );
      }
      return (
        <>
          <g {...STROKE} stroke={INK.terracotta} strokeWidth={1.5}>
            <Inked>
              <path d="M12 2.6 C12 3.4 12 4 12 4.8 M9.4 5 C11 4.7 13 4.8 14.6 5" />
              <path d="M9.2 5.2 C5.4 6.2 4.6 9.6 4.6 12 C4.6 14.6 5.6 17.6 9.2 18.6 C11 19 13 19 14.8 18.6 C18.4 17.6 19.4 14.6 19.4 12 C19.4 9.6 18.6 6.2 14.8 5.2 C13 4.8 11 4.8 9.2 5.2 Z" fill={INK.terracotta} fillOpacity=".3" />
              <path d="M12 5 C10 8 10 15.4 12 18.8 M12 5 C14 8 14 15.4 12 18.8" strokeWidth={1} />
              <path d="M9.6 18.9 C11 19.1 13 19.1 14.4 18.9" />
            </Inked>
          </g>
          <g {...STROKE} stroke={INK.ochre} strokeWidth={1.3}>
            <path d="M12 19.2 C12 20.4 12 21.4 12 22.2 M11 20.6 C11.2 21.4 11.1 22 11 22.6 M13 20.6 C12.8 21.4 12.9 22 13 22.6" />
          </g>
        </>
      );
    case 'valentine':
      return (
        <g {...STROKE} stroke={INK.rose} strokeWidth={1.6}>
          <Inked>
            <path d="M12 19.4 C9 17 4.6 13.8 4.4 9.8 C4.2 7 6.4 5.2 8.6 5.4 C10.4 5.6 11.4 6.8 12 8.2 C12.6 6.8 13.8 5.4 15.6 5.4 C17.8 5.4 19.8 7.2 19.6 9.8 C19.4 13.6 15.2 16.8 12.2 19.4" fill={INK.rose} fillOpacity=".25" />
          </Inked>
        </g>
      );
    case 'halloween':
      return (
        <>
          <g {...STROKE} stroke={INK.terracotta} strokeWidth={1.5}>
            <Inked>
              <path d="M12 7.6 C8.6 6.8 4.2 8 4 12.6 C3.8 17 7.6 19.4 12 19.2 C16.4 19.4 20.2 17 20 12.6 C19.8 8 15.4 6.8 12 7.6 Z" fill={INK.terracotta} fillOpacity=".25" />
              <path d="M12 7.8 C10.2 10 10.2 16.6 12 19 M12 7.8 C13.8 10 13.8 16.6 12 19" strokeWidth={1} />
            </Inked>
          </g>
          <g {...STROKE} stroke={INK.sage} strokeWidth={1.5}>
            <path d="M12 7.6 C11.8 6.2 12.2 5 13.2 4 M12.6 5.6 C14 4.6 15.6 4.8 16.4 5.8" />
          </g>
        </>
      );
    case 'thanksgiving':
      return (
        <g {...STROKE} stroke={INK.ochre} strokeWidth={1.4}>
          <Inked>
            <path
              d="M12 3.6 C12.8 5.4 13.4 6.6 14.6 7.2 C15.4 6.4 16.2 6 17.4 5.8 C17.2 7.4 17.4 8.6 18.4 9.6 C19.2 9.6 20 9.6 20.6 10 C19.8 11.2 19.4 12.4 19.8 13.4 C18.2 13.6 16.6 14.4 15.6 15.6 C14.4 15.2 13.2 15.4 12 16.2 C10.8 15.4 9.6 15.2 8.4 15.6 C7.4 14.4 5.8 13.6 4.2 13.4 C4.6 12.4 4.2 11.2 3.4 10 C4 9.6 4.8 9.6 5.6 9.6 C6.6 8.6 6.8 7.4 6.6 5.8 C7.8 6 8.6 6.4 9.4 7.2 C10.6 6.6 11.2 5.4 12 3.6 Z"
              fill={INK.ochre}
              fillOpacity=".25"
            />
            <path d="M12 7.4 C12 11 12 15 12 20.6" strokeWidth={1.2} />
          </Inked>
        </g>
      );
    default:
      return null;
  }
}

/** One holiday drawing, 1em tall unless `size` is given. */
export function HolidayMotif({ holiday, size, className }: { holiday: HolidayId; size?: number; className?: string }) {
  return (
    <svg
      data-testid="holiday-motif"
      data-holiday={holiday}
      viewBox="0 0 24 24"
      width={size ?? '1em'}
      height={size ?? '1em'}
      className={cn('pointer-events-none shrink-0', className)}
      aria-hidden="true"
      focusable="false"
    >
      <MotifArt id={holiday} />
    </svg>
  );
}

/* ---------- a, Christmas: a little Santa hat on the day numeral ---------- */

/** Brick red in light mode (--destructive); in dark the berry terracotta, since dark --destructive is a pale salmon. */
const SANTA_RED = 'fill-destructive dark:fill-[hsl(var(--surface-peach-accent))]';

/**
 * A small hand-drawn Santa hat (owner: "圣诞logo好丑弄个小帽子呗"). Red body that
 * flops over to one side, a white fur band and pom-pom, all outlined in the
 * same soft ink as the other motifs. Sized in em so it follows the numeral.
 * Place it inside a `relative` box; it sits on the top-left corner.
 *
 * Owner (2026-12-22): "搞得灵动点". It sways a little from its brim every few
 * seconds, the pom-pom swings a beat behind, and `hop` replays a small jump
 * (the numeral is tapped). All motion is off under prefers-reduced-motion
 * (`.santa-hat*` in index.css).
 */
export function SantaHat({ hop = 0, className }: { hop?: number; className?: string }) {
  return (
    <svg
      key={hop}
      data-testid="holiday-santa-hat"
      viewBox="0 0 28 24"
      aria-hidden="true"
      focusable="false"
      className={cn(
        'santa-hat pointer-events-none absolute -left-[0.16em] top-[-0.2em] w-[0.6em] overflow-visible -rotate-[20deg]',
        hop > 0 && 'santa-hat-hop',
        className,
      )}
    >
      <g {...STROKE} stroke={INK.ink} strokeWidth={1.3}>
        <Inked>
          {/* body: rises to the left, the tip flops over to the right */}
          <path
            d="M4.6 16.4 C5.2 11.2 7.6 6.2 12.6 4.4 C16.8 2.9 21.2 4.6 23.4 9.4 C23.6 10 23.4 10.6 22.8 10.4 C21.4 8.6 19.6 8.2 18.4 9 C19.4 11.4 20.2 13.8 20.6 16.2"
            className={SANTA_RED}
          />
          {/* fur band */}
          <path
            d="M3 17.6 C2.8 16 3.8 15.3 5.2 15.4 C9.4 14.9 15.2 14.8 20.6 15.2 C22 15.3 22.8 16.1 22.6 17.5 C22.4 19 21.4 19.6 20 19.6 C15 20 9.2 20.1 4.8 19.8 C3.6 19.7 3.1 18.8 3 17.6 Z"
            fill={INK.snow}
          />
          {/* pom-pom, swings from where it hangs off the tip */}
          <path className="santa-hat-pom" d="M23.4 9.2 C25 9 26.2 10.2 26 11.8 C25.8 13.2 24.4 14 23 13.6 C21.6 13.2 21 11.8 21.6 10.6 C22 9.8 22.6 9.3 23.4 9.2 Z" fill={INK.snow} />
        </Inked>
      </g>
    </svg>
  );
}

/* ---------- b: a string of lights along the artwork's top edge ---------- */

type Bauble = 'bulb' | 'lantern' | 'heart' | 'flag';

const GARLAND: Record<HolidayId, { kind: Bauble; inks: string[] }> = {
  christmas: { kind: 'bulb', inks: [INK.terracotta, INK.sage, INK.ochre, INK.blue] },
  newYear: { kind: 'bulb', inks: [INK.ochre, INK.terracotta, INK.blue] },
  lunarNewYear: { kind: 'lantern', inks: [INK.terracotta] },
  midAutumn: { kind: 'lantern', inks: [INK.ochre, INK.terracotta] },
  valentine: { kind: 'heart', inks: [INK.rose] },
  halloween: { kind: 'flag', inks: [INK.terracotta, INK.ochre] },
  thanksgiving: { kind: 'flag', inks: [INK.terracotta, INK.ochre, INK.sage] },
};

const SWAGS = 3;
const WIRE_TOP = 1.5;
const WIRE_SAG = 9;
/** Wire height (px from the top) at x in [0, 100]. */
const wireY = (x: number) => WIRE_TOP + WIRE_SAG * Math.sin(Math.PI * ((x * SWAGS) / 100 % 1));

function BaubleArt({ kind, ink }: { kind: Bauble; ink: string }) {
  switch (kind) {
    case 'bulb':
      return (
        <g {...STROKE} stroke={ink} strokeWidth={1.2}>
          <path d="M4.2 1 C4.2 2 5.8 2 5.8 1" stroke={INK.ink} />
          <path d="M5 2.2 C2.4 3.4 2 6.6 3.4 8.6 C4 9.6 6 9.6 6.6 8.6 C8 6.6 7.6 3.4 5 2.2 Z" fill={ink} fillOpacity=".85" />
        </g>
      );
    case 'lantern':
      return (
        <g {...STROKE} stroke={ink} strokeWidth={1.1}>
          <path d="M3.6 1.4 C4.6 1.2 5.4 1.2 6.4 1.4" stroke={INK.ink} />
          <path d="M3.4 1.8 C1.2 2.6 1 4.8 1 6 C1 7.4 1.6 9 3.4 9.6 C4.4 9.9 5.6 9.9 6.6 9.6 C8.4 9 9 7.4 9 6 C9 4.8 8.8 2.6 6.6 1.8 C5.6 1.5 4.4 1.5 3.4 1.8 Z" fill={ink} fillOpacity=".75" />
          <path d="M5 10 C5 11 5 11.8 5 12.6" stroke={INK.ochre} />
        </g>
      );
    case 'heart':
      return (
        <g {...STROKE} stroke={ink} strokeWidth={1.1}>
          <path d="M5 9.6 C3.4 8.4 1 6.6 1 4.6 C1 3.2 2.2 2.2 3.2 2.3 C4.2 2.4 4.7 3 5 3.8 C5.3 3 5.9 2.3 6.8 2.3 C7.9 2.3 9 3.2 9 4.6 C9 6.6 6.6 8.4 5 9.6 Z" fill={ink} fillOpacity=".7" />
        </g>
      );
    case 'flag':
    default:
      return (
        <g {...STROKE} stroke={ink} strokeWidth={1.1}>
          <path d="M1 1.4 C3.6 1.6 6.4 1.6 9 1.4 C7.8 4.4 6.4 7.4 5.2 10.2 C3.8 7.4 2.4 4.4 1 1.4 Z" fill={ink} fillOpacity=".7" />
        </g>
      );
  }
}

/**
 * A sagging wire with lights (or lanterns, hearts, little flags) along the top
 * edge of the Day artwork. It sits inside the artwork's rounded clip, so the
 * wire's ends tuck behind the corners and nothing outside the picture moves.
 */
export function HolidayGarland({ holiday }: { holiday: HolidayId }) {
  const { kind, inks } = GARLAND[holiday];
  const points = Array.from({ length: 61 }, (_, i) => {
    const x = (i / 60) * 100;
    return `${x.toFixed(2)},${wireY(x).toFixed(2)}`;
  });
  // Hang a light every 1/4 swag, skipping the wire's very ends.
  const baubles = Array.from({ length: SWAGS * 4 - 1 }, (_, i) => ((i + 1) / (SWAGS * 4)) * 100);
  return (
    <div data-testid="holiday-garland" data-holiday={holiday} aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-[1] h-6">
      <svg className="absolute inset-0 h-6 w-full overflow-visible" viewBox="0 0 100 24" preserveAspectRatio="none">
        <polyline points={points.join(' ')} fill="none" stroke={INK.ink} strokeWidth={1.2} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {baubles.map((x, i) => (
        <svg
          key={x}
          className="absolute"
          style={{ left: `calc(${x}% - 5px)`, top: wireY(x) - 1, transform: `rotate(${(i % 3) * 6 - 6}deg)`, transformOrigin: '5px 0' }}
          width={10}
          height={13}
          viewBox="0 0 10 13"
        >
          <BaubleArt kind={kind} ink={inks[i % inks.length]} />
        </svg>
      ))}
    </div>
  );
}

/* ---------- c: snow (or the motif) on the artwork, a postmark on the Recap ---------- */

/** Fixed flakes (percent of the artwork, radius in px) so the picture looks the same every render. */
const FLAKES: [x: number, y: number, r: number][] = [
  [6, 22, 1.6], [14, 58, 1.1], [21, 34, 2], [29, 76, 1.3], [36, 18, 1.2], [44, 52, 1.7],
  [52, 28, 1.1], [59, 70, 1.5], [66, 40, 1.2], [73, 16, 1.8], [80, 60, 1.1], [87, 32, 1.5], [94, 74, 1.2],
];

/**
 * A light snowfall: a soft snow cap along the artwork's top edge and a few
 * round flakes (dots, not star glyphs). Over the painting only.
 */
export function HolidaySnow({ holiday }: { holiday: HolidayId }) {
  return (
    <div data-testid="holiday-snow" data-holiday={holiday} aria-hidden className="pointer-events-none absolute inset-0 z-[1]">
      <svg className="absolute inset-x-0 top-0 h-2.5 w-full" viewBox="0 0 100 10" preserveAspectRatio="none">
        <path
          d="M0 0 L100 0 L100 4.2 C96 6.4 93 4 89 5.6 C85 7.4 82 4.4 77 5.4 C72 6.6 69 3.8 64 5 C59 6.4 56 4.2 51 5.6 C46 7 43 4 38 5.2 C33 6.4 30 4.4 25 5.8 C20 7.2 17 4.2 12 5.2 C7 6.2 4 4.4 0 5.4 Z"
          fill="white"
          fillOpacity=".88"
        />
      </svg>
      <svg className="absolute inset-0 h-full w-full overflow-visible">
        {FLAKES.map(([x, y, r]) => (
          <circle key={`${x}-${y}`} cx={`${x}%`} cy={`${y}%`} r={r} fill="white" fillOpacity=".82" />
        ))}
      </svg>
    </div>
  );
}

/** The non-winter version of c: the holiday's motif tucked into the artwork's top-right corner. */
export function HolidayCornerMotif({ holiday }: { holiday: HolidayId }) {
  return (
    <span aria-hidden className="pointer-events-none absolute right-1.5 top-1.5 z-[1] -rotate-6 drop-shadow-[0_1px_1px_hsl(var(--background)/0.6)] motion-reduce:rotate-0">
      <HolidayMotif holiday={holiday} size={28} />
    </span>
  );
}

/**
 * A round holiday postmark for the Recap: the same hand-drawn ring as the
 * keepsake postmark, the holiday's motif, its name in the UI language and the
 * year. It sits in the empty right end of the Recap's first line, in flow.
 */
export function HolidayPostmark({ holiday, year, lang, className }: { holiday: HolidayId; year: number; lang: string; className?: string }) {
  return (
    <span
      aria-hidden
      data-testid="holiday-postmark"
      data-holiday={holiday}
      className={cn(
        'pointer-events-none relative flex h-[88px] w-[88px] shrink-0 -rotate-[8deg] flex-col items-center justify-center px-2 text-center motion-reduce:rotate-0',
        className,
      )}
    >
      <DoodleCircle animate={false} strokeWidth={1.6} variant={1} color="hsl(var(--primary) / 0.7)" />
      <HolidayMotif holiday={holiday} size={18} />
      <span className="mt-0.5 block w-full text-caption2 font-medium leading-[1.1] text-foreground/85">{holidayLabel(holiday, lang)}</span>
      <span className="mt-0.5 text-caption2 leading-none tabular-nums text-muted-foreground">{year}</span>
    </span>
  );
}
