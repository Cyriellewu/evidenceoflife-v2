import { addDays, format, parseISO } from 'date-fns';
import {
  DEFAULT_PLAN_MINUTES,
  MAX_DONE_MINUTES,
  MIN_DONE_MINUTES,
  localTimeToMs,
  segmentForHour,
  type SmartInputResult,
} from '@/lib/assistantActions';

/**
 * Deterministic "speak your plan" parser (zh + en). Turns one dictated
 * transcript into reviewable items shaped like the `smart-input` result so the
 * existing review sheet and `mapAssistantItem` write path are reused:
 *
 * - type 'recap' = already done (relative past "two hours ago / 两小时前",
 *   "just / 刚才", a past verb, or a spoken clock time with a done marker)
 * - type 'plan'  = to-do, with start_time / duration_minutes / time_segment
 *   when said (a sensible default duration once it has a start time)
 * - type 'due'   = "tomorrow / 明天 ..." (todos live on the selected day, so a
 *   later day can only be a due item)
 *
 * No network and no model: a heuristic parser, so odd phrasing will be wrong
 * sometimes. Everything it produces is shown for review before anything is
 * written.
 */

type Seg = 'morning' | 'afternoon' | 'evening';

export const DEFAULT_DONE_MINUTES = 30;
/** Where an item with only a spoken period ("this evening") is placed. */
const SEG_START_MIN: Record<Seg, number> = { morning: 9 * 60, afternoon: 14 * 60, evening: 19 * 60 };

// ------------------------------------------------------------------ numbers

const ZH_DIGIT: Record<string, number> = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

/** "三" "十五" "二十五" "一百二十" "2.5" -> number; NaN when not a number. */
export function zhNum(s: string): number {
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  let total = 0;
  let cur = 0;
  for (const ch of s) {
    if (ch in ZH_DIGIT) cur = ZH_DIGIT[ch];
    else if (ch === '十') { total += (cur || 1) * 10; cur = 0; }
    else if (ch === '百') { total += (cur || 1) * 100; cur = 0; }
    else return NaN;
  }
  return total + cur;
}

const EN_SMALL: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const EN_TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

/** "two" "forty-five" "1.5" "an" "a couple of" -> number; NaN when not one. */
export function enNum(raw: string): number {
  const s = raw.toLowerCase().trim().replace(/-/g, ' ').replace(/\s+/g, ' ');
  if (/^\d/.test(s)) return Number(s);
  if (s === 'a' || s === 'an') return 1;
  if (s.startsWith('a couple')) return 2;
  let total = 0;
  for (const p of s.split(' ')) {
    if (p in EN_TENS) total += EN_TENS[p];
    else if (p in EN_SMALL) total += EN_SMALL[p];
    else return NaN;
  }
  return total;
}

const EN_SMALL_SRC = 'nineteen|eighteen|seventeen|sixteen|fifteen|fourteen|thirteen|twelve|eleven|zero|ten|one|two|three|four|five|six|seven|eight|nine';
const EN_NUM = `\\d+(?:\\.\\d+)?|a\\s+couple(?:\\s+of)?|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[\\s-](?:one|two|three|four|five|six|seven|eight|nine))?|${EN_SMALL_SRC}|an?`;
const ZH_NUM = '\\d+(?:\\.\\d+)?|[零〇一二两三四五六七八九十百]+';
const CLK_WORD = 'twelve|eleven|ten|nine|eight|seven|six|five|four|three|two|one';

// ---------------------------------------------------------------- durations

interface Hit { index: number; length: number }
interface DurHit extends Hit { minutes: number }

const EN_PRE = '(?:\\b(?:for|about|around|roughly|approximately|approx)\\s+|~\\s*)?';
const ZH_PRE = '(?:用了|花了|花费了?|耗时|持续了?|大概|大约|差不多|将近|总共|约|花|用|共)?';

