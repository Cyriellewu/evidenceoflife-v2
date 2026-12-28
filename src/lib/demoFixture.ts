// Adversarial, synthetic demo data for layout / gesture testing.
//
// `/demo-app?fixture=stress` adds long titles (English and Chinese), a task
// with steps + a running step timer, a moment with many photos, and two nearby
// small towns plus a long-named country for the Map. It exists so e2e specs
// can assert layout invariants against the content that breaks real phones.
//
// Safe by construction: only read inside the backend-free demo branches
// (isDemo), only synthetic strings and coordinates, never any real user data,
// no network. Evaluated once at module load so in-app navigation (which drops
// the query string) keeps the fixture.
import type { Todo, TodoStep } from '@/hooks/useTodos';
import type { Moment } from '@/types';
import libraryImage from '@/assets/demo/library.webp';
import coffeeImage from '@/assets/demo/coffee.webp';
import pastryImage from '@/assets/demo/pastry.webp';
import riverImage from '@/assets/demo/river.webp';
import cathedralImage from '@/assets/demo/cathedral.webp';

export const STRESS_FIXTURE: boolean =
  typeof window !== 'undefined' &&
  (() => {
    try {
      return new URLSearchParams(window.location.search).get('fixture') === 'stress';
    } catch {
      return false;
    }
  })();

/**
 * `/demo-app?fixture=empty`: no sample tasks or moments, so every day shows the
 * empty Recap (an e2e and screenshot path for the empty state; nothing else changes).
 */
export const EMPTY_FIXTURE: boolean =
  typeof window !== 'undefined' &&
  (() => {
    try {
      return new URLSearchParams(window.location.search).get('fixture') === 'empty';
    } catch {
      return false;
    }
  })();

export const STRESS_TITLES = {
  longEn: 'Integration round interview with the platform team',
  longZh: '面试准备：和平台团队讨论系统设计与集成方案的完整复习清单',
  stepsTask: 'Quarterly reimbursement paperwork for the Montgomery-Featherstonehaugh offsite',
} as const;

const localTime = (day: string, time: string) => `${day}T${time}:00`;

export function buildStressTodos(day: string): Todo[] {
  const base = {
    date: day,
    due_date: null,
    created_at: localTime(day, '06:30'),
    timer_started_at: null,
    timer_ended_at: null,
    timer_seconds: 0,
    plan_started_at: null,
    plan_ended_at: null,
  };
  return [
    {
      ...base,
      id: `stress-todo-1-${day}`,
      title: STRESS_TITLES.longEn,
      time_segment: 'morning',
      progress: 40,
      is_completed: false,
      sort_order: 10,
      tags: ['interview'],
    },
    {
      ...base,
      id: `stress-todo-2-${day}`,
      title: STRESS_TITLES.longZh,
      time_segment: 'afternoon',
      progress: 0,
      is_completed: false,
      sort_order: 11,
      tags: ['面试'],
    },
    {
      ...base,
      id: `stress-todo-3-${day}`,
      title: STRESS_TITLES.stepsTask,
      time_segment: 'morning',
      progress: 65,
      is_completed: false,
      sort_order: 12,
      tags: ['work'],
      timer_seconds: 25 * 60,
      plan_started_at: localTime(day, '10:30'),
      plan_ended_at: localTime(day, '11:30'),
    },
    {
      ...base,
      id: `stress-todo-4-${day}`,
      title: 'Walk',
      time_segment: 'evening',
      progress: 0,
      is_completed: false,
      sort_order: 13,
      tags: [],
    },
  ];
}

/** Calendar day `n` days before `day` (yyyy-MM-dd), without time-zone drift. */
function daysBefore(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() - n);
  const p = (v: number) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Open tasks from earlier days, listed on today with their original day (the
 * carried-over marker). Long titles, so the marker must never squeeze them.
 */
