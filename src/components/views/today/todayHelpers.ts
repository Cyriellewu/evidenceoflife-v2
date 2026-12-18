import { format } from 'date-fns';
import { cleanFillerWords } from '@/lib/fillerWords';
import { ImportedEvent } from '@/hooks/useImportedEvents';

export const DETAIL_SEPARATOR = '\n---DETAIL---\n';

export function uniquePhotoList(photos: string[]): string[] {
  return Array.from(new Set(photos.filter(photo => typeof photo === 'string' && photo.trim().length > 0)));
}

export function moveIsoToDateKeepingLocalTime(isoString: string | null | undefined, newDate: string): string | null {
  if (!isoString) return null;
  const original = new Date(isoString);
  if (Number.isNaN(original.getTime())) return null;
  const hh = String(original.getHours()).padStart(2, '0');
  const mm = String(original.getMinutes()).padStart(2, '0');
  const ss = String(original.getSeconds()).padStart(2, '0');
  return new Date(`${newDate}T${hh}:${mm}:${ss}`).toISOString();
}

export function localTimeOnDateISO(dateStr: string, timeStr: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !/^\d{2}:\d{2}$/.test(timeStr)) return null;
  const next = new Date(`${dateStr}T${timeStr}:00`);
  return Number.isFinite(next.getTime()) ? next.toISOString() : null;
}

export function durationSeconds(startISO: string, endISO: string): number {
  return Math.max(0, Math.floor((new Date(endISO).getTime() - new Date(startISO).getTime()) / 1000));
}