const DUR_RES: Array<{ re: RegExp; minutes: (m: RegExpExecArray) => number }> = [
  { re: new RegExp(`${EN_PRE}\\ban?\\s+hour\\s+and\\s+a\\s+half\\b`, 'gi'), minutes: () => 90 },
  { re: new RegExp(`${EN_PRE}\\bhalf(?:\\s+an?)?[\\s-]+hour\\b`, 'gi'), minutes: () => 30 },
  {
    re: new RegExp(`${EN_PRE}\\b(${EN_NUM})\\s*(?:hours?|hrs?|h)\\b(?:\\s*(?:and\\s+)?(?:(${EN_NUM})\\s*(?:minutes?|mins?|m)\\b|(?:a\\s+)?(half)\\b))?`, 'gi'),
    minutes: m => enNum(m[1]) * 60 + (m[2] ? enNum(m[2]) : m[3] ? 30 : 0),
  },
  { re: new RegExp(`${EN_PRE}\\b(\\d+)h(\\d{1,2})\\b`, 'gi'), minutes: m => Number(m[1]) * 60 + Number(m[2]) },
  { re: new RegExp(`${EN_PRE}\\b(${EN_NUM})\\s*(?:minutes?|mins?)\\b`, 'gi'), minutes: m => enNum(m[1]) },
  { re: new RegExp(`${ZH_PRE}(${ZH_NUM})\\s*个半\\s*(?:小时|钟头)`, 'g'), minutes: m => zhNum(m[1]) * 60 + 30 },
  { re: new RegExp(`${ZH_PRE}半\\s*个?\\s*(?:小时|钟头)`, 'g'), minutes: () => 30 },
  {
    re: new RegExp(`${ZH_PRE}(${ZH_NUM})\\s*个?\\s*(?:小时|钟头)(?:\\s*零?\\s*(${ZH_NUM})\\s*分钟?|\\s*(半))?`, 'g'),
    minutes: m => zhNum(m[1]) * 60 + (m[2] ? zhNum(m[2]) : m[3] ? 30 : 0),
  },
  { re: new RegExp(`${ZH_PRE}(${ZH_NUM})\\s*分钟`, 'g'), minutes: m => zhNum(m[1]) },
  { re: new RegExp(`${ZH_PRE}一刻钟`, 'g'), minutes: () => 15 },
];

function scanDuration(s: string): DurHit | null {
  let best: DurHit | null = null;
  for (const { re, minutes } of DUR_RES) {
    re.lastIndex = 0;
    for (const m of s.matchAll(re)) {
      const mins = minutes(m);
      if (!Number.isFinite(mins) || mins <= 0) continue;
      const hit = { index: m.index ?? 0, length: m[0].length, minutes: mins };
      if (!best || hit.index < best.index || (hit.index === best.index && hit.length > best.length)) best = hit;
      break;
    }
  }
  return best;
}

// ------------------------------------------------------------------- clocks

type Meridiem = 'am' | 'pm' | 'noon' | 'night' | 'dawn' | '24' | null;
interface ClockHit extends Hit { h: number; m: number; mer: Meridiem }

const EN_AT = '(?:\\b(?:at|around|by|from|until|till)\\s+|@\\s*)?';
const ZH_PERIOD = '(凌晨|清晨|早晨|早上|上午|中午|午后|下午|傍晚|晚上|夜里|夜间|半夜|今早|今晨|今晚)';
const ZH_HOUR = '(\\d{1,2}|[零〇一二两三四五六七八九十]{1,3})';

function zhMer(p: string | undefined): Meridiem {
  if (!p) return null;
  if (p === '凌晨') return 'dawn';
  if (/^(清晨|早晨|早上|上午|今早|今晨)$/.test(p)) return 'am';
  if (p === '中午') return 'noon';
  if (/^(午后|下午|傍晚)$/.test(p)) return 'pm';
  return 'night';
}

function wordOrNum(s: string): number {
  return /^\d/.test(s) ? Number(s) : EN_SMALL[s.toLowerCase()];
}