export function buildStressCarriedTodos(day: string): Todo[] {
  const mk = (n: number, daysAgo: number, title: string, segment: Todo['time_segment'], tags: string[]): Todo => {
    const date = daysBefore(day, daysAgo);
    return {
      id: `stress-carried-${n}-${date}`,
      title,
      date,
      due_date: null,
      created_at: localTime(date, '08:00'),
      timer_started_at: null,
      timer_ended_at: null,
      timer_seconds: 0,
      plan_started_at: null,
      plan_ended_at: null,
      time_segment: segment,
      progress: 0,
      is_completed: false,
      sort_order: 20 + n,
      tags,
    };
  };
  return [
    mk(1, 2, '整理相册然后把作品集投递给三家出版社', 'afternoon', ['work']),
    mk(2, 4, 'Sign the NDA and send the immigration paperwork back to the recruiter', 'evening', ['admin']),
    mk(3, 4, 'Budget', 'evening', []),
    // Owner's real row (2026-12-28): short mixed zh/en title that must fit one line at 390px.
    mk(4, 8, 'Doordash NDA 和 Immigration Form', 'evening', ['work']),
  ];
}

export function buildStressSteps(day: string): Record<string, TodoStep[]> {
  const mk = (parent: string, n: number, title: string, done: boolean, extra: Partial<TodoStep> = {}): TodoStep => ({
    id: `stress-step-${parent}-${n}`,
    title,
    is_completed: done,
    sort_order: n,
    parent_due_id: parent,
    timer_started_at: null,
    timer_seconds: 0,
    plan_started_at: null,
    plan_ended_at: null,
    links: [],
    ...extra,
  });
  const interview = `stress-todo-1-${day}`;
  const paperwork = `stress-todo-3-${day}`;
  return {
    [interview]: [
      mk(interview, 0, 'Re-read the platform team design doc end to end', true, { timer_seconds: 12 * 60 }),
      // A step that is being timed right now: the parent must read as live.
      mk(interview, 1, 'Rehearse the integration walkthrough out loud', false, {
        timer_started_at: new Date(Date.now() - 3 * 60_000).toISOString(),
        timer_seconds: 4 * 60,
      }),
      mk(interview, 2, 'Prepare three questions for the hiring manager', false),
    ],
    [paperwork]: [
      mk(paperwork, 0, 'Collect every itemised receipt from the offsite', true),
      mk(paperwork, 1, 'Convert foreign currency lines at the booking-date rate', false),
      mk(paperwork, 2, '整理所有发票并按类别分组提交给财务部门审核', false),
    ],
  };
}

