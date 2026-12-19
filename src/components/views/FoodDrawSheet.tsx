import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { X } from 'lucide-react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { hashSeed } from '@/components/doodles/SketchOutline';
import { DoodleCheckbox } from '@/components/DoodleCircle';
import { useLanguage } from '@/hooks/useLanguage';
import { useIsMobile } from '@/hooks/use-mobile';
import { Button } from '@/components/ui/button';
import { RecapSticker } from '@/components/views/today/RecapSticker';
import { Dialog, DialogOverlay, DialogPortal, DialogTitle } from '@/components/ui/dialog';
import { Drawer, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { prefersReducedMotion } from '@/lib/reducedMotion';
import { swipeHaptic } from '@/lib/haptics';
import {
  MAX_DISHES, addDish, loadDishes, nextMealSlot, pickIndex, removeDish, renameDish, saveDishes, slotClock, stickDraft,
  type Dish, type MealSlot,
} from '@/lib/foodWheel';

// "What to eat" is a small card you open from the Recap and draw lots in (抽签):
// shake the stick cup and the pick comes out as a small sticky note with the dish's
// sticker and its name written on it, with "Draw again" and "Stick on today" under it. No
// heading and no close cross: the dialog is named for screen readers, and a tap
// outside, Esc or (on a phone) a swipe down closes it. The cup stands for the
// whole list (edited behind a quiet foot link). Stick the dish on today and the
// card closes onto the Recap, where it has landed.

/** The cup rattles three times, then the note comes out. Matches `.food-cup-rattle` in index.css. */
const RATTLE_MS = 600;

/** A small hand-placed tilt, from the dish id. */
const slipTilt = (id: string) => ((hashSeed(`food:${id}`) % 7) - 3);

const label = (dish: Dish, zh: boolean) => (zh && dish.zh ? dish.zh : dish.name);

/** A strip of washi tape in the accent colour. */
const Tape = ({ className = '' }: { className?: string }) => (
  <span aria-hidden data-testid="food-tape" className={`pointer-events-none absolute h-4 w-11 bg-primary/30 ${className}`} style={{ clipPath: 'polygon(0 8%, 6% 0, 12% 10%, 100% 0, 100% 100%, 94% 90%, 88% 100%, 0 92%)' }} />
);

/**
 * The stick cup: a hand-inked bamboo cup with five sticks. Strokes wobble through
 * a small turbulence filter so no line is quite straight.
 */
function StickCup({ className }: { className?: string }) {
  const uid = useId().replace(/:/g, '');
  const sticks = [
    { x: 54, y: 20, r: -11, h: 74 },
    { x: 71, y: 12, r: -4, h: 82 },
    { x: 88, y: 16, r: 3, h: 78 },
    { x: 104, y: 10, r: 9, h: 84 },
    { x: 118, y: 24, r: 14, h: 70 },
  ];
  return (
    <svg data-testid="food-cup" aria-hidden viewBox="0 0 170 190" className={className} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      <defs>
        <filter id={`${uid}-wobble`} x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="3.2" />
        </filter>
      </defs>
      <g filter={`url(#${uid}-wobble)`}>
        {sticks.map((s, i) => (
          <g key={i} data-stick={i} style={{ transformBox: 'fill-box' }}>
            <g transform={`rotate(${s.r} ${s.x} 100)`}>
              <rect x={s.x - 5} y={s.y} width="10" height={s.h} rx="2" fill="hsl(var(--foreground) / 0.16)" stroke="currentColor" strokeOpacity="0.8" />
              {/* a dab of the accent on the tip, like a painted number */}
              <path d={`M${s.x - 4} ${s.y + 6} C${s.x - 1} ${s.y + 8} ${s.x + 2} ${s.y + 5} ${s.x + 4} ${s.y + 7}`} stroke="hsl(var(--primary))" strokeWidth="3.4" />
              <path d={`M${s.x - 2} ${s.y + 22} L${s.x + 2} ${s.y + 22} M${s.x - 2} ${s.y + 30} L${s.x + 2.5} ${s.y + 29.5}`} strokeWidth="1.3" strokeOpacity="0.55" />
            </g>
          </g>
        ))}
        {/* back rim, behind the sticks' lower ends */}
        <path d="M40 98 C60 90 112 89 132 97" strokeOpacity="0.8" />
        {/* the cup */}
        <path d="M38 97 C36 120 38 150 44 170 C60 178 112 179 127 170 C134 150 135 120 133 97 C112 106 62 106 38 97 Z" fill="hsl(var(--toolbar-background))" />
        <path d="M38 97 C36 120 38 150 44 170 C60 178 112 179 127 170 C134 150 135 120 133 97 C112 106 62 106 38 97 Z" fill="hsl(var(--primary) / 0.14)" strokeOpacity="0.85" />
        {/* bamboo bands and a few grain strokes */}
        <path d="M37 122 C62 129 110 128 134 121" strokeOpacity="0.7" />
        <path d="M40 150 C64 157 108 156 131 149" strokeOpacity="0.7" />
        <path d="M70 108 L69 116 M100 108 L101 117 M62 135 L61 143 M108 134 L109 142 M82 160 L81 167" strokeWidth="1.4" strokeOpacity="0.4" />
        {/* the little knot of string round the neck */}
        <path d="M44 124 C42 130 47 134 50 130 M50 130 C54 136 60 132 57 127" strokeWidth="1.6" strokeOpacity="0.6" />
      </g>
    </svg>
  );
}

export interface FoodDrawSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Injectable for tests; must return a value in [0, 1). */
  random?: () => number;
  /** Sticks the dish on today's page: a moment titled with the dish, tagged `meal` and `dish:<art>`. Resolves false when nothing was added. */
  onStickToday?: (draft: ReturnType<typeof stickDraft>) => Promise<unknown>;
  /** Adds the dish to Today as a planned meal (the app's own todo path). Resolves false when nothing was added. */
  onEatToday?: (title: string, slot: MealSlot) => Promise<boolean>;
}