function scanClock(s: string): ClockHit | null {
  const hits: ClockHit[] = [];
  const push = (m: RegExpMatchArray, h: number, mi: number, mer: Meridiem) => {
    if (!Number.isFinite(h) || !Number.isFinite(mi) || h < 0 || h > 23 || mi < 0 || mi > 59) return;
    hits.push({ index: m.index ?? 0, length: m[0].length, h, m: mi, mer });
  };

  for (const m of s.matchAll(new RegExp(`${EN_AT}\\b(1[0-2]|0?[1-9]|${CLK_WORD})(?::([0-5]\\d))?\\s*(am|pm)(?![a-z])`, 'gi'))) {
    const h = wordOrNum(m[1]);
    if (h < 1 || h > 12) continue;
    push(m, h, m[2] ? Number(m[2]) : 0, m[3].toLowerCase() === 'am' ? 'am' : 'pm');
  }
  for (const m of s.matchAll(new RegExp(`${EN_AT}\\b(2[0-3]|[01]?\\d):([0-5]\\d)\\b`, 'gi'))) {
    const typed = m[1];
    const h = Number(typed);
    push(m, h, Number(m[2]), h >= 13 || (typed.length === 2 && typed.startsWith('0')) ? '24' : null);
  }
  for (const m of s.matchAll(new RegExp(`\\b(1[0-2]|0?[1-9]|${CLK_WORD})\\s*o['’]?clock\\b`, 'gi'))) push(m, wordOrNum(m[1]), 0, null);
  for (const m of s.matchAll(new RegExp(`\\bat\\s+(2[0-3]|1\\d|0?\\d|${CLK_WORD})\\b(?![:.]\\d)(?!\\s*(?:hours?|hrs?|minutes?|mins?|%|st\\b|nd\\b|rd\\b|th\\b|people|times|items))`, 'gi'))) {
    const h = wordOrNum(m[1]);
    push(m, h, 0, h >= 13 || h === 0 ? '24' : null);
  }
  for (const m of s.matchAll(/\b(?:noon|midday)\b/gi)) push(m, 12, 0, '24');

  for (const m of s.matchAll(new RegExp(`${ZH_PERIOD}?\\s*(\\d{1,2})[:：]([0-5]\\d)`, 'g'))) {
    const h = Number(m[2]);
    push(m, h, Number(m[3]), h >= 13 ? '24' : zhMer(m[1]));
  }
  for (const m of s.matchAll(new RegExp(`${ZH_PERIOD}?\\s*${ZH_HOUR}\\s*(点钟?)(?!点)(?:\\s*(半|整|一刻|三刻|(\\d{1,2})(?![个次人\\d])\\s*分?|([零〇一二三四五六七八九十]{1,3})\\s*分(?!钟)))?`, 'g'))) {
    const h = zhNum(m[2]);
    const tail = m[4];
    let mi = 0;
    if (tail === '半') mi = 30;
    else if (tail === '一刻') mi = 15;
    else if (tail === '三刻') mi = 45;
    else if (m[5]) mi = Number(m[5]);
    else if (m[6]) mi = zhNum(m[6]);
    // A bare "一点" is almost always "a little", not 1 o'clock.
    if (h === 1 && !m[1] && !m[3].includes('钟') && !tail) continue;
    push(m, h, mi, h >= 13 ? '24' : zhMer(m[1]));
  }

  let best: ClockHit | null = null;
  for (const h of hits) {
    if (!best || h.index < best.index || (h.index === best.index && h.length > best.length)) best = h;
  }
  return best;
}

/** Wall-clock minutes since midnight for a spoken clock, resolving "at 3" by context. */
function resolveClock(c: ClockHit, mode: 'plan' | 'done', nowMin: number | null): number {
  const { h, m, mer } = c;
  let hour: number;
  switch (mer) {
    case 'am': hour = h % 12; break;
    case 'pm': hour = h < 12 ? h + 12 : h; break;
    case 'noon': hour = h <= 4 ? h + 12 : h; break;
    case 'night': hour = h === 12 ? 0 : h < 12 ? h + 12 : h; break;
    case 'dawn': hour = h === 12 ? 0 : h; break;
    case '24': hour = h; break;
    default: {
      if (h === 0 || h === 12 || h > 12) { hour = h; break; }
      const cands = [h, h + 12].map(x => x * 60 + m);
      if (nowMin == null) { hour = h <= 6 ? h + 12 : h; break; }
      const pick = mode === 'done'
        ? [...cands].reverse().find(x => x <= nowMin) ?? cands[0]
        : cands.find(x => x >= nowMin) ?? cands[1];
      return pick;
    }
  }
  return hour * 60 + m;
}

// ------------------------------------------------------------------ drafting