/** Same-origin SVG data URIs (no network): distinct, so photo de-duping keeps all of them. */
function stressPhoto(n: number): string {
  const hue = (n * 47) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="320" height="240" fill="hsl(${hue},45%,55%)"/><text x="20" y="130" font-size="48" fill="#fff">${n}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/** The public demo is pinned to this day (Index.tsx demoFixedDate). */
export const STRESS_DAY = '2026-04-08';

export function buildStressMoments(day: string = STRESS_DAY): Moment[] {
  const at = (time: string) => new Date(localTime(day, time)).toISOString();
  const common = { date: day, tags: ['life'], timer_ended_at: null, timer_seconds: 0 };
  return [
    {
      ...common,
      id: 'stress-moment-photos',
      text: 'Long walk along the river with the whole group, stopping at every viewpoint to compare notes about how the week went and what to change next.',
      emoji: '📸',
      photos: Array.from({ length: 14 }, (_, i) => stressPhoto(i + 1)),
      createdAt: at('09:10'),
      timer_started_at: at('09:10'),
      location: { name: 'Truckee River Whitewater Park and Riverwalk District', lat: 39.5296, lng: -119.8138, category: 'park' },
    },
    {
      ...common,
      id: 'stress-moment-zh',
      text: '今天和平台团队做了很长的集成面试复盘，整理了需要继续跟进的所有事项。',
      emoji: '📝',
      photos: [],
      createdAt: at('11:30'),
      timer_started_at: at('11:30'),
      location: { name: 'Reno Public Library', lat: 39.5271, lng: -119.8133, category: 'other' },
    },
    {
      ...common,
      id: 'stress-moment-tahoe',
      text: 'Lunch by the lake.',
      emoji: '🍽️',
      photos: [],
      createdAt: at('13:05'),
      timer_started_at: at('13:05'),
      location: { name: 'Lakeside Beach and Boat Launch', lat: 38.9399, lng: -119.9772, category: 'restaurant' },
    },
    {
      ...common,
      id: 'stress-moment-tahoe-2',
      text: 'Coffee before the drive back.',
      emoji: '☕',
      photos: [],
      createdAt: at('14:20'),
      timer_started_at: at('14:20'),
      location: { name: 'Heavenly Village Coffee Roasters', lat: 38.9544, lng: -119.9407, category: 'coffee' },
    },
    {
      ...common,
      id: 'stress-moment-uae',
      text: 'Layover.',
      emoji: '✈️',
      photos: [],
      createdAt: at('16:40'),
      timer_started_at: at('16:40'),
      location: { name: 'Dubai Marina Promenade', lat: 25.0805, lng: 55.1403, category: 'other' },
    },
    // Owner's phone Recap report: a single landscape print with no words and no place (so no
    // caption), then, two hours later, another single print. The first must not cover the second's time.
    {
      ...common,
      id: 'stress-moment-print',
      text: '',
      emoji: '📷',
      photos: [stressPhoto(15)],
      createdAt: at('17:52'),
      timer_started_at: at('17:52'),
    },
    {
      ...common,
      id: 'stress-moment-sunset',
      text: 'Sunset on the walk back.',
      emoji: '🌇',
      photos: [stressPhoto(16)],
      createdAt: at('19:47'),
      timer_started_at: at('19:47'),
      location: { name: '3333 Broadway', lat: 40.8183, lng: -73.9561, category: 'other' },
    },
  ];
}

/**
 * Synthetic deadlines for the public demo (day pinned to STRESS_DAY, a Wednesday):
 * one a day overdue, one in two days, one in three. Read only by useDues' demo branch.
 */
export function buildDemoDues(day: string = STRESS_DAY): Array<{ id: string; title: string; due_date: string }> {
  const at = (offset: number) => {
    const d = new Date(`${day}T12:00:00`);
    d.setDate(d.getDate() + offset);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };
  return [
    { id: 'demo-due-library', title: 'Return library books', due_date: at(-1) },
    { id: 'demo-due-essay', title: 'Essay draft', due_date: at(2) },
    { id: 'demo-due-rent', title: 'Rent', due_date: at(3) },
  ];
}

/**
 * `/demo-app?fixture=sessions`: a day where focus sessions sit next to their
 * tasks, for checking "one task, one entry" on Today, Plan and Calendar. Shaped
 * like the owner's report with synthetic titles: a task dropped on its elapsed
 * plan slot (done, 30m) after a longer tagged session (11:10–12:40); a task
 * stopped without "Task is done" (open, banked seconds, no timer span) with an
 * older untagged session matched by title; and a standalone session.
 */
export const SESSIONS_FIXTURE: boolean =
  typeof window !== 'undefined' &&
  (() => {
    try {
      return new URLSearchParams(window.location.search).get('fixture') === 'sessions';
    } catch {
      return false;
    }
  })();

export const SESSIONS_TITLES = {
  done: 'Review interview notes',
  open: 'Start practice problems',
  solo: 'Reading',
} as const;

export function buildSessionTodos(day: string): Todo[] {
  const base = {
    date: day,
    due_date: null,
    created_at: localTime(day, '08:00'),
    tags: [] as string[],
    time_segment: 'morning' as const,
  };
  return [
    {
      ...base,
      id: `sessions-todo-done-${day}`,
      title: SESSIONS_TITLES.done,
      progress: 100,
      is_completed: true,
      sort_order: 20,
      timer_started_at: localTime(day, '11:10'),
      timer_ended_at: localTime(day, '11:40'),
      timer_seconds: 30 * 60,
      plan_started_at: null,
      plan_ended_at: null,
    },
    {
      ...base,
      id: `sessions-todo-open-${day}`,
      title: SESSIONS_TITLES.open,
      progress: 0,
      is_completed: false,
      sort_order: 21,
      timer_started_at: null,
      timer_ended_at: null,
      timer_seconds: 51 * 60,
      plan_started_at: localTime(day, '11:40'),
      plan_ended_at: localTime(day, '12:35'),
    },
  ];
}

export function buildSessionMoments(day: string = STRESS_DAY): Moment[] {
  const at = (time: string) => new Date(localTime(day, time)).toISOString();
  const span = (from: string, to: string) => ({
    timer_started_at: at(from),
    timer_ended_at: at(to),
    timer_seconds: (Date.parse(localTime(day, to)) - Date.parse(localTime(day, from))) / 1000,
    createdAt: at(to),
  });
  return [
    {
      id: 'sessions-moment-done',
      date: day,
      text: SESSIONS_TITLES.done,
      photos: [],
      tags: ['focus-session', `todo-session:sessions-todo-done-${day}`],
      ...span('11:10', '12:40'),
    },
    {
      id: 'sessions-moment-legacy',
      date: day,
      text: SESSIONS_TITLES.open,
      photos: [],
      tags: ['focus-session'],
      ...span('11:40', '12:31'),
    },
    // The owner's desktop Recap report: a one-word moment with five photos next to task slips,
    // and a two-photo moment (prints drawn together, words right with them).
    {
      id: 'sessions-moment-cozy',
      date: day,
      text: 'cozy',
      photos: [riverImage, libraryImage, cathedralImage, coffeeImage, pastryImage],
      tags: ['life'],
      createdAt: at('16:23'),
      timer_started_at: at('16:23'),
      timer_ended_at: null,
      timer_seconds: 0,
      location: { name: '3333 Broadway', lat: 40.8183, lng: -73.9561, category: 'other' },
    },
    {
      id: 'sessions-moment-pair',
      date: day,
      text: 'Walked home the long way',
      photos: [cathedralImage, riverImage],
      tags: ['life'],
      createdAt: at('18:05'),
      timer_started_at: at('18:05'),
      timer_ended_at: null,
      timer_seconds: 0,
    },
    {
      id: 'sessions-moment-solo',
      date: day,
      text: SESSIONS_TITLES.solo,
      photos: [],
      tags: ['focus-session'],
      ...span('20:00', '20:40'),
    },
  ];
}

/**
 * `/demo-app?fixture=travel`: trips to eight more cities in four countries, so the
 * stamp album can be judged with a full page (the plain demo has one stamp,
 * `?fixture=stress` three). Several cities per country (US, China, Japan) and a
 * single one (Hungary). Moments on past days only, no photos, synthetic places.
 */
export const TRAVEL_FIXTURE: boolean =
  typeof window !== 'undefined' &&
  (() => {
    try {
      return new URLSearchParams(window.location.search).get('fixture') === 'travel';
    } catch {
      return false;
    }
  })();

export function buildTravelMoments(): Moment[] {
  const trips: Array<[string, string, number, number]> = [
    ['2025-09-14', 'Fenway Park, Boston', 42.3467, -71.0972],
    ['2025-10-03', 'Ferry Building, San Francisco', 37.7955, -122.3937],
    ['2025-11-21', 'Pike Place Market, Seattle', 47.6097, -122.3422],
    ['2026-01-09', 'Fisherman’s Bastion, Budapest', 47.5021, 19.0348],
    ['2026-02-12', '天坛, 北京', 39.8822, 116.4066],
    ['2026-02-18', '外滩, 上海', 31.2400, 121.4900],
    ['2026-03-05', 'Senso-ji, Tokyo', 35.7148, 139.7967],
    ['2026-03-08', 'Fushimi Inari, Kyoto', 34.9671, 135.7727],
  ];
  return trips.map(([date, name, lat, lng], i) => ({
    id: `travel-moment-${i}`,
    date,
    text: '',
    emoji: '✈️',
    photos: [],
    tags: ['life'],
    createdAt: `${date}T10:00:00`,
    timer_started_at: null,
    timer_ended_at: null,
    timer_seconds: 0,
    location: { name, lat, lng, category: 'other' },
  }));
}

/**
 * `/demo-app?fixture=places`: one New York neighbourhood saved the messy way
 * real places get saved (synthetic names and coordinates), so the Map's city
 * list and place page can be judged: one address under two spellings a block
 * apart, city-only "New York" names from photo GPS (one on a named place, two
 * not), house numbers saved as their own segment, and one place with many
 * visits and photos across several months.
 */
export const PLACES_FIXTURE: boolean =
  typeof window !== 'undefined' &&
  (() => {
    try {
      return new URLSearchParams(window.location.search).get('fixture') === 'places';
    } catch {
      return false;
    }
  })();

export function buildPlacesMoments(): Moment[] {
  const images = [libraryImage, coffeeImage, pastryImage, riverImage, cathedralImage];
  // A fragment makes each use its own photo (same picture) so the grid has more than five.
  let shot = 0;
  const photos = (n: number) => Array.from({ length: n }, () => `${images[shot % images.length]}#p${shot++}`);
  const visits: Array<[string, string, number, number, string, number]> = [
    ['2026-03-02', '1200 Amsterdam Avenue', 40.7880, -73.9740, 'Morning run start, cold and bright.', 2],
    ['2026-03-09', '1200 Amsterdam Avenue', 40.7880, -73.9740, 'Grocery haul up the stairs.', 1],
    ['2026-03-21', '1200 Amsterdam Avenue', 40.7880, -73.9740, '', 3],
    ['2026-04-02', '1200 Amsterdam Avenue', 40.7880, -73.9740, 'Friends over for dumplings.', 3],
    ['2026-04-02', '1200 Amsterdam Avenue', 40.7880, -73.9740, 'Late tea on the window sill.', 0],
    ['2026-04-15', '1200 Amsterdam Avenue, New York', 40.7890, -73.9741, 'Plants finally repotted.', 2],
    ['2026-05-04', '1200 Amsterdam Avenue', 40.7880, -73.9740, 'Rainy day reading.', 1],
    ['2026-05-19', '1200 Amsterdam Avenue, New York', 40.7890, -73.9741, 'Packed for the trip.', 2],
    ['2026-06-01', 'New York', 40.78802, -73.97401, 'Home again.', 1],
    ['2026-06-08', 'New York', 40.7580, -73.9855, 'Crowds and lights downtown.', 1],
    ['2026-06-12', 'New York', 40.7061, -74.0087, 'Ferry view at dusk.', 0],
    ['2026-03-14', 'Lantern Tea House,  418', 40.8030, -73.9670, 'Jasmine tea and a long chat.', 1],
    ['2026-04-20', 'Lantern Tea House', 40.80301, -73.96701, 'Second visit, same seat.', 0],
    ['2026-03-28', '52,  Orchard Street', 40.8112, -73.9628, 'Dropped off a book.', 0],
    ['2026-05-10', 'Riverside Park,  Manhattan', 40.8096, -73.9719, 'Picnic on the slope.', 1],
  ];
  return visits.map(([date, name, lat, lng, text, n], i) => ({
    id: `places-moment-${i}`,
    date,
    text,
    emoji: '📍',
    photos: photos(n),
    tags: ['life'],
    createdAt: `${date}T${String(9 + (i % 9)).padStart(2, '0')}:00:00`,
    timer_started_at: null,
    timer_ended_at: null,
    timer_seconds: 0,
    location: { name, lat, lng, category: 'other' },
  }));
}
