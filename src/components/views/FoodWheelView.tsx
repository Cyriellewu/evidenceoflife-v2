import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Plus, X } from 'lucide-react';
import { DishDoodle } from '@/components/doodles/DishDoodles';
import { hashSeed } from '@/components/doodles/SketchOutline';
import { useLanguage } from '@/hooks/useLanguage';
import { cn } from '@/lib/utils';
import {
  MAX_DISHES, addDish, labelPlacement, loadDishes, pickIndex, removeDish, saveDishes, targetRotation, type Dish,
} from '@/lib/foodWheel';

const SIZE = 320;
const C = SIZE / 2;
const R = 150;
const SPIN_MS = 2600;
const PAPER = 'hsl(40 45% 93%)';
const INK = 'hsl(24 32% 25%)';
const HUES = ['peach', 'sage', 'lavender', 'dusty', 'rose', 'cream'] as const;

const hueFor = (i: number, n: number) => {
  // Keep the last wedge from sharing a colour with the first when n % 6 === 1.
  if (i === n - 1 && n > 1 && i % HUES.length === 0) return HUES[3];
  return HUES[i % HUES.length];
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

function Sparkles({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 120 40" className={cn('h-8 w-24', className)} fill="none" stroke="hsl(var(--habit-hue-cream))" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 20 L14 8 M8 14 L20 14" />
      <path d="M60 30 L60 10 M50 20 L70 20 M53 13 L67 27 M67 13 L53 27" strokeWidth={1.6} />
      <path d="M104 22 L104 12 M99 17 L109 17" stroke="hsl(var(--habit-hue-rose))" />
    </svg>
  );
}

export interface FoodWheelViewProps {
  /** Injectable for tests; must return a value in [0, 1). */
  random?: () => number;
}

export function FoodWheelView({ random = Math.random }: FoodWheelViewProps = {}) {
  const { lang } = useLanguage();
  const zh = lang === 'zh';
  const [dishes, setDishes] = useState<Dish[]>(() => loadDishes());
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [animate, setAnimate] = useState(false);
  const [resultId, setResultId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const timer = useRef<number | undefined>();

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => { saveDishes(dishes); }, [dishes]);

  const n = dishes.length;
  const result = dishes.find((d) => d.id === resultId) ?? null;

  const changeList = (next: Dish[]) => {
    window.clearTimeout(timer.current);
    setDishes(next);
    setSpinning(false);
    setAnimate(false);
    setRotation(0);
    setResultId(null);
  };

  const spin = () => {
    if (spinning || n < 2) return;
    const idx = pickIndex(n, random);
    const winner = dishes[idx];
    const reduced = prefersReducedMotion();
    setResultId(null);
    if (reduced) {
      setAnimate(false);
      setRotation(targetRotation(rotation, idx, n, 0));
      setResultId(winner.id);
      return;
    }
    setAnimate(true);
    setSpinning(true);
    setRotation(targetRotation(rotation, idx, n, 5));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setSpinning(false);
      setResultId(winner.id);
    }, SPIN_MS + 100);
  };

  const onAdd = (e: FormEvent) => {
    e.preventDefault();
    const next = addDish(dishes, draft);
    if (next.length !== dishes.length) changeList(next);
    setDraft('');
  };

  const wedges = useMemo(() => dishes.map((d, i) => {
    const sweep = 360 / n;
    const centre = (i + 0.5) * sweep;
    const hue = hueFor(i, n);
    return { d, i, centre, hue, path: wedgePath(i, n, d.id) };
  }), [dishes, n]);

  const text = {
    title: zh ? '今天吃什么' : 'What to eat today',
    spin: zh ? '转一下' : 'Spin',
    spinning: zh ? '转啊转…' : 'Spinning…',
    again: zh ? '再转一次' : 'Spin again',
    tonight: zh ? '今天就吃' : 'Today we eat',
    addPh: zh ? '加一道菜' : 'Add a dish',
    add: zh ? '添加' : 'Add',
    yours: zh ? '菜单' : 'Your dishes',
    remove: (name: string) => (zh ? `移除 ${name}` : `Remove ${name}`),
    min: zh ? '至少留两道菜' : 'Keep at least two dishes',
    full: zh ? '菜单满了' : 'The wheel is full',
  };

  return (
    <div data-testid="food-wheel" className="mx-auto flex w-full max-w-[460px] flex-col items-center gap-5 px-4 pb-10 pt-4 md:pt-20">
      <h1 className="text-title1 text-foreground">{text.title}</h1>

      <div className="relative aspect-square w-full max-w-[360px]">
        <div
          data-testid="food-wheel-disc"
          className="absolute inset-0"
          style={{
            transform: `rotate(${rotation}deg)`,
            transition: animate ? `transform ${SPIN_MS}ms cubic-bezier(0.12, 0.7, 0.12, 1)` : 'none',
          }}
        >
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="h-full w-full" role="img" aria-label={text.title} strokeLinecap="round" strokeLinejoin="round">
            <circle cx={C} cy={C} r={R + 4} fill={PAPER} />
            {wedges.map(({ d, i, centre, hue, path }) => (
              <g key={d.id} data-testid="food-wedge">
                <path d={path} fill={`hsl(var(--habit-hue-${hue}) / 0.38)`} stroke={INK} strokeWidth={2.2} />
                <g transform={`translate(${C} ${C}) rotate(${centre - 90})`}>
                  {(() => {
                    const lp = labelPlacement(centre, 86);
                    return (
                      <g transform={`rotate(${lp.extraRotate})`}>
                        <text
                          x={lp.x}
                          y={4}
                          textAnchor={lp.anchor}
                          className="text-caption2"
                          fill={INK}
                          stroke="none"
                          style={{ fontWeight: 600 }}
                        >
                          {clip(label(d, zh, true))}
                        </text>
                      </g>
                    );
                  })()}
                  <g transform="translate(117 0) rotate(90) translate(-31 -31)">
                    <DishDoodle art={d.art} size={62} />
                  </g>
                </g>
              </g>
            ))}
            <path d={`M ${C - R - 5} ${C + 1} C ${C - R - 4} ${C - 90} ${C - 90} ${C - R - 4} ${C} ${C - R - 5} C ${C + 90} ${C - R - 3} ${C + R + 4} ${C - 90} ${C + R + 5} ${C - 1} C ${C + R + 3} ${C + 90} ${C + 90} ${C + R + 4} ${C + 1} ${C + R + 5} C ${C - 90} ${C + R + 3} ${C - R - 4} ${C + 90} ${C - R - 5} ${C + 1}`} fill="none" stroke={INK} strokeWidth={2.6} />
            <circle cx={C} cy={C} r={17} fill={PAPER} stroke={INK} strokeWidth={2.2} />
            <path d={`M ${C - 7} ${C + 2} C ${C - 4} ${C - 5} ${C + 4} ${C - 5} ${C + 7} ${C + 2} M ${C - 4} ${C + 6} L ${C + 4} ${C + 6}`} fill="none" stroke={INK} strokeWidth={1.8} />
          </svg>
        </div>
        {/* Pointer: a hand-drawn drop that sits on the rim and points at the wedge. */}
        <svg aria-hidden data-testid="food-wheel-pointer" viewBox="0 0 40 48" className="pointer-events-none absolute left-1/2 top-0 h-11 w-9 -translate-x-1/2 -translate-y-4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 45 C12 34 5 27 6 17 C7 8 14 3 20 3 C27 3 34 8 34 17 C35 27 28 34 20 45 Z" fill="hsl(var(--primary))" stroke={INK} strokeWidth={2.4} />
          <circle cx={20} cy={17} r={5.5} fill={PAPER} stroke={INK} strokeWidth={2} />
        </svg>
      </div>

      <button
        type="button"
        onClick={spin}
        disabled={spinning}
        className="inline-flex h-12 min-w-[160px] items-center justify-center rounded-full bg-primary px-8 text-headline text-primary-foreground transition-transform active:scale-95 disabled:opacity-70"
      >
        {spinning ? text.spinning : result ? text.again : text.spin}
      </button>

      <div aria-live="polite" className="min-h-[148px] w-full">
        {result && (
          <div data-testid="food-wheel-result" className="flex flex-col items-center gap-1 rounded-[20px] border border-border bg-card px-4 py-4 text-center">
            <span className="text-footnote text-muted-foreground">{text.tonight}</span>
            <Sparkles />
            <DishDoodle art={result.art} size={128} />
            <span data-testid="food-wheel-result-name" className="text-title2 text-foreground">{label(result, zh)}</span>
            {result.zh && result.name && (
              <span className="text-footnote text-muted-foreground">{zh ? result.name : result.zh}</span>
            )}
          </div>
        )}
      </div>

      <section className="w-full" aria-label={text.yours}>
        <form onSubmit={onAdd} className="flex gap-2">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={24}
            placeholder={n >= MAX_DISHES ? text.full : text.addPh}
            aria-label={text.addPh}
            disabled={n >= MAX_DISHES}
            className="h-11 min-w-0 flex-1 rounded-full border border-input bg-background px-4 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <button
            type="submit"
            disabled={!draft.trim() || n >= MAX_DISHES}
            className="inline-flex h-11 min-w-[88px] items-center justify-center gap-1 rounded-full border border-border bg-card px-4 text-footnote text-foreground disabled:opacity-50"
          >
            <Plus size={16} aria-hidden />
            {text.add}
          </button>
        </form>
        <ul className="mt-3 flex flex-wrap gap-2">
          {dishes.map((d) => (
            <li key={d.id} className="flex items-center rounded-full border border-border bg-card pl-3 text-footnote text-foreground">
              <span>{label(d, zh)}</span>
              <button
                type="button"
                onClick={() => changeList(removeDish(dishes, d.id))}
                disabled={n <= 2}
                title={n <= 2 ? text.min : text.remove(label(d, zh))}
                aria-label={text.remove(label(d, zh))}
                className="flex h-11 w-11 items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-40"
              >
                <X size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
