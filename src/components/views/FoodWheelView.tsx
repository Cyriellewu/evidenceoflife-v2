import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { X } from 'lucide-react';
import { DishDoodle } from '@/components/doodles/DishDoodles';
import { hashSeed } from '@/components/doodles/SketchOutline';
import { useLanguage } from '@/hooks/useLanguage';
import {
  MAX_DISHES, addDish, loadDishes, nextMealSlot, pickIndex, pickLine, removeDish, renameDish, saveDishes, slotClock, stickDraft,
  type Dish, type MealSlot,
} from '@/lib/foodWheel';

// "What to eat" is a page of the journal: every dish is a die-cut sticker lying
// on the paper. Shuffle hops a strip of tape from sticker to sticker and it
// settles on one; that dish can then be stuck on today's page (a real moment,
// so it shows up in the Recap with its own doodle). Tap a sticker to leave it
// out of the draw. The accent is --primary only; the doodles keep their own ink.

/** Each hop of the tape waits a little longer, so it slows down and settles. */
const HOP_MS = [70, 70, 80, 90, 105, 125, 150, 180, 215, 260];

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

/** A strip of washi tape in the accent colour. */
const Tape = ({ className = '' }: { className?: string }) => (
  <span aria-hidden data-testid="food-tape" className={`pointer-events-none absolute h-4 w-11 bg-primary/30 ${className}`} style={{ clipPath: 'polygon(0 8%, 6% 0, 12% 10%, 100% 0, 100% 100%, 94% 90%, 88% 100%, 0 92%)' }} />
);

export interface FoodWheelViewProps {
  /** Injectable for tests; must return a value in [0, 1). */
  random?: () => number;
  /** Sticks the dish on today's page: a moment titled with the dish, tagged `meal` and `dish:<art>`. Resolves false when nothing was added. */
  onStickToday?: (draft: ReturnType<typeof stickDraft>) => Promise<unknown>;
  /** Adds the dish to Today as a planned meal (the app's own todo path). Resolves false when nothing was added. */
  onEatToday?: (title: string, slot: MealSlot) => Promise<boolean>;
  /** Leaves this page for the Today page. */
  onViewToday?: () => void;
}

