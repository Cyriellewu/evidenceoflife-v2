import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { dishArtOf, isDishSticker, stickerTiltFor, type RecapStickerKind } from '@/lib/recapSticker';
import { DishDoodle } from '@/components/doodles/DishDoodles';

/**
 * The little hand-journal stickers on the Recap page: one per entry, in place of
 * the old round dot. Each is one small illustrated object in flat, gouache-like
 * colour (a muted warm palette: tomato, mustard, olive, navy, cream) with one
 * simple pattern on it (flowers, stripes, dots), a few thin ink details and a
 * white die-cut rim around the silhouette, like a sticker pressed onto the card.
 * The main body colour leans a little towards the entry's own activity colour,
 * so the palette stays the app's. Decorative (aria-hidden): the title and time
 * beside it say everything in words.
 */

/* Sticker paper and paints: fixed on purpose (a printed sticker looks the same on a light or dark page). */
const PAPER = 'hsl(0 0% 100% / 0.95)';
const CREAM = 'hsl(40 52% 92%)';
const TAN = 'hsl(32 42% 72%)';
const TOMATO = 'hsl(11 62% 57%)';
const MUSTARD = 'hsl(41 72% 60%)';
const OLIVE = 'hsl(76 30% 44%)';
const NAVY = 'hsl(214 36% 31%)';
const PINK = 'hsl(8 58% 82%)';
const INK = 'hsl(24 36% 22%)';

/** Ink for the journal's handwriting on white paper (polaroid captions) and the date stamp: from the same palette. */
export const PAPER_INK = INK;
export const STAMP_INK = TOMATO;

/** Edge length of a sticker on a paper card, and on a small mini card (px). Big enough to read as a sticker. */
export const STICKER_SIZE_CARD = 38;
export const STICKER_SIZE_MINI = 32;

interface Scene {
  /** Silhouette paths: they get the white die-cut rim. */
  sil: string[];
  /** The drawing, painted over the rim. */
  art: ReactNode;
}

/** A body paint pulled a little towards the entry's activity colour. */
const lean = (base: string, accent: string) => `color-mix(in srgb, ${base} 74%, ${accent})`;

/** Five rounded petals around (12, 10), each an ellipse path, for the daisy sticker. */
const DAISY_PETALS = [0, 72, 144, 216, 288].map((deg) => {
  const a = ((deg - 90) * Math.PI) / 180;
  const r = 4.6;
  const [cx, cy] = [12 + r * Math.cos(a), 10 + r * Math.sin(a)];
  const [rx, ry] = [3.3, 2.3];
  const [dx, dy] = [rx * Math.cos(a), rx * Math.sin(a)];
  const f = (n: number) => n.toFixed(2);
  return `M${f(cx - dx)} ${f(cy - dy)}A${rx} ${ry} ${deg - 90} 1 0 ${f(cx + dx)} ${f(cy + dy)}A${rx} ${ry} ${deg - 90} 1 0 ${f(cx - dx)} ${f(cy - dy)}Z`;
});
const DAISY_STEM = 'M12 14.4C12.4 17 11.6 19.2 12.2 21.4M12.1 18.6C13.6 17.4 15.2 17.6 16 18.4';

const stroke = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