export function FoodDrawSheet({ open, onOpenChange, ...rest }: FoodDrawSheetProps) {
  const { lang } = useLanguage();
  const isMobile = useIsMobile();
  const title = lang === 'zh' ? '今天吃什么' : 'What to eat today';
  const body = <FoodDrawBody title={title} onClose={() => onOpenChange(false)} Title={isMobile ? DrawerTitle : DialogTitle} {...rest} />;

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange} shouldScaleBackground={false}>
        <DrawerContent
          data-testid="food-draw-card"
          aria-label={title}
          className="z-[200] max-h-[85dvh] rounded-t-[22px] border-border/60 bg-[hsl(var(--toolbar-background))] pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          overlayClassName="z-[190] bg-black/50"
        >
          {body}
        </DrawerContent>
      </Drawer>
    );
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogOverlay data-testid="food-draw-backdrop" className="z-[190] bg-black/50 backdrop-blur-none" />
        <DialogPrimitive.Content
          data-testid="food-draw-card"
          aria-label={title}
          aria-describedby={undefined}
          className="fixed left-1/2 top-1/2 z-[200] flex max-h-[85dvh] w-[min(440px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl border border-border/60 bg-[hsl(var(--toolbar-background))] outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0"
        >
          {body}
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}

type Phase = 'idle' | 'rattle' | 'done';