export function FoodWheelView({ random = Math.random, onStickToday, onEatToday, onViewToday }: FoodWheelViewProps = {}) {
  const { lang } = useLanguage();
  const zh = lang === 'zh';
  const [dishes, setDishes] = useState<Dish[]>(() => loadDishes());
  const [out, setOut] = useState<ReadonlySet<string>>(new Set());
  const [hot, setHot] = useState<string | null>(null);
  const [shuffling, setShuffling] = useState(false);
  const [landed, setLanded] = useState<{ id: string; slot: MealSlot; n: number; pool: number; repeat: boolean } | null>(null);
  const [stuckN, setStuckN] = useState<number | null>(null);
  const [plannedKey, setPlannedKey] = useState<string | null>(null);
  const [busyKind, setBusyKind] = useState<'stick' | 'plan' | null>(null);
  const [draft, setDraft] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const timer = useRef<number | undefined>();
  const spins = useRef(0);
  const lastId = useRef<string | null>(null);
  const busy = useRef(false);
  /** Picks already stuck / planned this visit: a second tap never adds one twice. */
  const stuckDone = useRef(new Set<number>());
  const plannedDone = useRef(new Set<string>());

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => { saveDishes(dishes); }, [dishes]);

  const n = dishes.length;
  const candidates = useMemo(() => dishes.filter((d) => !out.has(d.id)), [dishes, out]);
  const canPick = candidates.length >= 2;
  const result = landed ? dishes.find((d) => d.id === landed.id) ?? null : null;
  const plannedId = landed ? `${landed.id}:${landed.slot.startMin}` : null;
  const stuck = !!landed && (stuckN === landed.n || stuckDone.current.has(landed.n));
  const planned = !!plannedId && (plannedKey === plannedId || plannedDone.current.has(plannedId));

  const reset = () => {
    window.clearTimeout(timer.current);
    setShuffling(false);
    setHot(null);
    setLanded(null);
    setStuckN(null);
    setPlannedKey(null);
  };

  const changeList = (next: Dish[]) => {
    reset();
    setDishes(next);
    setOut((prev) => new Set([...prev].filter((id) => next.some((d) => d.id === id))));
  };

  const toggle = (id: string) => {
    if (shuffling) return;
    reset();
    setOut((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const land = (winner: Dish, pool: number) => {
    spins.current += 1;
    setHot(winner.id);
    setLanded({ id: winner.id, slot: nextMealSlot(new Date()), n: spins.current, pool, repeat: lastId.current === winner.id });
    lastId.current = winner.id;
  };

  const shuffle = () => {
    if (shuffling || !canPick) return;
    const m = candidates.length;
    const winnerAt = pickIndex(m, random);
    const winner = candidates[winnerAt];
    setLanded(null);
    setStuckN(null);
    setPlannedKey(null);
    if (prefersReducedMotion()) {
      land(winner, m);
      return;
    }
    setShuffling(true);
    // The tape hops round the candidates and its last hop is the winner.
    const steps = HOP_MS.length;
    let k = 0;
    const hop = () => {
      const at = (((winnerAt - (steps - 1 - k)) % m) + m) % m;
      setHot(candidates[at].id);
      if (k === steps - 1) {
        setShuffling(false);
        land(winner, m);
        return;
      }
      timer.current = window.setTimeout(hop, HOP_MS[k]);
      k += 1;
    };
    hop();
  };

  const text = {
    title: zh ? '今天吃什么' : 'What to eat today',
    hint: zh ? '点一下贴纸，可以把它先放一边。' : 'Tap a sticker to leave it out.',
    shuffle: zh ? '帮我挑一个' : 'Pick for me',
    shuffling: zh ? '挑着呢…' : 'Picking…',
    again: zh ? '再挑一次' : 'Pick again',
    few: zh ? '至少留两道菜' : 'Leave at least two dishes in',
    out: (name: string) => (zh ? `${name}，先放一边` : `${name}, left out`),
    in: (name: string) => (zh ? `${name}，在候选里` : `${name}, in the draw`),
    stick: zh ? '贴到今天' : 'Stick on today',
    sticking: zh ? '正在贴…' : 'Sticking…',
    stuckStamp: zh ? '已贴到今天' : 'Stuck on today',
    toastStuck: zh ? '已贴到今天' : 'Stuck on today',
    open: zh ? '去今天看看' : 'View in Today',
    plan: zh ? '或者排进今天的时间表' : 'Or plan it on today’s timeline',
    meal: (k: MealSlot['kind']) => (k === 'lunch' ? (zh ? '午饭' : 'Lunch') : (zh ? '晚饭' : 'Dinner')),
    planned: (clock: string) => (zh ? `已排进今天 ${clock}` : `Planned for ${clock}`),
    toastPlanned: (name: string, clock: string) => (zh ? `${name} 已加入今天 ${clock}` : `${name} is on Today at ${clock}`),
    toastFailed: zh ? '没能贴上，再试一次' : 'Could not add it. Try again.',
    addPh: zh ? '加一道菜' : 'Add a dish',
    add: zh ? '添加' : 'Add',
    yours: zh ? '改菜单' : 'Edit dishes',
    remove: (name: string) => (zh ? `移除 ${name}` : `Remove ${name}`),
    rename: (name: string) => (zh ? `重命名 ${name}` : `Rename ${name}`),
    min: zh ? '至少留两道菜' : 'Keep at least two dishes',
    full: zh ? '菜单满了' : 'The page is full',
  };

  const run = async (kind: 'stick' | 'plan', job: () => Promise<boolean>, done: () => void, okToast: () => void) => {
    // Synchronous guard: two quick taps must make one entry.
    if (busy.current) return;
    busy.current = true;
    setBusyKind(kind);
    try {
      if (await job()) {
        done();
        okToast();
      } else {
        toast.error(text.toastFailed);
      }
    } catch {
      toast.error(text.toastFailed);
    } finally {
      busy.current = false;
      setBusyKind(null);
    }
  };

  const viewAction = onViewToday ? { action: { label: text.open, onClick: onViewToday } } : undefined;

  const stickToday = () => {
    if (!onStickToday || !result || !landed || stuck) return;
    const { n: pickN } = landed;
    return run(
      'stick',
      async () => (await onStickToday(stickDraft(label(result, zh), result.art))) !== false,
      () => { stuckDone.current.add(pickN); setStuckN(pickN); },
      // The app jumps to the new sticker on today's Recap, so there is nothing to "View".
      () => toast.success(text.toastStuck),
    );
  };

  const planToday = () => {
    if (!onEatToday || !result || !landed || !plannedId || planned) return;
    const title = label(result, zh);
    const { slot } = landed;
    const key = plannedId;
    return run(
      'plan',
      () => onEatToday(title, slot),
      () => { plannedDone.current.add(key); setPlannedKey(key); },
      () => toast.success(text.toastPlanned(title, slotClock(slot.startMin)), viewAction),
    );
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
    // A rename keeps the draw as it is: only the words change.
    if (JSON.stringify(next) !== JSON.stringify(dishes)) setDishes(next);
  };

  const clock = landed ? slotClock(landed.slot.startMin) : '';
  const line = landed ? pickLine({ lang: zh ? 'zh' : 'en', kind: landed.slot.kind, pool: landed.pool, repeat: landed.repeat }) : '';

  return (
    <div data-testid="food-wheel" className="mx-auto flex w-full max-w-[520px] flex-col gap-6 px-4 pb-10 pt-4 md:pt-20">
      <header>
        <h1 className="font-handwriting text-title1 text-foreground">{text.title}</h1>
        <svg aria-hidden viewBox="0 0 120 8" className="mt-1 h-2 w-28 text-foreground/45" fill="none">
          <path d="M1 5 C 14 1.5 26 7 42 4 S 70 2 84 5 S 108 3 119 4.5" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" />
        </svg>
        <p className="mt-2 text-footnote text-muted-foreground">{text.hint}</p>
      </header>

      {/* The page: dish stickers lying on the paper. */}
      <ul data-testid="food-page" className="flex flex-wrap justify-center gap-x-3 gap-y-5 px-1 pt-2">
        {dishes.map((d) => {
          const off = out.has(d.id);
          const isHot = hot === d.id;
          const name = label(d, zh);
          return (
            <li key={d.id} className="w-[27%] min-w-[84px] max-w-[110px]">
              <button
                type="button"
                data-testid="food-dish"
                data-hot={isHot ? 'true' : undefined}
                data-out={off ? 'true' : undefined}
                aria-pressed={!off}
                aria-label={off ? text.out(name) : text.in(name)}
                onClick={() => toggle(d.id)}
                disabled={shuffling}
                className="group relative flex min-h-11 w-full flex-col items-center rounded-md py-1 transition-transform motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                style={{ transform: `rotate(${stickerTilt(d.id)}deg) ${isHot ? 'translateY(-4px) scale(1.08)' : ''}` }}
              >
                {isHot && <Tape className="-top-2 left-1/2 -translate-x-1/2 -rotate-6" />}
                <span data-testid="food-sticker" className={`block drop-shadow-[0_0_0.6px_hsl(var(--foreground)/0.5)] drop-shadow-[0_2px_2px_hsl(var(--foreground)/0.3)] transition-[opacity,filter] ${off ? 'opacity-35 grayscale' : ''}`}>
                  <DishDoodle art={d.art} size={84} />
                </span>
                <span className={`mt-0.5 font-handwriting text-subhead text-foreground ${off ? 'line-through opacity-60' : ''}`}>{clip(label(d, zh, true))}</span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-col items-center gap-1">
        <button
          type="button"
          onClick={shuffle}
          disabled={shuffling || !canPick}
          className={
            landed
              ? 'inline-flex h-11 min-w-[148px] items-center justify-center rounded-full border border-foreground/40 px-7 text-headline text-foreground transition-transform active:scale-95 disabled:opacity-60'
              : 'inline-flex h-12 min-w-[168px] items-center justify-center rounded-full bg-primary px-8 text-headline text-primary-foreground transition-transform active:scale-95 disabled:opacity-60'
          }
        >
          {shuffling ? text.shuffling : landed ? text.again : text.shuffle}
        </button>
        {!canPick && <p className="text-footnote text-muted-foreground">{text.few}</p>}
      </div>

      <div aria-live="polite" className="min-h-[1px] w-full">
        {result && landed && (
          <div data-testid="food-wheel-result" className="flex flex-col gap-4 border-t border-dashed border-foreground/25 pt-6">
            <div className="flex items-center gap-5">
              <div
                key={landed.n}
                data-testid="food-wheel-result-sticker"
                className="food-stick relative flex-shrink-0 drop-shadow-[0_0_0.6px_hsl(var(--foreground)/0.5)] drop-shadow-[0_2px_2px_hsl(var(--foreground)/0.3)]"
                style={{ ['--food-tilt' as string]: `${stickerTilt(result.id) / 2 - 3}deg` }}
              >
                <Tape className="-top-1 left-1/2 -translate-x-1/2 rotate-3" />
                <DishDoodle art={result.art} size={124} />
              </div>
              <div className="min-w-0">
                <p data-testid="food-wheel-result-name" className="font-handwriting text-title2 text-foreground">{label(result, zh)}</p>
                {result.zh && result.name && (
                  <p className="text-footnote text-muted-foreground">{zh ? result.name : result.zh}</p>
                )}
                <p data-testid="food-wheel-line" className="mt-1 font-handwriting text-subhead text-muted-foreground">{line}</p>
              </div>
            </div>

            {onStickToday && (stuck ? (
              <div data-testid="food-wheel-stuck" className="flex items-center justify-between gap-3">
                <span className="inline-block -rotate-2 rounded-sm border-2 border-primary/70 px-3 py-1 font-handwriting text-headline text-primary motion-reduce:rotate-0">
                  {text.stuckStamp}
                </span>
                {onViewToday && (
                  <button type="button" onClick={onViewToday} className="inline-flex h-11 items-center px-2 text-subhead font-semibold text-primary underline underline-offset-4">
                    {text.open}
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                data-testid="food-wheel-stick"
                onClick={stickToday}
                disabled={busyKind !== null || shuffling}
                className="inline-flex h-12 w-full items-center justify-center rounded-full bg-primary px-6 text-headline text-primary-foreground transition-transform active:scale-[0.98] disabled:opacity-70"
              >
                {busyKind === 'stick' ? text.sticking : text.stick}
              </button>
            ))}

            {onEatToday && (planned ? (
              <p data-testid="food-wheel-added" className="text-footnote text-muted-foreground">{text.planned(clock)}</p>
            ) : (
              <button
                type="button"
                data-testid="food-wheel-eat"
                onClick={planToday}
                disabled={busyKind !== null || shuffling}
                className="inline-flex min-h-11 items-center justify-center self-start text-subhead text-muted-foreground underline underline-offset-4 disabled:opacity-60"
              >
                {text.plan} · {text.meal(landed.slot.kind)} {clock}
              </button>
            ))}
          </div>
        )}
      </div>

      <details className="w-full">
        <summary className="inline-flex min-h-11 cursor-pointer items-center font-handwriting text-subhead text-muted-foreground">{text.yours}</summary>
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
      </details>
    </div>
  );
}