function scene(kind: Exclude<RecapStickerKind, `dish-${string}`>, c: string): Scene {
  switch (kind) {
    case 'coffee': {
      const mug = 'M5 7.6C8 7 14 7 17 7.6C17.2 11.6 16.6 15.6 15.2 18.6C13 19.3 9 19.3 6.8 18.6C5.4 15.6 4.8 11.6 5 7.6Z';
      const handle = 'M17 9.2C21 8.6 21.4 13.4 16.2 14.8';
      return {
        sil: [mug, handle, 'M8.6 2.6C7.6 4 9.6 4.8 8.6 6.2', 'M12.8 2.2C11.8 3.6 13.8 4.4 12.8 5.8'],
        art: (
          <>
            <path d={handle} {...stroke} stroke={NAVY} strokeWidth={1.8} />
            <path d={mug} fill={lean(TOMATO, c)} />
            <path d="M5 7.6C8 6.4 14 6.4 17 7.6C14 8.8 8 8.8 5 7.6Z" fill={lean(TAN, c)} stroke={INK} strokeWidth={0.9} strokeLinejoin="round" />
            {[[8, 11.2], [12.6, 13.6], [9.4, 16], [14, 10.4]].map(([x, y]) => (
              <g key={`${x}-${y}`}>
                <circle cx={x} cy={y} r={1.25} fill={CREAM} />
                <circle cx={x} cy={y} r={0.45} fill={MUSTARD} />
              </g>
            ))}
            <path d="M8.6 2.6C7.6 4 9.6 4.8 8.6 6.2M12.8 2.2C11.8 3.6 13.8 4.4 12.8 5.8" {...stroke} stroke={INK} strokeWidth={1} opacity={0.55} />
          </>
        ),
      };
    }
    case 'meal': {
      const bowl = 'M3.4 11.8C8 11.4 16 11.4 20.6 11.8C20.4 16.6 17 19.8 12 19.8C7 19.8 3.6 16.6 3.4 11.8Z';
      const rice = 'M4.6 11.6C5.2 7.8 8.4 6.2 12 6.2C15.6 6.2 18.8 7.8 19.4 11.6C15.4 11.2 8.6 11.2 4.6 11.6Z';
      return {
        sil: [bowl, rice, 'M16.8 2.4L13.6 9.2', 'M19.6 3.4L15.8 9.8'],
        art: (
          <>
            <path d="M16.8 2.4L13.6 9.2M19.6 3.4L15.8 9.8" {...stroke} stroke={TOMATO} strokeWidth={1.4} />
            <path d={bowl} fill={lean(OLIVE, c)} />
            {[7, 10, 13, 16.4].map(x => <path key={x} d={`M${x} 12.8C${x + 0.3} 15 ${x} 17 ${x - 0.2} 18.6`} {...stroke} stroke={CREAM} strokeWidth={1.1} />)}
            <path d={rice} fill={CREAM} />
            {[[8.4, 9.4], [11.2, 8.2], [14, 9.6], [10, 10.6], [16, 10.4]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={0.4} fill={TAN} />)}
          </>
        ),
      };
    }
    case 'study': {
      const cover = 'M2.4 8C2.2 11.8 2.4 15.6 2.8 19.4C6 19 9.4 19.2 12 20.8C14.6 19.2 18 19 21.2 19.4C21.6 15.6 21.8 11.8 21.6 8L21 6.6L3 6.6Z';
      const pages = 'M3.2 6.8C5.8 6.1 9.4 6.2 12 7.8C14.6 6.2 18.2 6.1 20.8 6.8C20.8 10.6 21 14.4 20.6 17.8C18 17.4 14.6 17.6 12 19C9.4 17.6 6 17.4 3.4 17.8C3 14.4 3.2 10.6 3.2 6.8Z';
      return {
        sil: [cover, 'M16 5.2V11.4'],
        art: (
          <>
            <path d={cover} fill={lean(NAVY, c)} />
            <path d={pages} fill={CREAM} />
            <path d="M12 7.8V19" {...stroke} stroke={TAN} strokeWidth={1} />
            <path d="M5.2 10C6.8 9.8 8.4 10 10.2 10.6M5.2 12.8C6.8 12.6 8.4 12.8 10.2 13.4M13.8 10.6C15.6 10 17.2 9.8 18.8 10" {...stroke} stroke={TAN} strokeWidth={1.1} />
            <path d="M16.2 5V11.2L17.4 10.2L18.6 11.2V5.2Z" fill={TOMATO} />
          </>
        ),
      };
    }
    case 'work': {
      const lid = 'M5 4.8C8 4.4 16 4.5 19 4.8C19.2 8.4 19.1 12 18.9 14.8C16 15.2 8 15.1 5.1 14.8C4.9 12 4.9 8.4 5 4.8Z';
      const base = 'M2.4 16.6C2.4 15.8 3 15.2 3.8 15.2H20.2C21 15.2 21.6 15.8 21.6 16.6C21.6 18 21 18.8 20 18.8H4C3 18.8 2.4 18 2.4 16.6Z';
      return {
        sil: [lid, base],
        art: (
          <>
            <path d={base} fill={TAN} />
            <path d="M10 15.4H14" {...stroke} stroke={INK} strokeWidth={0.9} opacity={0.5} />
            <path d={lid} fill={lean(NAVY, c)} />
            <path d="M6.6 6.2C9 6 15 6 17.4 6.2C17.5 8.8 17.4 11.4 17.3 13.4C15 13.6 9 13.6 6.7 13.4C6.5 11.4 6.5 8.8 6.6 6.2Z" fill={CREAM} />
            <path d="M8.2 8.2H11" {...stroke} stroke={TOMATO} strokeWidth={1.2} />
            <path d="M8.2 10H14.6" {...stroke} stroke={OLIVE} strokeWidth={1.2} />
            <path d="M8.2 11.8H12.4" {...stroke} stroke={MUSTARD} strokeWidth={1.2} />
          </>
        ),
      };
    }
    case 'gym': {
      // A dumbbell: two plates a side on a cream bar.
      const rr = (x: number, y: number, w: number, h: number, r: number) =>
        `M${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x + r}Q${x} ${y + h} ${x} ${y + h - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`;
      const bigL = rr(4.2, 4, 4.2, 16, 1.6);
      const bigR = rr(15.6, 4, 4.2, 16, 1.6);
      const smallL = rr(1.2, 7.2, 3.2, 9.6, 1.2);
      const smallR = rr(19.6, 7.2, 3.2, 9.6, 1.2);
      const bar = rr(8, 10.4, 8, 3.2, 1);
      return {
        sil: [bigL, bigR, smallL, smallR, bar],
        art: (
          <>
            <path d={bar} fill={CREAM} />
            <path d="M10.4 11V13M11.6 11V13M12.8 11V13M14 11V13" {...stroke} stroke={TAN} strokeWidth={0.7} />
            <path d={smallL} fill={TOMATO} />
            <path d={smallR} fill={TOMATO} />
            <path d={bigL} fill={lean(NAVY, c)} />
            <path d={bigR} fill={lean(NAVY, c)} />
            <path d="M6.3 6.4V17.6M17.7 6.4V17.6" {...stroke} stroke={CREAM} strokeWidth={1.1} opacity={0.75} />
            {[[2.8, 9.8], [2.8, 14.2], [21.2, 9.8], [21.2, 14.2]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={0.7} fill={MUSTARD} />)}
          </>
        ),
      };
    }
    case 'move': {
      const upper = 'M3.2 15.8C3.2 12.8 3.6 9.8 4 7.8C5.4 7.6 6.6 8.2 7.6 9.4C8.8 10.6 10.6 10.8 12 10.2L13.8 12.4C15.8 13 19.2 13.4 20.6 15.2V16.6H3.2Z';
      const sole = 'M2.8 16.2C8 16.6 16 16.6 21.2 16.2C21.4 17.2 21.2 18.4 20.6 18.8C15 19.2 9 19.2 3.4 18.8C2.8 18.4 2.6 17.2 2.8 16.2Z';
      return {
        sil: [upper, sole],
        art: (
          <>
            <path d={upper} fill={lean(TOMATO, c)} />
            <path d="M4.2 13.4C7 14.2 9.6 13.6 11.8 12.4" {...stroke} stroke={CREAM} strokeWidth={1.4} />
            <path d="M9 10.8L10.2 9M11.4 11.6L12.6 9.8" {...stroke} stroke={CREAM} strokeWidth={1.1} />
            <path d={sole} fill={CREAM} />
            <path d="M5 17.6H6M8.6 17.8H9.6M12.4 17.8H13.4M16.2 17.7H17.2" {...stroke} stroke={TAN} strokeWidth={1} />
          </>
        ),
      };
    }
    case 'rest': {
      const moon = 'M14.6 3.6C10.2 3.4 6.6 6.8 6.8 11.6C7 16.4 10.8 20 15.4 19.8C17.2 19.6 18.6 19 19.8 18C15.4 18.2 12 14.6 12.2 10C12.4 7.6 13.2 5.4 14.6 3.6Z';
      const z = 'M16.6 4.6H19.8L16.8 8.2H20';
      return {
        sil: [moon, z, 'M18.6 12.6H21L18.8 15H21.2'],
        art: (
          <>
            <path d={moon} fill={lean(MUSTARD, c)} />
            {[[9.2, 11], [10.6, 15.2], [12.6, 17.6]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={0.8} fill={TAN} />)}
            <path d={z} {...stroke} stroke={NAVY} strokeWidth={1.5} />
            <path d="M18.6 12.6H21L18.8 15H21.2" {...stroke} stroke={NAVY} strokeWidth={1.3} />
            <path d="M16.4 14.4C16.6 15.4 16.8 15.6 17.8 15.8C16.8 16 16.6 16.2 16.4 17.2C16.2 16.2 16 16 15 15.8C16 15.6 16.2 15.4 16.4 14.4Z" fill={TOMATO} />
          </>
        ),
      };
    }
    case 'errand': {
      const bag = 'M5.2 8.6C9 8.3 15.2 8.4 18.8 8.7C19.2 12.6 19.5 16.6 19.9 19.8C15 20.4 9 20.3 4.2 19.9C4.5 16.6 4.9 12.6 5.2 8.6Z';
      return {
        sil: [bag, 'M8.8 8.8C8.6 6.4 9.6 4.2 12 4.2C14.4 4.2 15.4 6.4 15.2 8.8'],
        art: (
          <>
            <path d="M8.8 8.8C8.6 6.4 9.6 4.2 12 4.2C14.4 4.2 15.4 6.4 15.2 8.8" {...stroke} stroke={INK} strokeWidth={1.1} />
            <path d={bag} fill={lean(TAN, c)} />
            {[7.4, 10, 14, 16.6].map(x => <path key={x} d={`M${x} 11.4C${x + 0.2} 14.4 ${x} 17.4 ${x + 0.2} 19.8`} {...stroke} stroke={CREAM} strokeWidth={1.2} />)}
            <path d="M5.2 8.6C9 8.3 15.2 8.4 18.8 8.7L18.9 10.6C15.2 11 9 10.9 5.1 10.6Z" fill={OLIVE} />
            <path d="M12 18C9.8 16.6 9.2 15.4 9.7 14.4C10.3 13.6 11.5 13.8 12 14.8C12.5 13.8 13.7 13.6 14.3 14.4C14.8 15.4 14.2 16.6 12 18Z" fill={TOMATO} />
          </>
        ),
      };
    }
    case 'social': {
      const back = 'M11.8 10.2C14.6 9.8 18.8 9.8 21 10.2C21.3 12.2 21.2 14.2 21 15.8C20.6 16 20.3 16.1 20 16.2C20.1 17.2 20.3 18.2 20.6 19.2C19.4 18.8 18.4 18 17.6 17.2C16.2 17.2 14 17.2 12.2 16.8C11.8 14.8 11.7 12.2 11.8 10.2Z';
      const front = 'M3 4.2C5.6 3.8 9.6 3.8 12.2 4.2C12.6 6.4 12.5 8.6 12.2 10.6C10.4 11 8.4 11 7 10.9C6.2 11.8 5.2 12.6 3.8 13.2C4.2 12.2 4.3 11.6 4.2 10.8C3.6 10.6 3.3 10.4 3 10.2C2.8 8.2 2.8 6.2 3 4.2Z';
      return {
        sil: [back, front],
        art: (
          <>
            <path d={back} fill={lean(MUSTARD, c)} />
            {[[14.2, 12], [16.6, 12.6], [19, 12], [15.4, 14.6], [18, 14.6]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={0.55} fill={CREAM} />)}
            <path d={front} fill={PINK} />
            <path d="M7.6 9C5.8 7.8 5.4 6.8 5.9 6C6.4 5.4 7.2 5.6 7.6 6.4C8 5.6 8.8 5.4 9.3 6C9.8 6.8 9.4 7.8 7.6 9Z" fill={TOMATO} />
          </>
        ),
      };
    }
    case 'commute': {
      const bus = 'M4 4.8C8 4.2 16 4.2 20 4.8C20.4 8.6 20.4 13 20 16.8C16 17.4 8 17.4 4 16.8C3.6 13 3.6 8.6 4 4.8Z';
      return {
        sil: [bus, 'M5.9 18.6a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0-3.4 0', 'M14.9 18.6a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0-3.4 0'],
        art: (
          <>
            <path d={bus} fill={lean(MUSTARD, c)} />
            <path d="M5.4 6.4C9 6.1 15 6.1 18.6 6.4V10.4C15 10.7 9 10.7 5.4 10.4Z" fill={NAVY} />
            {[7.8, 11.2, 14.6].map(x => <rect key={x} x={x - 1.2} y={7} width={2.4} height={2.6} rx={0.5} fill={CREAM} />)}
            <path d="M4.2 13.2C9 13.6 15 13.6 19.8 13.2" {...stroke} stroke={TOMATO} strokeWidth={1.4} />
            <circle cx={7.6} cy={18.6} r={1.7} fill={NAVY} />
            <circle cx={7.6} cy={18.6} r={0.6} fill={CREAM} />
            <circle cx={16.6} cy={18.6} r={1.7} fill={NAVY} />
            <circle cx={16.6} cy={18.6} r={0.6} fill={CREAM} />
          </>
        ),
      };
    }
    case 'home': {
      const pot = 'M7 14.4C10 14 14 14 17 14.4C16.8 17 16.2 19.4 15.4 20.8C13.4 21.2 10.6 21.2 8.6 20.8C7.8 19.4 7.2 17 7 14.4Z';
      const left = 'M12 14C8 14 5 11.6 4.4 7.4C8.4 7.4 11.6 9.8 12 14Z';
      const right = 'M12 14C16 14 19 11.4 19.6 6.8C15.4 7 12.4 9.6 12 14Z';
      const mid = 'M12 13.6C10.4 10.4 10.6 6.8 12 3.2C13.4 6.8 13.6 10.4 12 13.6Z';
      return {
        sil: [pot, left, right, mid],
        art: (
          <>
            <path d={left} fill={lean(OLIVE, c)} />
            <path d={right} fill={lean(OLIVE, c)} />
            <path d={mid} fill={OLIVE} />
            <path d="M5.6 8.4C8 9.2 10.2 11 11.4 13.4M18.4 7.8C15.6 8.6 13.4 10.4 12.4 13.2" {...stroke} stroke={CREAM} strokeWidth={0.9} opacity={0.8} />
            <path d={pot} fill={lean(TOMATO, c)} />
            <path d="M6.8 14.6C10 14.2 14 14.2 17.2 14.6" {...stroke} stroke={CREAM} strokeWidth={1.1} />
            {[[10, 17.2], [12.2, 18.6], [14.2, 17], [11.6, 16]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={0.6} fill={CREAM} />)}
          </>
        ),
      };
    }
    case 'photo': {
      const cam = 'M3.4 8.8C5 8.5 6.6 8.6 8 8.4L9.4 6.2C10.8 6 13.2 6 14.6 6.2L16 8.4C17.4 8.6 19 8.5 20.6 8.8C20.9 12 20.8 15.4 20.6 18.4C15.6 18.8 8.6 18.8 3.5 18.4C3.3 15.4 3.3 12 3.4 8.8Z';
      return {
        sil: [cam],
        art: (
          <>
            <path d={cam} fill={lean(NAVY, c)} />
            <path d="M3.5 10.6C8.4 11 15.6 11 20.6 10.6" {...stroke} stroke={MUSTARD} strokeWidth={1.4} />
            <circle cx={12} cy={14} r={3.4} fill={CREAM} />
            <circle cx={12} cy={14} r={1.9} fill={lean(OLIVE, c)} />
            <circle cx={11.4} cy={13.4} r={0.5} fill={CREAM} />
            <circle cx={17.8} cy={8.2} r={0.9} fill={TOMATO} />
          </>
        ),
      };
    }
    case 'event': {
      const ticket = 'M2.8 7.8C2.8 7 3.2 6.6 4 6.6H20C20.8 6.6 21.2 7 21.2 7.8V10.6C19.6 10.6 19.6 13.6 21.2 13.6V16.4C21.2 17.2 20.8 17.6 20 17.6H4C3.2 17.6 2.8 17.2 2.8 16.4V13.6C4.4 13.6 4.4 10.6 2.8 10.6Z';
      return {
        sil: [ticket],
        art: (
          <>
            <path d={ticket} fill={lean(MUSTARD, c)} />
            <path d="M15.6 6.6H20C20.8 6.6 21.2 7 21.2 7.8V10.6C19.6 10.6 19.6 13.6 21.2 13.6V16.4C21.2 17.2 20.8 17.6 20 17.6H15.6Z" fill={TOMATO} />
            <path d="M15.6 7.4V16.8" {...stroke} stroke={CREAM} strokeWidth={1} strokeDasharray="1.2 1.4" />
            <circle cx={8.8} cy={11.2} r={1.6} fill={CREAM} />
            <path d="M12.2 13.4H13.4" {...stroke} stroke={CREAM} strokeWidth={1} />
          </>
        ),
      };
    }
    default: {
      // A hand-drawn daisy: the catch-all sticker. (Not a four-point sparkle,
      // which reads as an "AI" icon.)
      return {
        sil: [...DAISY_PETALS, DAISY_STEM],
        art: (
          <>
            <path d={DAISY_STEM} {...stroke} stroke={OLIVE} strokeWidth={1.6} />
            {DAISY_PETALS.map(d => <path key={d} d={d} fill={CREAM} stroke={INK} strokeWidth={0.7} />)}
            <circle cx={12} cy={10} r={2.6} fill={lean(MUSTARD, c)} stroke={INK} strokeWidth={0.7} />
          </>
        ),
      };
    }
  }
}