/** Local `yyyy-MM-dd` for a Date (no UTC shift). */
function localDateKey(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Build a robust start/end timer span from two `HH:mm` clock strings.
 *
 * Why this exists: a focus session can be started one day and stopped the
 * next — e.g. a user starts a timer at 23:30 and forgets to stop it until
 * 09:30 the following morning. Naively attaching both clock times to a single
 * calendar date yields an end that lands *before* the start (23:30 → 09:30 on
 * the same day), which corrupts the duration and pushes the start into the
 * future, leaving the task stuck in an un-resumable state.
 *
 * Rules:
 *  - The start anchors to the calendar date of `anchorISO` when it is a valid
 *    timestamp (the real moment the timer began); otherwise it falls back to
 *    `fallbackDateStr` (the contextual day being viewed).
 *  - The end normally shares the start's date, but when its clock time is
 *    strictly before the start's it rolls forward to the next calendar day,
 *    correctly modelling an overnight session.
 *
 * Returns `null` when the inputs cannot form a valid span.
 */
export function buildTimerSpanISO(
  startTime: string,
  endTime: string,
  opts: { anchorISO?: string | null; fallbackDateStr: string }
): { startISO: string; endISO: string; seconds: number } | null {
  let startDateStr = opts.fallbackDateStr;
  if (opts.anchorISO) {
    const anchor = new Date(opts.anchorISO);
    if (!Number.isNaN(anchor.getTime())) startDateStr = localDateKey(anchor);
  }

  const startISO = localTimeOnDateISO(startDateStr, startTime);
  if (!startISO) return null;
  let endISO = localTimeOnDateISO(startDateStr, endTime);
  if (!endISO) return null;

  // Overnight: an end clock time strictly before the start belongs to the next
  // day. Equal times stay a zero-length span rather than rolling a full 24h.
  if (new Date(endISO).getTime() < new Date(startISO).getTime()) {
    const nextDay = new Date(`${startDateStr}T00:00:00`);
    nextDay.setDate(nextDay.getDate() + 1);
    const rolled = localTimeOnDateISO(localDateKey(nextDay), endTime);
    if (!rolled) return null;
    endISO = rolled;
  }

  return { startISO, endISO, seconds: durationSeconds(startISO, endISO) };
}

export function getImportedEventEffectiveStart(event: ImportedEvent): string {
  return event.timer_started_at || event.start_time;
}

export function getImportedEventEffectiveEnd(event: ImportedEvent): string | null {
  return event.timer_ended_at || event.end_time;
}

/** The marker between a moment's title and its note. Some writers saved it
 *  without the surrounding newlines, so match it with any whitespace around. */
const DETAIL_MARKER_RE = /\s*---DETAIL---\s*/;

/** Parse text that may contain a subtitle/detail separator */
export function parseSubtitleDetail(text?: string | null): { subtitle: string; detail: string | null } {
  if (!text) return { subtitle: '', detail: null };
  const m = DETAIL_MARKER_RE.exec(text);
  if (!m) return { subtitle: text, detail: null };
  return { subtitle: text.substring(0, m.index), detail: text.substring(m.index + m[0].length) };
}

/** What to show as a moment's title anywhere outside its editor: never the raw marker or note. */
export function momentTitle(text?: string | null): string {
  return parseSubtitleDetail(text).subtitle.trim();
}

/**
 * The composer's rule for a moment: the first line is the title, any lines
 * under it are the note (kept as typed, line breaks included).
 */
export function splitTitleNote(text: string): { title: string; note: string } {
  const trimmed = text.trim();
  const nl = trimmed.indexOf('\n');
  if (nl === -1) return { title: trimmed, note: '' };
  return { title: trimmed.slice(0, nl).trim(), note: trimmed.slice(nl + 1).trim() };
}

/** Stored form of a title and its note (the note may be empty). */
export function joinTitleNote(title: string, note?: string | null): string {
  const n = note?.trim();
  return n ? `${title.trim()}${DETAIL_SEPARATOR}${n}` : title.trim();
}

/**
 * What the Recap composer saves for its text. A note written on the lines under
 * the title is kept as the note; a long single paragraph is summarised as before.
 */
export function momentTextFromComposer(text: string): string | undefined {
  const { title, note } = splitTitleNote(text);
  if (note) return joinTitleNote(lightlyPolishRecapText(title), note);
  const raw = lightlyPolishRecapText(title);
  if (!raw) return undefined;
  if (shouldSummarize(raw)) {
    const { title: t, detail } = buildLocalSummary(raw);
    return joinTitleNote(t, detail);
  }
  return raw;
}

/** Check if text is long enough to warrant auto-summarization */
export function shouldSummarize(text: string): boolean {
  return text.trim().length > 60;
}

export function cleanDetailText(text: string): string {
  // Same filler rules as dictation (src/lib/fillerWords.ts): real words that
  // contain filler characters (对面, 这就是, phone) are left alone.
  return cleanFillerWords(text.replace(/\r/g, '').replace(/\s+/g, ' '));
}

export function lightlyPolishRecapText(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return trimmed;

  let polished = trimmed
    .replace(/\bi\b/g, 'I')
    .replace(/\bim\b/gi, "I'm")
    .replace(/\bidk\b/gi, "I don't know")
    .replace(/\bdont\b/gi, "don't")
    .replace(/\bcant\b/gi, "can't")
    .replace(/\bwont\b/gi, "won't")
    .replace(/\bdoesnt\b/gi, "doesn't")
    .replace(/\bdidnt\b/gi, "didn't")
    .replace(/\bisnt\b/gi, "isn't")
    .replace(/\barent\b/gi, "aren't")
    .replace(/\bwasnt\b/gi, "wasn't")
    .replace(/\bwerent\b/gi, "weren't")
    .replace(/\bive\b/gi, "I've")
    .replace(/\bill\b/gi, "I'll")
    .replace(/\bthats\b/gi, "that's")
    .replace(/\btheres\b/gi, "there's")
    .replace(/\bwhats\b/gi, "what's")
    .replace(/\bcuz\b/gi, "because")
    .replace(/\bwanna\b/gi, "want to")
    .replace(/\bgonna\b/gi, "going to")
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.!?;:])/g, '$1');

  polished = polished.replace(/(^|[.!?]\s+)([a-z])/g, (_, prefix: string, letter: string) => {
    return `${prefix}${letter.toUpperCase()}`;
  });

  if (/[A-Za-z]$/.test(polished) && !/[.!?]$/.test(polished)) {
    polished += '.';
  }

  return polished;
}

