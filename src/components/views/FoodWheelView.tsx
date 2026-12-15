import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { X } from 'lucide-react';
import { DishDoodle } from '@/components/doodles/DishDoodles';
import { hashSeed } from '@/components/doodles/SketchOutline';
import { useLanguage } from '@/hooks/useLanguage';
import {
  MAX_DISHES, addDish, labelPlacement, loadDishes, nextMealSlot, pickIndex, removeDish, renameDish, saveDishes, slotClock, targetRotation,
  type Dish, type MealSlot,
} from '@/lib/foodWheel';

// The wheel is a paper plate from the owner's journal: thin brown ink, muted
// gouache fills, die-cut dish stickers, one slightly tilted object on the page.
// Paints are fixed on purpose (a printed plate looks the same in light and dark).

const SIZE = 320;
const C = SIZE / 2;
const R = 150;
const SPIN_MS = 2600;
const PAPER = 'hsl(40 45% 93%)';
const CUT = 'hsl(0 0% 100% / 0.95)';
const INK = 'hsl(24 32% 25%)';
const TOMATO = 'hsl(11 62% 57%)';
const GOUACHE = [
  'hsl(14 52% 80%)',
  'hsl(96 24% 74%)',
  'hsl(41 62% 80%)',
  'hsl(210 26% 78%)',
  'hsl(8 46% 86%)',
  'hsl(76 26% 72%)',
] as const;

const fillFor = (i: number, n: number) => {
  // Keep the last wedge from sharing a paint with the first when n % 6 === 1.
  if (i === n - 1 && n > 1 && i % GOUACHE.length === 0) return GOUACHE[3];
  return GOUACHE[i % GOUACHE.length];
};

const rad = (deg: number) => (deg * Math.PI) / 180;
const pt = (r: number, deg: number) => `${(C + r * Math.sin(rad(deg))).toFixed(1)} ${(C - r * Math.cos(rad(deg))).toFixed(1)}`;

/** A wedge drawn by hand: each edge bows a little, seeded so it never jitters. */
function wedgePath(i: number, n: number, seed: string): string {
  const sweep = 360 / n;
  const a0 = i * sweep;
  const a1 = (i + 1) * sweep;
  const h = rad(sweep / 2);
  const j = (k: string) => ((hashSeed(`${seed}:${k}`) % 1000) / 1000 - 0.5) * 3.2;
  const outerCtl = 2 * R - R * Math.cos(h) + j('o');
  return [
    `M ${C} ${C}`,
    `Q ${pt(R * 0.5, a0 + j('a') * 0.5)} ${pt(R, a0)}`,
    `Q ${pt(outerCtl, a0 + sweep / 2)} ${pt(R, a1)}`,
    `Q ${pt(R * 0.5, a1 + j('b') * 0.5)} ${C} ${C} Z`,
  ].join(' ');
}

/** A small hand-placed tilt for each sticker, from its id. */
const stickerTilt = (id: string) => ((hashSeed(`food:${id}`) % 9) - 4) * 2;