function FoodDrawBody({ title, onClose, Title, random = Math.random, onStickToday, onEatToday }: Omit<FoodDrawSheetProps, 'open' | 'onOpenChange'> & {
  title: string;
  onClose: () => void;
  Title: typeof DialogTitle | typeof DrawerTitle;
}) {
  const { lang } = useLanguage();
  const zh = lang === 'zh';
  const [dishes, setDishes] = useState<Dish[]>(() => loadDishes());
  const [out, setOut] = useState<ReadonlySet<string>>(new Set());
  const [phase, setPhase] = useState<Phase>('idle');
  const [mode, setMode] = useState<'draw' | 'edit'>('draw');
  const [landed, setLanded] = useState<{ id: string; slot: MealSlot; n: number } | null>(null);
  const [stuckN, setStuckN] = useState<number | null>(null);
  const [plannedKey, setPlannedKey] = useState<string | null>(null);
  const [busyKind, setBusyKind] = useState<'stick' | 'plan' | null>(null);
  const [draft, setDraft] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const timer = useRef<number | undefined>();
  const spins = useRef(0);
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
  const rattling = phase === 'rattle';

  const reset = () => {
    window.clearTimeout(timer.current);
    setPhase('idle');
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
    reset();
    setOut((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (dishes.length - prev.size > 2) next.add(id);
      return next;
    });
  };

  const land = (winner: Dish) => {
    spins.current += 1;
    setLanded({ id: winner.id, slot: nextMealSlot(new Date()), n: spins.current });
    setPhase('done');
  };

  const draw = () => {
    if (rattling || !canPick) return;
    // The stick you "pick" does not matter: the list is drawn at random.
    const winner = candidates[pickIndex(candidates.length, random)];
    setLanded(null);
    setStuckN(null);
    setPlannedKey(null);
    if (prefersReducedMotion()) {
      land(winner);
      return;
    }
    swipeHaptic();
    setPhase('rattle');
    timer.current = window.setTimeout(() => land(winner), RATTLE_MS);
  };

  const text = {
    cup: zh ? '抽一支' : 'Draw a stick',
    again: zh ? '再抽一次' : 'Draw again',
    drawing: zh ? '摇着呢…' : 'Shaking…',
    few: zh ? '至少留两道菜' : 'Leave at least two dishes in',
    out: (name: string) => (zh ? `${name}，先放一边` : `${name}, left out`),
    in: (name: string) => (zh ? `${name}，在候选里` : `${name}, in the draw`),
    stick: zh ? '贴到今天' : 'Stick on today',
    sticking: zh ? '正在贴…' : 'Sticking…',
    stuckStamp: zh ? '已贴到今天' : 'Stuck on today',
    toastStuck: zh ? '已贴到今天' : 'Stuck on today',
    plan: zh ? '或者排进今天的时间表' : 'Or plan it on today’s timeline',
    meal: (k: MealSlot['kind']) => (k === 'lunch' ? (zh ? '午饭' : 'Lunch') : (zh ? '晚饭' : 'Dinner')),
    planned: (clock: string) => (zh ? `已排进今天 ${clock}` : `Planned for ${clock}`),
    toastPlanned: (name: string, clock: string) => (zh ? `${name} 已加入今天 ${clock}` : `${name} is on Today at ${clock}`),
    toastFailed: zh ? '没能贴上，再试一次' : 'Could not add it. Try again.',
    addPh: zh ? '加一道菜' : 'Add a dish',
    add: zh ? '添加' : 'Add',
    edit: zh ? '改菜单' : 'Edit dishes',
    done: zh ? '完成' : 'Done',
    editHint: zh ? '勾选的菜会进签筒。' : 'Ticked dishes go in the cup.',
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

  const stickToday = () => {
    if (!onStickToday || !result || !landed || stuck) return;
    const { n: pickN } = landed;
    return run(
      'stick',
      async () => (await onStickToday(stickDraft(label(result, zh), result.art))) !== false,
      () => { stuckDone.current.add(pickN); setStuckN(pickN); },
      // The app jumps to the new sticker on today's Recap; the card closes onto it.
      () => { toast.success(text.toastStuck); onClose(); },
    );
  };

  const planToday = () => {
    if (!onEatToday || !result || !landed || !plannedId || planned) return;
    const name = label(result, zh);
    const { slot } = landed;
    const key = plannedId;
    return run(
      'plan',
      () => onEatToday(name, slot),
      () => { plannedDone.current.add(key); setPlannedKey(key); },
      () => toast.success(text.toastPlanned(name, slotClock(slot.startMin))),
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
  const editing = mode === 'edit';
  const showNote = !!result && !!landed && phase === 'done';

  return (
    <div data-testid="food-wheel" className="flex min-h-0 flex-1 flex-col">
      {/* The name is for screen readers; nothing big is written across the top of the card. */}
      <Title className="sr-only">{title}</Title>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-2 pt-4">
        {editing ? (
          <div data-testid="food-edit">
            <p className="text-footnote text-muted-foreground">{text.editHint}</p>
            <ul className="mt-1">
              {dishes.map((d) => {
                const off = out.has(d.id);
                const name = label(d, zh);
                return (
                  <li key={d.id} className="flex items-center border-b border-foreground/10 text-subhead text-foreground">
                    <button
                      type="button"
                      data-testid="food-dish"
                      aria-pressed={!off}
                      aria-label={off ? text.out(name) : text.in(name)}
                      onClick={() => toggle(d.id)}
                      className="flex h-11 w-11 flex-shrink-0 items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                    >
                      <DoodleCheckbox checked={!off} size={20} />
                    </button>
                    {editingId === d.id ? (
                      <form
                        className="flex min-h-11 min-w-0 flex-1 items-center"
                        onSubmit={(e) => { e.preventDefault(); commitRename(d, (e.currentTarget.elements.namedItem('rename') as HTMLInputElement).value); }}
                      >
                        <input
                          name="rename"
                          autoFocus
                          defaultValue={name}
                          maxLength={24}
                          aria-label={text.rename(name)}
                          onBlur={(e) => commitRename(d, e.currentTarget.value)}
                          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setEditingId(null); } }}
                          className="h-9 min-w-0 flex-1 border-b border-foreground/40 bg-transparent text-base text-foreground focus-visible:outline-none"
                        />
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setEditingId(d.id)}
                        aria-label={text.rename(name)}
                        className={`flex min-h-11 min-w-0 flex-1 items-center text-left font-handwriting ${off ? 'text-muted-foreground line-through' : ''}`}
                      >
                        <span className="truncate">{name}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => changeList(removeDish(dishes, d.id))}
                      disabled={n <= 2}
                      title={n <= 2 ? text.min : text.remove(name)}
                      aria-label={text.remove(name)}
                      className="flex h-11 w-11 flex-shrink-0 items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-40"
                    >
                      <X size={14} aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
            {!canPick && <p className="mt-2 text-footnote text-muted-foreground">{text.few}</p>}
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
          </div>
        ) : (
          <div className="flex flex-col items-center">
            {!showNote && (
              // Before the first draw (and while it shakes) the cup is the one button.
              <button
                type="button"
                data-testid="food-cup-button"
                onClick={draw}
                disabled={rattling || !canPick}
                className="group flex min-h-11 flex-col items-center rounded-2xl px-6 pb-1 pt-1 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 disabled:cursor-default"
              >
                <span className={`block origin-bottom ${rattling ? 'food-cup-rattle' : 'transition-transform group-active:scale-95'}`}>
                  <StickCup className="h-32 w-auto" />
                </span>
                <span className="mt-1 font-handwriting text-headline">{rattling ? text.drawing : text.cup}</span>
              </button>
            )}
            {!canPick && <p className="text-footnote text-muted-foreground">{text.few}</p>}

            <div aria-live="polite" className="min-h-[1px] w-full">
              {showNote && result && landed && (
                <div data-testid="food-wheel-result" className="flex flex-col items-center gap-5 pt-3">
                  {/* A small sticky note, taped on, with the dish's die-cut sticker (the one the Recap shows once stuck) and its name. */}
                  <div
                    key={landed.n}
                    data-testid="food-wheel-result-sticker"
                    className="food-stick note-tone note-cream relative min-w-[9rem] max-w-[15rem] rounded-md bg-[color:var(--note-surface)] px-6 pb-5 pt-7 text-center text-[color:var(--note-ink)] shadow-sm ring-1 ring-foreground/10"
                    style={{ ['--food-tilt' as string]: `${slipTilt(result.id)}deg` }}
                  >
                    <Tape className="-top-2 left-1/2 -translate-x-1/2 rotate-3" />
                    <RecapSticker kind={`dish-${result.art}`} color="hsl(var(--primary))" seed={result.id} size={88} className="mx-auto mb-1" />
                    <p data-testid="food-wheel-result-name" className="break-words font-handwriting text-title2 leading-snug">{label(result, zh)}</p>
                  </div>

                  <div data-testid="food-wheel-actions" className="flex flex-wrap items-center justify-center gap-3">
                    <Button type="button" variant="outline" onClick={draw} disabled={rattling || !canPick || busyKind !== null}>
                      {text.again}
                    </Button>
                    {onStickToday && (stuck ? (
                      <span data-testid="food-wheel-stuck" className="inline-block -rotate-2 rounded-sm border-2 border-primary/70 px-3 py-1 font-handwriting text-headline text-primary motion-reduce:rotate-0">
                        {text.stuckStamp}
                      </span>
                    ) : (
                      <Button
                        type="button"
                        data-testid="food-wheel-stick"
                        onClick={stickToday}
                        disabled={busyKind !== null || rattling}
                      >
                        {busyKind === 'stick' ? text.sticking : text.stick}
                      </Button>
                    ))}
                  </div>

                  {onEatToday && (planned ? (
                    <p data-testid="food-wheel-added" className="text-footnote text-muted-foreground">{text.planned(clock)}</p>
                  ) : (
                    <button
                      type="button"
                      data-testid="food-wheel-eat"
                      onClick={planToday}
                      disabled={busyKind !== null || rattling}
                      className="inline-flex min-h-11 items-center justify-center text-footnote text-muted-foreground underline underline-offset-4 disabled:opacity-60"
                    >
                      {text.plan} · {text.meal(landed.slot.kind)} {clock}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-shrink-0 justify-center px-5 pb-1">
        <button
          type="button"
          onClick={() => { setEditingId(null); setMode(editing ? 'draw' : 'edit'); }}
          className="inline-flex min-h-11 items-center px-3 font-handwriting text-subhead text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          {editing ? text.done : text.edit}
        </button>
      </div>
    </div>
  );
}