export interface RecapStickerProps {
  kind: RecapStickerKind;
  /** The entry's activity colour (any CSS colour); the sticker's main paint leans towards it. */
  color: string;
  /** Seeds the tilt, so a sticker never moves between renders. */
  seed: string;
  /** A missed / planned entry: the sticker is pale. */
  faded?: boolean;
  /** Edge length in px. */
  size?: number;
  className?: string;
}

export function RecapSticker({ kind, color, seed, faded = false, size = STICKER_SIZE_CARD, className }: RecapStickerProps) {
  if (isDishSticker(kind)) {
    // A dish from the food wheel: its own die-cut doodle, drawn bigger so the dish reads.
    return (
      <span
        aria-hidden
        data-testid="recap-sticker"
        data-sticker={kind}
        className={cn('inline-flex flex-shrink-0 motion-reduce:!rotate-0', faded && 'opacity-55', className)}
        style={{ width: size, height: size, transform: `rotate(${stickerTiltFor(seed)}deg)` }}
      >
        <DishDoodle art={dishArtOf(kind)} size={size} />
      </span>
    );
  }
  const { sil, art } = scene(kind, color);
  return (
    <span
      aria-hidden
      data-testid="recap-sticker"
      data-sticker={kind}
      className={cn('inline-flex flex-shrink-0 motion-reduce:!rotate-0', faded && 'opacity-55', className)}
      style={{ width: size, height: size, transform: `rotate(${stickerTiltFor(seed)}deg)` }}
    >
      <svg viewBox="0 0 24 24" className="h-full w-full overflow-visible drop-shadow-[0_0_0.6px_hsl(var(--foreground)/0.5)] drop-shadow-[0_1px_1.5px_hsl(var(--foreground)/0.3)]">
        {/* The die-cut: a paper rim following the whole silhouette. */}
        <g fill={PAPER} stroke={PAPER} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round">
          {sil.map(d => <path key={d} d={d} />)}
        </g>
        {art}
      </svg>
    </span>
  );
}

