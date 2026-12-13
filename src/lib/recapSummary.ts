import { autoClassifyTag } from '@/lib/autoTag';

/** Minimal shapes so the summary never needs more than the Recap already has. */
export interface RecapSummaryMoment {
  text?: string;
  tags?: string[];
  photos?: string[];
  isSpecial?: boolean;
  location?: { name: string } | null;
  createdAt: string;
  timer_started_at?: string | null;
}
export interface RecapSummaryTodo {
  title: string;
  tags?: string[];
  is_completed: boolean;
  created_at: string;
  timer_started_at?: string | null;
  photos?: string[];
  location_name?: string | null;
}

export const RECAP_SUMMARY_MAX = 80;

type Period = 'morning' | 'afternoon' | 'evening' | 'night';

const PERIOD_EN: Record<Period, string> = { morning: 'morning', afternoon: 'afternoon', evening: 'evening', night: 'night' };
const PERIOD_ZH: Record<Period, string> = { morning: '上午', afternoon: '下午', evening: '晚上', night: '夜里' };
const CATEGORY_ZH: Record<string, string> = {
  work: '工作', study: '学习', admin: '事务', life: '生活', health: '健康',
  event: '活动', social: '社交', finance: '财务', travel: '出行', shopping: '购物',
};

function periodOf(iso: string): Period | null {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return null;
  const h = d.getHours();
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  if (h >= 17 && h < 21) return 'evening';
  return 'night';
}

function topKey(counts: Map<string, number>, min = 1): string | null {
  let best: string | null = null;
  let bestN = 0;
  for (const [k, n] of counts) {
    if (n > bestN) { best = k; bestN = n; }
  }
  return best && bestN >= min ? best : null;
}

function bump(map: Map<string, number>, key: string | null | undefined) {
  if (key) map.set(key, (map.get(key) ?? 0) + 1);
}

function clamp(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

/**
 * One short natural sentence describing the day, built only from data the
 * Recap already holds. Returns null for an empty day.
 */
export function buildRecapSummary({ moments, todos, lang }: {
  moments: RecapSummaryMoment[];
  todos: RecapSummaryTodo[];
  lang: string;
}): string | null {
  const done = todos.filter(t => t.is_completed);
  if (moments.length === 0 && done.length === 0) return null;
  const zh = lang === 'zh';

  const periods = new Map<string, number>();
  const categories = new Map<string, number>();
  const places = new Map<string, number>();
  let special: string | null = null;
  const photos = new Set<string>();

  for (const m of moments) {
    bump(periods, periodOf(m.timer_started_at || m.createdAt));
    const title = (m.text || '').split('\n')[0];
    bump(categories, m.tags?.[0]?.toLowerCase() || autoClassifyTag(title) || null);
    const name = m.location?.name?.trim();
    if (name) {
      bump(places, name);
      if (m.isSpecial && !special) special = name;
    }
    m.photos?.forEach(p => photos.add(p));
  }
  for (const t of done) {
    bump(periods, periodOf(t.timer_started_at || t.created_at));
    bump(categories, t.tags?.[0]?.toLowerCase() || autoClassifyTag(t.title) || null);
    const name = t.location_name?.trim();
    if (name) bump(places, name);
    t.photos?.forEach(p => photos.add(p));
  }

  const period = topKey(periods) as Period | null;
  const category = topKey(categories, 2);
  const place = special ?? topKey(places);
  const photoCount = photos.size;

  const build = (placeName: string | null): string => {
    const parts: string[] = [];
    if (zh) {
      const when = period ? PERIOD_ZH[period] : '';
      if (category) parts.push(`${when}以${CATEGORY_ZH[category] ?? category}为主`);
      else if (when) parts.push(`${when}比较活跃`);
      if (done.length > 0) parts.push(`完成 ${done.length} 件事`);
      if (placeName) parts.push(`去了 ${placeName}`);
      if (photoCount >= 3) parts.push(`${photoCount} 张照片`);
      return `${parts.join('，')}。`;
    }
    if (category && period) parts.push(`A ${category}-heavy ${PERIOD_EN[period]}`);
    else if (period) parts.push(`Mostly ${PERIOD_EN[period]}`);
    if (done.length > 0) parts.push(`${done.length} ${done.length === 1 ? 'task' : 'tasks'} done`);
    if (placeName) parts.push(`out at ${placeName}`);
    if (photoCount >= 3) parts.push(`${photoCount} photos`);
    const sentence = parts.join(', ');
    return sentence ? `${sentence}.` : '';
  };

  let out = build(place);
  if (!out) return null;
  if (out.length > RECAP_SUMMARY_MAX && place) {
    const overflow = out.length - RECAP_SUMMARY_MAX;
    const shortPlace = clamp(place, Math.max(6, place.length - overflow));
    out = build(shortPlace);
  }
  return clamp(out, RECAP_SUMMARY_MAX);
}