interface Draft {
  raw: string;
  title: string;
  done: boolean;
  tomorrow: boolean;
  /** said "today" explicitly: stops a "tomorrow" carrying over */
  today: boolean;
  seg?: Seg;
  clock?: ClockHit;
  dur?: number;
  relPast?: number;
  relFuture?: number;
}

const pad = (n: number) => String(n).padStart(2, '0');
const hhmm = (min: number) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;

/** Remove s[index, index+length) and the connector word ("at", "在") right before it. */
function cut(s: string, index: number, length: number): string {
  const before = s.slice(0, index).replace(/(?:在|于|约|大概|大约|\b(?:at|on|in|from|by|around|about|until|till))\s*$/i, '');
  return `${before} ${s.slice(index + length)}`;
}

function cutRe(s: string, re: RegExp): { s: string; m: RegExpExecArray | null } {
  const m = re.exec(s);
  return m ? { s: cut(s, m.index, m[0].length), m } : { s, m: null };
}

const EN_PAST_VERB = /^(?:i\s+)?(?:wrote|did|had|made|went|ran|worked|studied|cooked|cleaned|called|met|walked|exercised|practiced|practised|reviewed|fixed|shipped|sent|paid|bought|ate|slept|trained|watched|played|finished|completed|attended|drove|cycled|swam|biked|hiked|visited|talked|chatted|wrapped|submitted|filed|booked|painted|built|designed|drafted|edited|replied|answered|learned|learnt|took|got|saw|spent)\b/i;
const EN_FUTURE_CUE = /\b(?:will|going to|gonna|need to|have to|has to|should|must|remind|later)\b/i;