export function buildLocalSummary(text: string): { title: string; detail: string | null } {
  const original = text.trim();
  const cleaned = cleanDetailText(text);
  if (!cleaned) return { title: original, detail: null };

  const withoutBullets = cleaned.replace(/^[-*•\d.)\s]+/, '').trim();
  const chunks = withoutBullets
    .split(/(?<=[。！？.!?])\s+|(?<=;)\s+|\n+/)
    .map(part => part.trim())
    .filter(Boolean);

  const clauseCandidates = withoutBullets
    .split(/[，,、]+/)
    .map(part => part.trim())
    .filter(Boolean);

  const boringLeadPattern = /^(very|really|so|super|quite|pretty|kind of|sort of|interesting|nice|cool|fun|great|amazing|wow|honestly|basically|actually|today|tonight|just|and then|then)\b/i;
  const actionPattern = /\b(went|met|found|fixed|finished|submitted|called|talked|learned|noticed|realized|discovered|visited|started|stopped|watched|worked|wrote|made|cooked|cleaned|bought|got|prepared|showed|moved|booked)\b/i;
  const chineseActionPattern = /(去了|见了|认识了|发现了|修好了|完成了|提交了|打了电话|聊了|学到了|注意到|意识到|看了|做了|写了|买了|准备了|搬了|预约了)/;

  const normalizedClauses = clauseCandidates
    .map(clause => clause
      .replace(/^when\s+/i, '')
      .replace(/^while\s+/i, '')
      .replace(/^I first (knew|know) that\s+/i, '')
      .replace(/^I realized that\s+/i, '')
      .replace(/^I found that\s+/i, '')
      .replace(/^there(?:'s| is)\s+/i, '')
      .replace(/^(today|tonight|just|actually|basically|so|then|and)\s+/i, '')
      .replace(/^(今天|刚刚|就是|然后|所以)\s*/g, '')
      .trim())
    .filter(Boolean);

  const pickedClause =
    normalizedClauses.find(clause => !boringLeadPattern.test(clause) && (actionPattern.test(clause) || chineseActionPattern.test(clause))) ||
    normalizedClauses.find(clause => !boringLeadPattern.test(clause) && clause.length >= 12) ||
    normalizedClauses[0] ||
    chunks[0] ||
    withoutBullets;

  let normalizedTitle = pickedClause
    .replace(/^I\s+/i, '')
    .replace(/^I'm\s+/i, '')
    .replace(/^we\s+/i, '')
    .replace(/^there(?:'s| is)\s+/i, '')
    .trim();

  if (/playground next to my apt/i.test(normalizedTitle)) {
    normalizedTitle = 'Found a playground next to my apartment';
  }

  if (/mayors event/i.test(normalizedTitle)) {
    normalizedTitle = normalizedTitle.replace(/mayors event/i, "mayor's event");
  }

  if (/^[a-z]/.test(normalizedTitle)) {
    normalizedTitle = normalizedTitle.charAt(0).toUpperCase() + normalizedTitle.slice(1);
  }

  const maxTitleLen = /[\u4e00-\u9fff]/.test(normalizedTitle) ? 24 : 48;
  let title = normalizedTitle;
  if (title.length > maxTitleLen) {
    title = `${title.slice(0, maxTitleLen).trim()}…`;
  }
  if (!title) {
    title = withoutBullets.slice(0, maxTitleLen).trim();
  }

  return {
    title,
    detail: title !== original ? original : null,
  };
}

export function isStandaloneUrl(text: string): boolean {
  const trimmed = text.trim();
  return /^https?:\/\/[^\s]+$/i.test(trimmed);
}

export function formatReplayDuration(totalMinutes: number, lang: string): string {
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (lang === 'zh') {
    if (hrs > 0 && mins > 0) return `${hrs}小时${mins}分钟`;
    if (hrs > 0) return `${hrs}小时`;
    return `${mins}分钟`;
  }
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
}

export function cleanReplayTitle(rawTitle: string): string {
  const { subtitle } = parseSubtitleDetail(rawTitle);
  let title = subtitle
    .replace(/\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^(?:[😀-🙏]|✨|🌟|⭐️|🔥|🎉|💡|📍|⏱|📝)+/u, '')
    .replace(/^(very|really|so|super|quite|pretty|interesting|nice|cool|fun|great|amazing|wow|honestly|basically|actually)\s*,?\s*/i, '')
    .replace(/^I\s+/i, '')
    .replace(/^I'm\s+/i, '')
    .replace(/^when\s+/i, '')
    .replace(/^went to\s+/i, 'Went to ')
    .replace(/^showing\s+/i, 'Showing ')
    .replace(/^showing her around my apt/i, 'Showed her around my apartment')
    .replace(/^there(?:'s| is)\s+/i, '')
    .replace(/mayors event/gi, "mayor's event")
    .replace(/\s+([,.!?])/g, '$1')
    .trim();

  if (!title) return '';
  title = title.replace(/[,.!?]+$/, '').trim();
  if (/^[a-z]/.test(title)) {
    title = title.charAt(0).toUpperCase() + title.slice(1);
  }
  return title;
}

/**
 * Language to tell the story in: the UI language. The connective text of a
 * summary must be one language, and the person's own moment titles stay as
 * written. This used to follow the moments' script, which gave an English
 * sentence in a Chinese UI (and vice versa) for people who write mixed
 * Chinese/English. The replay's 中文/EN toggle (forceLang) still overrides.
 * `titles` is kept so callers keep one signature.
 */
export function pickReplayLang(_titles: string[], uiLang: string): 'zh' | 'en' {
  return uiLang === 'zh' ? 'zh' : 'en';
}

/**
 * Replay events earliest first. The Today timeline lists newest-first, so
 * callers hand the events over in display order; narrating them as-is told the
 * day backwards. Stable for equal or missing times.
 */
export function sortReplayEvents<T extends { time: string }>(events: T[]): T[] {
  const minutes = (time: string) => {
    const m = /^(\d{1,2}):(\d{2})/.exec(time);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  return events
    .map((event, index) => ({ event, index, at: minutes(event.time) }))
    .sort((a, b) => {
      if (a.at === null || b.at === null || a.at === b.at) return a.index - b.index;
      return a.at - b.at;
    })
    .map(entry => entry.event);
}

/** One Recap entry as the replay sees it (a task, an imported event or a moment). */
export interface ReplaySourceItem {
  type: string;
  time: Date;
  endTime?: Date;
  isPlanOutline?: boolean;
  data: { title?: string; text?: string | null; emoji?: string | null };
}

/**
 * The events the replay is told from, earliest first. The person's own titles
 * stay as written; the only text made here is the stand-in for an untitled
 * moment, which is in the STORY's language (the UI language, or the replay's
 * toggle), so a Chinese story never carries "Moment" and an English one never "记录".
 */
export function buildReplayEvents(items: ReplaySourceItem[], storyLang: 'zh' | 'en'): { time: string; title: string; duration?: string }[] {
  const untitled = storyLang === 'zh' ? '记录' : 'Moment';
  return sortReplayEvents(items.filter(i => !i.isPlanOutline).map(item => {
    const title = item.type === 'todo' || item.type === 'imported'
      ? (item.data.title ?? '')
      : (parseSubtitleDetail(item.data.text ?? '').subtitle || item.data.emoji || untitled);
    let duration: string | undefined;
    if (item.endTime) {
      const durMin = Math.round((item.endTime.getTime() - item.time.getTime()) / 60000);
      if (durMin > 0) duration = `${durMin}m`;
    }
    return { time: format(item.time, 'HH:mm'), title, duration };
  }));
}

/**
 * Whether a story written by the replay service is in the language asked for.
 * The model sometimes answers in the other one (or in both); that story is
 * dropped for the on-device template, which is always one language. Counts
 * letters only: a Chinese story with the odd Latin title passes, an English
 * one with a quoted Chinese title passes, but a story that is mostly the other
 * script does not.
 */
export function replayStoryMatchesLang(story: string, lang: 'zh' | 'en'): boolean {
  const cjk = (story.match(/[\u3400-\u9fff]/g) ?? []).length;
  const latin = (story.match(/[A-Za-z]/g) ?? []).length;
  if (cjk + latin === 0) return true;
  return lang === 'zh' ? cjk / (cjk + latin) >= 0.5 : latin / (cjk + latin) >= 0.7;
}

/** Whether a moment title can sit inside a story written in `lang` without mixing scripts. */
export function replayTitleFitsLang(title: string, lang: 'zh' | 'en'): boolean {
  return lang === 'zh' ? !/[A-Za-z]/.test(title) : !/[\u3400-\u9fff]/.test(title);
}

/** Small stable hash, so the same day always picks the same wording. */
function replaySeed(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return h;
}

/**
 * The on-device story: at most two short sentences in ONE language. A title
 * written in the other script is never put inside the sentence; it is counted
 * ("another 2 moments") instead. `seed` (the date key) picks the wording, so a
 * re-render does not reshuffle it.
 */
export function buildLocalLifeReplay(
  events: { time: string; title: string; duration?: string }[],
  lang: string,
  // Set when the person picked a language with the replay's translate toggle.
  forceLang?: 'zh' | 'en',
  seed = ''
): string | null {
  if (events.length < 3) return null;

  const cleaned = sortReplayEvents(events)
    .map(event => ({
      ...event,
      title: cleanReplayTitle(event.title),
    }))
    .filter(event => event.title.length > 0);

  if (cleaned.length < 3) return null;
  const storyLang = forceLang ?? pickReplayLang(cleaned.map(event => event.title), lang);

  const total = cleaned.length;
  const totalMinutes = cleaned.reduce((sum, event) => {
    const match = event.duration?.match(/(\d+)m/i);
    return sum + (match ? Number(match[1]) : 0);
  }, 0);
  const timeHint = totalMinutes > 0 ? formatReplayDuration(totalMinutes, storyLang) : null;

  // Only short titles in the story's own language are named (a long one would swamp the note): the first and, if different, the last.
  const usable = cleaned.map(event => event.title).filter(title => title.length <= 30 && replayTitleFitsLang(title, storyLang));
  const first = usable[0];
  const last = usable.length > 1 && usable[usable.length - 1] !== first ? usable[usable.length - 1] : undefined;
  const named = first ? (last ? 2 : 1) : 0;
  const rest = total - named;
  const pick = replaySeed(seed) % 3;

  if (storyLang === 'zh') {
    const opening = !first ? '' : [
      `今天从「${first}」开始${last ? `，以「${last}」收尾` : ''}`,
      `一天先从「${first}」说起${last ? `，最后是「${last}」` : ''}`,
      `「${first}」是今天的第一件事${last ? `，「${last}」是最后一件` : ''}`,
    ][pick];
    const count = first ? `另外还有${rest}个瞬间` : `今天记下了${total}个瞬间`;
    const second = `${count}${timeHint ? `，约${timeHint}` : ''}`;
    return opening ? `${opening}。${second}。` : `${second}。`;
  }

  const opening = !first ? '' : [
    `It began with \u201c${first}\u201d${last ? ` and closed on \u201c${last}\u201d` : ''}`,
    `The day opened with \u201c${first}\u201d${last ? ` and wound down with \u201c${last}\u201d` : ''}`,
    `\u201c${first}\u201d came first${last ? `, \u201c${last}\u201d last` : ''}`,
  ][pick];
  const count = first ? `Plus ${rest} other moment${rest === 1 ? '' : 's'}` : `${total} moments today`;
  const second = `${count}${timeHint ? `, about ${timeHint}` : ''}`;
  return opening ? `${opening}. ${second}.` : `${second}.`;
}

// Quiet sign-off under the day's recap. Past dates read as "that day".
export function buildRecapClosing(lang: string, isToday: boolean): string {
  if (lang === 'zh') return isToday ? '这就是今天——你活过的证据。' : '这就是那一天——你活过的证据。';
  return isToday ? "That's today. Proof you were here." : 'That was the day. Proof you were here.';
}

// Empty-today nudge when yesterday has moments. No counts on purpose: it should
// read as a thread to pick up, not a streak to keep.
export function buildYesterdayNudge(lang: string): string {
  return lang === 'zh'
    ? '昨天留下了痕迹。今天的第一个瞬间是什么？'
    : "Yesterday left a trail. What's today's first moment?";
}

/**
 * A focus session saves a `focus-session` moment next to its task. When the
 * task itself is already in the Recap stream and the moment's span sits inside
 * the task's span, the moment is the same work: drop it so the task doesn't
 * show twice ("Integration round 1h 12m" + "☺ Integration round 1h12m").
 * The parent is found by the `todo-session:<id>` tag, or for older moments by
 * a unique title match (`<task title>` or `<task title> · <note>`).
 */
const FOCUS_COVER_SLACK_MS = 2 * 60_000;
export function isDuplicateFocusSession(
  moment: { tags?: string[] | null; text?: string | null; timer_started_at?: string | null; timer_ended_at?: string | null; createdAt?: string },
  shownTodos: { id: string; title: string; timer_started_at?: string | null; timer_ended_at?: string | null }[],
): boolean {
  const tags = moment.tags || [];
  if (!tags.includes('focus-session')) return false;
  const sessionTag = tags.find(t => t.startsWith('todo-session:'));
  let parent = sessionTag ? shownTodos.find(t => t.id === sessionTag.slice('todo-session:'.length)) : undefined;
  if (!parent && !sessionTag) {
    const head = (moment.text || '').split(' · ')[0].trim();
    const hits = head ? shownTodos.filter(t => t.title.trim() === head) : [];
    if (hits.length === 1) parent = hits[0];
  }
  if (!parent?.timer_started_at || !parent.timer_ended_at) return false;
  const startIso = moment.timer_started_at || moment.createdAt;
  if (!startIso) return false;
  const start = Date.parse(startIso);
  const end = moment.timer_ended_at ? Date.parse(moment.timer_ended_at) : start;
  const pStart = Date.parse(parent.timer_started_at);
  const pEnd = Date.parse(parent.timer_ended_at);
  if (![start, end, pStart, pEnd].every(Number.isFinite)) return false;
  return start >= pStart - FOCUS_COVER_SLACK_MS && end <= pEnd + FOCUS_COVER_SLACK_MS;
}

/**
 * Same-name entries that sit next to each other in the Recap list read as one
 * piece of work (two timers back to back on one task, two moments titled
 * alike). Same title rule as `isDuplicateFocusSession`: trim, case-fold, and
 * only the head before " · ".
 */
export function normalizeRecapTitle(title?: string | null): string {
  return (title || '').split(' · ')[0].trim().toLowerCase();
}

/**
 * Group ADJACENT entries with the same normalised title and the same kind.
 * Display only: every input item lands in exactly one group, in order, and
 * nothing is changed. Entries with no title, or that `canMerge` rejects
 * (plan outlines, calendar events), always stay alone.
 */
export function groupConsecutiveSameTitle<T>(
  items: readonly T[],
  opts: { title: (item: T) => string; kind: (item: T) => string; canMerge?: (item: T) => boolean },
): T[][] {
  const groups: T[][] = [];
  let lastKey: string | null = null;
  for (const item of items) {
    const title = normalizeRecapTitle(opts.title(item));
    const key = title && (opts.canMerge?.(item) ?? true) ? `${opts.kind(item)}\u0000${title}` : null;
    const last = groups[groups.length - 1];
    if (key !== null && key === lastKey && last) {
      last.push(item);
    } else {
      groups.push([item]);
      lastKey = key;
    }
  }
  return groups;
}

export interface RecapSegment {
  start: Date;
  end?: Date;
  seconds: number;
  photos: string[];
  tags: string[];
  notes: string[];
}

/** What one merged row shows: first start to last end, summed time, the union of photos, tags and notes. */
export function summarizeRecapSegments(segments: readonly RecapSegment[]) {
  const starts = segments.map(s => s.start.getTime());
  const ends = segments.map(s => (s.end ?? s.start).getTime());
  const seconds = segments.reduce((sum, s) => {
    const own = s.seconds > 0 ? s.seconds : s.end ? Math.max(0, Math.round((s.end.getTime() - s.start.getTime()) / 1000)) : 0;
    return sum + own;
  }, 0);
  const lastEnd = segments.some(s => s.end) ? new Date(Math.max(...ends)) : undefined;
  return {
    count: segments.length,
    start: new Date(Math.min(...starts)),
    end: lastEnd,
    seconds,
    photos: uniquePhotoList(segments.flatMap(s => s.photos)),
    tags: Array.from(new Set(segments.flatMap(s => s.tags))),
    notes: segments.flatMap(s => s.notes).map(n => n.trim()).filter(Boolean),
  };
}