function prefersReducedMotion(): boolean {
  try {
    return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

const label = (dish: Dish, zh: boolean, short = false) =>
  zh && dish.zh ? dish.zh : short ? dish.short ?? dish.name : dish.name;

const clip = (s: string, max = 11) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

export interface FoodWheelViewProps {
  /** Injectable for tests; must return a value in [0, 1). */
  random?: () => number;
  /** Adds the dish to Today as a planned meal (the app's own todo path). Resolves false when nothing was added. */
  onEatToday?: (title: string, slot: MealSlot) => Promise<boolean>;
  /** Leaves the wheel for the Today page. */
  onViewToday?: () => void;
}

export function FoodWheelView({ random = Math.random, onEatToday, onViewToday }: FoodWheelViewProps = {}) {
  const { lang } = useLanguage();
  const zh = lang === 'zh';
  const [dishes, setDishes] = useState<Dish[]>(() => loadDishes());
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [animate, setAnimate] = useState(false);
  const [landed, setLanded] = useState<{ id: string; slot: MealSlot; n: number } | null>(null);
  const [addedKey, setAddedKey] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const timer = useRef<number | undefined>();
  const spins = useRef(0);
  const busy = useRef(false);
  /** Dish + start time already put on Today this visit: a second tap never adds it twice. */
  const done = useRef(new Set<string>());

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => { saveDishes(dishes); }, [dishes]);

  const n = dishes.length;
  const result = landed ? dishes.find((d) => d.id === landed.id) ?? null : null;
  const resultKey = landed ? `${landed.id}:${landed.slot.startMin}` : null;
  const onToday = !!resultKey && (addedKey === resultKey || done.current.has(resultKey));

  const changeList = (next: Dish[]) => {
    window.clearTimeout(timer.current);
    setDishes(next);
    setSpinning(false);
    setAnimate(false);
    setRotation(0);
    setLanded(null);
    setAddedKey(null);
  };

  const land = (winner: Dish) => {
    spins.current += 1;
    setLanded({ id: winner.id, slot: nextMealSlot(new Date()), n: spins.current });
  };

  const spin = () => {
    if (spinning || n < 2) return;
    const idx = pickIndex(n, random);
    const winner = dishes[idx];
    const reduced = prefersReducedMotion();
    setLanded(null);
    setAddedKey(null);
    if (reduced) {
      setAnimate(false);
      setRotation(targetRotation(rotation, idx, n, 0));
      land(winner);
      return;
    }
    setAnimate(true);
    setSpinning(true);
    setRotation(targetRotation(rotation, idx, n, 5));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setSpinning(false);
      land(winner);
    }, SPIN_MS + 100);
  };

  const wedges = useMemo(() => dishes.map((d, i) => {
    const sweep = 360 / n;
    return { d, i, centre: (i + 0.5) * sweep, fill: fillFor(i, n), path: wedgePath(i, n, d.id), tilt: stickerTilt(d.id) };
  }), [dishes, n]);

  const text = {
    title: zh ? '今天吃什么' : 'What to eat today',
    spin: zh ? '转一下' : 'Spin',
    spinning: zh ? '转啊转…' : 'Spinning…',
    again: zh ? '再转一次' : 'Spin again',
    tonight: zh ? '今天就吃' : 'Today we eat',
    eat: zh ? '今天吃这个' : 'Eat this today',
    adding: zh ? '放进今天…' : 'Adding…',
    meal: (k: MealSlot['kind']) => (k === 'lunch' ? (zh ? '午饭' : 'Lunch') : (zh ? '晚饭' : 'Dinner')),
    onToday: (clock: string) => (zh ? `已放进今天 ${clock}` : `On Today at ${clock}`),
    view: zh ? '去今天看看' : 'View in Today',
    open: zh ? '打开今天' : 'Open Today',
    toastAdded: (name: string, clock: string) => (zh ? `${name} 已加入今天 ${clock}` : `${name} is on Today at ${clock}`),
    toastFailed: zh ? '没能加入今天，再试一次' : 'Could not add it to Today. Try again.',
    addPh: zh ? '加一道菜' : 'Add a dish',
    add: zh ? '添加' : 'Add',
    yours: zh ? '菜单' : 'Your dishes',
    remove: (name: string) => (zh ? `移除 ${name}` : `Remove ${name}`),
    rename: (name: string) => (zh ? `重命名 ${name}` : `Rename ${name}`),
    min: zh ? '至少留两道菜' : 'Keep at least two dishes',
    full: zh ? '菜单满了' : 'The wheel is full',
  };

  const eatToday = async () => {
    if (!onEatToday || !result || !landed || !resultKey) return;
    // Synchronous guard: two quick taps must make one entry.
    if (busy.current || done.current.has(resultKey)) return;
    busy.current = true;
    setAdding(true);
    const title = label(result, zh);
    const { slot } = landed;
    try {
      const ok = await onEatToday(title, slot);
      if (ok) {
        done.current.add(resultKey);
        setAddedKey(resultKey);
        toast.success(text.toastAdded(title, slotClock(slot.startMin)), onViewToday ? { action: { label: text.view, onClick: onViewToday } } : undefined);
      } else {
        toast.error(text.toastFailed);
      }
    } catch {
      toast.error(text.toastFailed);
    } finally {
      busy.current = false;
      setAdding(false);
    }
  };

  const onAdd = (e: FormEvent) => {
    e.preventDefault();
    const next = addDish(dishes, draft);
    if (next.length !== dishes.length) changeList(next);
    setDraft('');
  };

  const commitRename = (d: Dish, value: string) => {
    setEditingId(null);
    const next = renameDish(dishes, d.id, value, zh && d.zh ? 'zh' : 'name');
    // A rename leaves the plate where it is: only the words change.
    if (JSON.stringify(next) !== JSON.stringify(dishes)) setDishes(next);
  };

  const clock = landed ? slotClock(landed.slot.startMin) : '';

  return (
    <div data-testid="food-wheel" className="mx-auto flex w-full max-w-[460px] flex-col gap-5 px-4 pb-10 pt-4 md:pt-20">
      <header>
        <h1 className="font-handwriting text-title1 text-foreground">{text.title}</h1>
        <svg aria-hidden viewBox="0 0 120 8" className="mt-1 h-2 w-28 text-foreground/45" fill="none">
          <path d="M1 5 C 14 1.5 26 7 42 4 S 70 2 84 5 S 108 3 119 4.5" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" />
        </svg>
      </header>

      <div className="relative mx-auto aspect-square w-full max-w-[350px] -rotate-2 motion-reduce:rotate-0 drop-shadow-[0_0_0.6px_hsl(var(--foreground)/0.5)] drop-shadow-[0_2px_3px_hsl(var(--foreground)/0.28)]">
        <div
          data-testid="food-wheel-disc"
          className="absolute inset-0"
          style={{
            transform: `rotate(${rotation}deg)`,
            transition: animate ? `transform ${SPIN_MS}ms cubic-bezier(0.12, 0.7, 0.12, 1)` : 'none',
          }}
        >
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="h-full w-full overflow-visible" role="img" aria-label={text.title} strokeLinecap="round" strokeLinejoin="round">
            {/* The die-cut paper rim, then the plate. */}
            <circle cx={C} cy={C} r={R + 9} fill={CUT} />
            <circle cx={C} cy={C} r={R + 3} fill={PAPER} />
            {wedges.map(({ d, centre, fill, path, tilt }) => (
              <g key={d.id} data-testid="food-wedge">
                <path d={path} fill={fill} stroke={INK} strokeWidth={1.4} />
                <g transform={`translate(${C} ${C}) rotate(${centre - 90})`}>
                  {(() => {
                    const lp = labelPlacement(centre, 84);
                    return (
                      <g transform={`rotate(${lp.extraRotate})`}>
                        <text
                          x={lp.x}
                          y={4}
                          textAnchor={lp.anchor}
                          className="font-handwriting text-caption2"
                          fill={INK}
                          stroke="none"
                          style={{ fontWeight: 600 }}
                        >
                          {clip(label(d, zh, true))}
                        </text>
                      </g>
                    );
                  })()}
                  <g data-testid="food-sticker" transform={`translate(117 0) rotate(${90 + tilt}) translate(-30 -30)`}>
                    <DishDoodle art={d.art} size={60} />
                  </g>
                </g>
              </g>
            ))}
            {/* The plate's groove and its inked rim. */}
            <circle cx={C} cy={C} r={R - 7} fill="none" stroke={INK} strokeWidth={0.8} strokeDasharray="1.5 5" opacity={0.55} />
            <path d={`M ${C - R - 3} ${C + 1} C ${C - R - 2} ${C - 90} ${C - 90} ${C - R - 2} ${C} ${C - R - 3} C ${C + 90} ${C - R - 1} ${C + R + 2} ${C - 90} ${C + R + 3} ${C - 1} C ${C + R + 1} ${C + 90} ${C + 90} ${C + R + 2} ${C + 1} ${C + R + 3} C ${C - 90} ${C + R + 1} ${C - R - 2} ${C + 90} ${C - R - 3} ${C + 1}`} fill="none" stroke={INK} strokeWidth={1.8} />
            <circle cx={C} cy={C} r={13} fill={PAPER} stroke={INK} strokeWidth={1.4} />
            <circle cx={C} cy={C} r={2.4} fill={INK} />
          </svg>
        </div>
        {/* The pointer: an inked tomato tab pressed on the rim, with its own paper edge. */}
        <svg aria-hidden data-testid="food-wheel-pointer" viewBox="0 0 40 52" className="pointer-events-none absolute left-1/2 top-0 h-12 w-9 -translate-x-1/2 -translate-y-5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M7 6 C15 3 25 3 33 6 C33 20 27 33 20 46 C13 33 7 20 7 6 Z" fill={CUT} stroke={CUT} strokeWidth={5} />
          <path d="M7 6 C15 3 25 3 33 6 C33 20 27 33 20 46 C13 33 7 20 7 6 Z" fill={TOMATO} stroke={INK} strokeWidth={1.6} />
          <path d="M14 11 C18 10 22 10 26 11 M16 17 C18.5 16.4 21.5 16.4 24 17" fill="none" stroke="hsl(40 55% 92%)" strokeWidth={1.4} />
        </svg>
      </div>

      <button
        type="button"
        onClick={spin}
        disabled={spinning}
        className={
          result
            ? 'mx-auto inline-flex h-11 min-w-[148px] items-center justify-center rounded-full border border-foreground/40 px-7 text-headline text-foreground transition-transform active:scale-95 disabled:opacity-60'
            : 'mx-auto inline-flex h-12 min-w-[160px] items-center justify-center rounded-full bg-primary px-8 text-headline text-primary-foreground transition-transform active:scale-95 disabled:opacity-70'
        }
      >
        {spinning ? text.spinning : result ? text.again : text.spin}
      </button>

      <div aria-live="polite" className="min-h-[1px] w-full">
        {result && landed && (
          <div data-testid="food-wheel-result" className="flex flex-col gap-4 border-t border-dashed border-foreground/25 pt-5">
            <div className="flex items-center gap-5">
              <div
                key={landed.n}
                data-testid="food-wheel-result-sticker"
                className="food-stick flex-shrink-0 drop-shadow-[0_0_0.6px_hsl(var(--foreground)/0.5)] drop-shadow-[0_2px_2px_hsl(var(--foreground)/0.3)]"
                style={{ ['--food-tilt' as string]: `${stickerTilt(result.id) / 2 - 3}deg` }}
              >
                <DishDoodle art={result.art} size={116} />
              </div>
              <div className="min-w-0">
                <p className="text-footnote text-muted-foreground">{text.tonight}</p>
                <p data-testid="food-wheel-result-name" className="font-handwriting text-title2 text-foreground">{label(result, zh)}</p>
                {result.zh && result.name && (
                  <p className="text-footnote text-muted-foreground">{zh ? result.name : result.zh}</p>
                )}
              </div>
            </div>

            {onEatToday && (onToday ? (
              <div data-testid="food-wheel-added" className="flex items-center justify-between gap-3">
                <span className="text-subhead text-foreground">{text.onToday(clock)}</span>
                {onViewToday && (
                  <button type="button" onClick={onViewToday} className="inline-flex h-11 items-center px-2 text-subhead font-semibold text-primary underline underline-offset-4">
                    {text.open}
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                data-testid="food-wheel-eat"
                onClick={eatToday}
                disabled={adding || spinning}
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-6 text-headline text-primary-foreground transition-transform active:scale-[0.98] disabled:opacity-70"
              >
                <span>{adding ? text.adding : text.eat}</span>
                {!adding && <span className="text-subhead font-normal opacity-80">{text.meal(landed.slot.kind)} {clock}</span>}
              </button>
            ))}
          </div>
        )}
      </div>

      <section className="w-full" aria-label={text.yours}>
        <p className="font-handwriting text-subhead text-muted-foreground">{text.yours}</p>
        <ul className="mt-1">
          {dishes.map((d) => (
            <li key={d.id} className="flex items-center border-b border-foreground/10 text-footnote text-foreground">
              {editingId === d.id ? (
                <form
                  className="flex min-h-11 min-w-0 flex-1 items-center"
                  onSubmit={(e) => { e.preventDefault(); commitRename(d, (e.currentTarget.elements.namedItem('rename') as HTMLInputElement).value); }}
                >
                  <input
                    name="rename"
                    autoFocus
                    defaultValue={label(d, zh)}
                    maxLength={24}
                    aria-label={text.rename(label(d, zh))}
                    onBlur={(e) => commitRename(d, e.currentTarget.value)}
                    onKeyDown={(e) => { if (e.key === 'Escape') setEditingId(null); }}
                    className="h-9 min-w-0 flex-1 border-b border-foreground/40 bg-transparent text-base text-foreground focus-visible:outline-none"
                  />
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingId(d.id)}
                  aria-label={text.rename(label(d, zh))}
                  className="flex min-h-11 min-w-0 flex-1 items-center text-left"
                >
                  <span className="truncate">{label(d, zh)}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => changeList(removeDish(dishes, d.id))}
                disabled={n <= 2}
                title={n <= 2 ? text.min : text.remove(label(d, zh))}
                aria-label={text.remove(label(d, zh))}
                className="flex h-11 w-11 flex-shrink-0 items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-40"
              >
                <X size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        <form onSubmit={onAdd} className="mt-2 flex items-center gap-3">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={24}
            placeholder={n >= MAX_DISHES ? text.full : text.addPh}
            aria-label={text.addPh}
            disabled={n >= MAX_DISHES}
            className="h-11 min-w-0 flex-1 border-b border-foreground/30 bg-transparent text-base text-foreground placeholder:text-muted-foreground focus-visible:border-foreground/70 focus-visible:outline-none"
          />
          <button
            type="submit"
            disabled={!draft.trim() || n >= MAX_DISHES}
            className="inline-flex h-11 min-w-[56px] items-center justify-center text-subhead font-semibold text-primary disabled:opacity-40"
          >
            {text.add}
          </button>
        </form>
      </section>
    </div>
  );
}