function parsePart(raw: string): Draft {
  const d: Draft = { raw, title: '', done: false, tomorrow: false, today: false };
  let s = raw.replace(/\b([ap])\.m\.?/gi, '$1m').replace(/\s+/g, ' ').trim();

  // Day words
  let r = cutRe(s, /明早/); if (r.m) { d.tomorrow = true; d.seg = 'morning'; s = r.s; }
  r = cutRe(s, /明晚/); if (r.m) { d.tomorrow = true; d.seg = 'evening'; s = r.s; }
  r = cutRe(s, /明天|明日/); if (r.m) { d.tomorrow = true; s = r.s; }
  r = cutRe(s, /\btomorrow(?:\s+(morning|afternoon|evening|night))?\b/i);
  if (r.m) {
    d.tomorrow = true;
    const w = r.m[1]?.toLowerCase();
    if (w) d.seg = w === 'night' ? 'evening' : (w as Seg);
    s = r.s;
  }
  r = cutRe(s, /今天|今日|今儿|\btoday\b/i); if (r.m) { d.today = true; s = r.s; }

  // Durations, relative past ("2 hours ago"), relative future ("in 2 hours")
  for (let guard = 0; guard < 4; guard++) {
    const hit = scanDuration(s);
    if (!hit) break;
    let start = hit.index;
    let end = hit.index + hit.length;
    const after = s.slice(end);
    const before = s.slice(0, start);
    const pastM = /^\s*(?:ago\b|之前|以前|前)/i.exec(after);
    const futM = /^\s*(?:之后|以后|后|from now\b|later\b)/i.exec(after);
    const inM = /\bin\s*$/i.exec(before);
    if (pastM) { if (d.relPast == null) d.relPast = hit.minutes; end += pastM[0].length; }
    else if (futM || inM) {
      if (d.relFuture == null) d.relFuture = hit.minutes;
      if (futM) end += futM[0].length;
      if (inM && !futM) start = inM.index;
    } else if (d.dur == null) d.dur = hit.minutes;
    // "写了两小时报告": the 了 right before a duration marks it done
    if (/了\s*$/.test(s.slice(0, start)) && !pastM && !futM && !inM) { d.done = true; s = `${s.slice(0, start).replace(/了\s*$/, '')} ${s.slice(end)}`; }
    else s = `${s.slice(0, start)} ${s.slice(end)}`;
  }
  if (d.relPast != null) d.done = true;

  // Clock time
  const clock = scanClock(s);
  if (clock) { d.clock = clock; s = cut(s, clock.index, clock.length); }

  // Period words
  for (let guard = 0; guard < 3; guard++) {
    const en = /\btonight\b|\bthis\s+(morning|afternoon|evening)\b|\bin\s+the\s+(morning|afternoon|evening)\b/i.exec(s);
    if (en) {
      const w = (en[1] || en[2] || 'evening').toLowerCase() as Seg;
      d.seg ??= w;
      s = `${s.slice(0, en.index)} ${s.slice(en.index + en[0].length)}`;
      continue;
    }
    const zh = /今早|今晨|今晚|早上|早晨|清晨|凌晨|上午|中午|午后|下午|傍晚|晚上|晚间|夜里|夜间|半夜/.exec(s);
    if (zh) {
      const w = zh[0];
      d.seg ??= /^(今早|今晨|早上|早晨|清晨|凌晨|上午)$/.test(w) ? 'morning' : /^(中午|午后|下午)$/.test(w) ? 'afternoon' : 'evening';
      s = cut(s, zh.index, zh[0].length);
      continue;
    }
    break;
  }
  if (!d.seg) {
    const bare = /\b(morning|afternoon|evening)\b/i.exec(s);
    if (bare) d.seg = bare[1].toLowerCase() as Seg;
  }

  // Done markers
  const stripped = s;
  s = s.replace(/刚才|刚刚|刚(?=\S)|已经|早就/g, () => { d.done = true; return ' '; });
  s = s.replace(/\bjust\s+now\b|\bjust\b|\balready\b|\bearlier\b|\bdone(?:\s+with)?\b/gi, () => { d.done = true; return ' '; });
  if (/(?:完|好|掉|搞定|完成)了/.test(stripped)) d.done = true;
  // Perfective 了 after a verb ("买了鱼油") reads as done unless the sentence looks ahead.
  if (/[\u4e00-\u9fff](?<![为除不到])了(?!解)/.test(stripped) && !/要|将|准备|打算|想|计划|待会|等会|等下|一会/.test(stripped)) d.done = true;
  if (/\bi(?:'ve| have)\b/i.test(stripped) || (EN_PAST_VERB.test(stripped.trim()) && !EN_FUTURE_CUE.test(stripped))) d.done = true;

  d.title = cleanTitle(s, d.done);
  return d;
}

function cleanTitle(input: string, done: boolean): string {
  let s = input.replace(/\s+/g, ' ');
  s = s.replace(/([一-鿿])\s+(?=[一-鿿])/g, '$1');
  const lead = /^(?:\s|[,，.。;；:：、-])*(?:(?:and then|and also|and|then|also|so|ok|okay|um|uh|please|remind me to|remember to|don't forget to|dont forget to|i need to|i have to|i want to|i'?ll|i will|i'?m going to|i'?m gonna|i am going to|gonna|going to|need to|have to|i'?ve|i have|i|we|at|on|in|for|to|from|by|around|about|until|till)\s+|然后|还有|另外|接着|以及|我想要|我要|我想|我得|我需要|需要|记得|提醒我|请|要|得|的|了)/i;
  for (let i = 0; i < 8 && lead.test(s); i++) s = s.replace(lead, '');
  // Strip dangling connectors one at a time, only ever looking at the last
  // few characters; a single nested-quantifier regex here backtracked
  // exponentially on long "\t at \t at" input.
  const TAIL_PUNCT = ',，.。;；:：、- \t\n\r';
  const tailWord = /\s(?:at|on|in|for|from|by|around|about|until|till|and|then|to)$/i;
  let end = s.length;
  for (;;) {
    while (end > 0 && (TAIL_PUNCT.includes(s[end - 1]) || /\s/.test(s[end - 1]))) end--;
    const m = tailWord.exec(s.slice(Math.max(0, end - 8), end));
    if (!m) break;
    end -= m[0].length;
  }
  s = s.slice(0, end);
  if (done) s = s.replace(/(?<![为除不到])了(?!解)/, '').replace(/了$/, '');
  return s.replace(/^[\s,，.。;；:：、-]+|[\s,，.。;；:：、-]+$/g, '').trim();
}

// ---------------------------------------------------------------- splitting

const SPLIT = /[，,;；。！？!?、\n]+|\.(?=\s|$)|\s+(?:and then|and also|after that|afterwards|then)\s+|然后|接着|再然后|还有|另外|以及/i;

function merge(into: Draft, from: Draft): void {
  into.done ||= from.done;
  into.tomorrow ||= from.tomorrow;
  into.today ||= from.today;
  into.seg ??= from.seg;
  into.clock ??= from.clock;
  into.dur ??= from.dur;
  into.relPast ??= from.relPast;
  into.relFuture ??= from.relFuture;
}

function draftsFrom(text: string): Draft[] {
  const parts = text.split(SPLIT).map(p => p.trim()).filter(p => p && /[\p{L}\p{N}]/u.test(p));
  const drafts = parts.slice(0, 30).map(parsePart);
  const out: Draft[] = [];
  for (let i = 0; i < drafts.length; i++) {
    const d = drafts[i];
    if (d.title) { out.push(d); continue; }
    // Only a time / "done" with no task: it belongs to the next item, else the previous one.
    const next = drafts[i + 1];
    if (next && next.title && !next.clock && next.relPast == null && next.relFuture == null) merge(next, d);
    else if (out.length) merge(out[out.length - 1], d);
    else if (next && next.title) merge(next, d);
  }
  // "明天上午去健身，下午准备面试，晚上吃饭": a clause that only names a time of
  // day ("下午…") stays on the day said before it. A clause with no time cue
  // ("…，买鱼油") is not carried, and "today" resets it.
  let carryTomorrow = false;
  for (const d of out) {
    if (d.tomorrow) carryTomorrow = true;
    else if (d.today || d.done) carryTomorrow = false;
    else if (carryTomorrow && (d.seg || d.clock)) d.tomorrow = true;
  }
  return out;
}

// --------------------------------------------------------------- resolution

export interface VoicePlanOptions {
  now: Date | number;
  /** yyyy-MM-dd the items will be created on (the day the sheet shows). */
  selectedDate: string;
}

export function parseVoicePlan(text: string, opts: VoicePlanOptions): SmartInputResult[] {
  const nowMs = typeof opts.now === 'number' ? opts.now : opts.now.getTime();
  const now = new Date(nowMs);
  const today = format(now, 'yyyy-MM-dd');
  const isToday = opts.selectedDate === today;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const nowForClock = isToday ? nowMin : null;
  const cursor: Partial<Record<Seg, number>> = {};
  const place = (startMin: number, dur: number) => {
    const key = segmentForHour(Math.floor(startMin / 60)) as Seg;
    cursor[key] = Math.max(cursor[key] ?? 0, startMin + dur);
  };

  const results: SmartInputResult[] = [];
  for (const d of draftsFrom(text)) {
    const base = { title: d.title, tags: [] as string[] };

    if (d.tomorrow) {
      const day = format(addDays(parseISO(opts.selectedDate), 1), 'yyyy-MM-dd');
      const startMin = d.clock ? resolveClock(d.clock, 'plan', null) : null;
      const dueMin = startMin ?? SEG_START_MIN[d.seg ?? 'morning'];
      const item: SmartInputResult = {
        ...base, type: 'due',
        time_segment: d.seg ?? (startMin != null ? segmentForHour(Math.floor(startMin / 60)) : 'anytime'),
        due_date: `${day}T${hhmm(dueMin)}`,
      };
      if (startMin != null) item.start_time = hhmm(startMin);
      results.push(item);
      continue;
    }

    if (d.done) {
      let dur = d.dur ?? DEFAULT_DONE_MINUTES;
      if (d.dur == null && d.relPast != null) dur = Math.min(dur, d.relPast);
      dur = Math.min(MAX_DONE_MINUTES, Math.max(MIN_DONE_MINUTES, Math.round(dur)));
      let startMin: number | null = null;
      if (d.relPast != null) {
        if (isToday) {
          const startAbs = new Date(nowMs - d.relPast * 60_000);
          startMin = format(startAbs, 'yyyy-MM-dd') === today ? startAbs.getHours() * 60 + startAbs.getMinutes() : 0;
        }
      } else if (d.clock) {
        startMin = resolveClock(d.clock, 'done', nowForClock);
      } else if (isToday) {
        const seg = d.seg ? SEG_START_MIN[d.seg] : null;
        if (seg != null && seg + dur <= nowMin) startMin = seg;
        else if (nowMin - dur >= 0) startMin = nowMin - dur;
      } else if (d.seg) {
        startMin = SEG_START_MIN[d.seg];
      }
      if (startMin != null && isToday) {
        // the block must end by now, or it cannot be logged as done
        const avail = nowMin - startMin;
        if (avail < 0) { /* said a time later than now: keep, the write is refused with a message */ }
        else if (dur > avail) {
          if (avail >= MIN_DONE_MINUTES) dur = avail;
          else if (nowMin >= MIN_DONE_MINUTES) startMin = nowMin - dur < 0 ? 0 : nowMin - dur;
          else startMin = null;
        }
      }
      const item: SmartInputResult = {
        ...base, type: 'recap',
        time_segment: startMin != null ? segmentForHour(Math.floor(startMin / 60)) : d.seg ?? 'anytime',
        duration_minutes: dur,
      };
      if (startMin != null) item.start_time = hhmm(startMin);
      results.push(item);
      continue;
    }

    // plan
    let startMin: number | null = null;
    let seg: string = d.seg ?? 'anytime';
    if (d.relFuture != null && isToday) {
      const startAbs = new Date(nowMs + d.relFuture * 60_000);
      if (format(startAbs, 'yyyy-MM-dd') === today) startMin = startAbs.getHours() * 60 + startAbs.getMinutes();
    } else if (d.clock) {
      startMin = resolveClock(d.clock, 'plan', nowForClock);
    }
    const dur = d.dur != null ? Math.max(1, Math.round(d.dur)) : DEFAULT_PLAN_MINUTES;
    if (startMin != null) {
      place(startMin, dur);
      seg = segmentForHour(Math.floor(startMin / 60));
    } else if (d.seg) {
      let cand = SEG_START_MIN[d.seg];
      if (isToday && segmentForHour(Math.floor(nowMin / 60)) === d.seg && cand < nowMin) cand = Math.ceil(nowMin / 15) * 15;
      cand = Math.max(cand, cursor[d.seg] ?? 0);
      if (cand + dur <= 24 * 60) { startMin = cand; place(cand, dur); }
    }
    const item: SmartInputResult = { ...base, type: 'plan', time_segment: seg };
    if (startMin != null) { item.start_time = hhmm(startMin); item.duration_minutes = dur; }
    else if (d.dur != null) item.duration_minutes = Math.round(d.dur);
    results.push(item);
  }
  return results;
}

// ------------------------------------------------------------ sheet helpers

/** True when the local parse found something the model would not add (times, durations, several items, done). */
export function planHasSignal(items: SmartInputResult[]): boolean {
  return items.length > 1 || items.some(i => i.type !== 'plan' || !!i.start_time || !!i.duration_minutes || (!!i.time_segment && i.time_segment !== 'anytime'));
}

const QUESTION_OR_EDIT = /[?？]|\b(?:what|when|how|why|which|who|where|show|list|move|reschedule|change|rename|delete|remove|cancel|update|edit)\b|改[到成为]|改一下|换成|换到|推迟|提前到|取消|删除|删掉|多少|几点|什么|怎么|吗$/i;

/** Questions and edits to an earlier item belong to smart-input, not to the plan parser. */
export function looksLikeQuestionOrEdit(text: string): boolean {
  return QUESTION_OR_EDIT.test(text);
}

/** Set the duration from the review sheet; an end time would now disagree, so drop it. */
export function withDuration(r: SmartInputResult, minutes: number | undefined): SmartInputResult {
  const next = { ...r, end_time: undefined };
  if (minutes == null || !Number.isFinite(minutes) || minutes <= 0) delete next.duration_minutes;
  else next.duration_minutes = Math.round(minutes);
  return next;
}

/** Set the end time from the review sheet and keep the duration consistent with it. */
export function withEnd(r: SmartInputResult, end: string | undefined): SmartInputResult {
  const next: SmartInputResult = { ...r, end_time: end || undefined };
  const s = localTimeToMs('2000-01-01', r.start_time);
  const e = localTimeToMs('2000-01-01', end);
  if (s != null && e != null && e > s) next.duration_minutes = Math.round((e - s) / 60_000);
  return next;
}