/**
 * The little pencil beside "Life replay": the day written down. A hand-drawn
 * object in the same thin ink and flat paint as the stickers (no sparkle).
 * Decorative (aria-hidden).
 */
export function ReplayDoodle({ size = 18, className }: { size?: number; className?: string }) {
  const body = 'M4.6 17.8L16.2 6.2L18.6 8.6L7 20.2L3.8 20.6Z';
  return (
    <svg aria-hidden data-testid="replay-doodle" viewBox="0 0 24 24" width={size} height={size} className={cn('flex-shrink-0 overflow-visible', className)}>
      <g fill={PAPER} stroke={PAPER} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><path d={body} /></g>
      <path d={body} fill={MUSTARD} stroke={INK} strokeWidth={0.8} strokeLinejoin="round" />
      <path d="M16.2 6.2L18.6 8.6L19.8 7.4C20.4 6.8 20.4 6 19.8 5.4L19.4 5C18.8 4.4 18 4.4 17.4 5Z" fill={TOMATO} stroke={INK} strokeWidth={0.8} strokeLinejoin="round" />
      <path d="M4.6 17.8L7 20.2L3.8 20.6Z" fill={CREAM} stroke={INK} strokeWidth={0.7} strokeLinejoin="round" />
      <path d="M9 14.2L13.6 9.6" {...stroke} stroke={INK} strokeWidth={0.6} opacity={0.5} />
    </svg>
  );
}
