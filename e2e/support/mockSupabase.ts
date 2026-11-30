import type { Page, Route } from '@playwright/test';

// Synthetic fixtures only: no real user, token, or data. Used to drive the real
// signed-in code path (non-demo branches) without any Supabase backend.

export const MOCK_SUPABASE_ORIGIN = 'https://example.supabase.co';
export const MOCK_PROJECT_REF = 'example';
export const MOCK_USER_ID = '00000000-0000-4000-8000-000000000001';

export interface RecordedCall {
  method: string;
  table: string;
  url: string;
  body: unknown;
}

export interface MockSupabase {
  /** Every REST write (POST/PATCH/DELETE/PUT) the app sent, in order. */
  writes: RecordedCall[];
  /** Every REST call, including reads. */
  calls: RecordedCall[];
  /** External requests (analytics, fonts, images) that were aborted; informational only. */
  blocked: string[];
}

const b64url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** Unsigned, obviously fake JWT; the client only decodes it, never verifies. */
function fakeJwt(exp: number): string {
  return `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({ sub: MOCK_USER_ID, role: 'authenticated', exp })}.fake-signature`;
}

export function localDateString(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function fakeUser() {
  return {
    id: MOCK_USER_ID,
    aud: 'authenticated',
    role: 'authenticated',
    email: 'synthetic-user@example.invalid',
    // Old account so the first-run guide (new accounts, <72h) does not take over.
    created_at: '2020-01-01T00:00:00.000Z',
    app_metadata: { provider: 'email' },
    user_metadata: { display_name: 'Synthetic User' },
  };
}

function todoRow(overrides: Record<string, unknown>) {
  return {
    id: '', user_id: MOCK_USER_ID, title: '', date: localDateString(),
    time_segment: 'anytime', progress: 0, is_completed: false, due_date: null,
    sort_order: 0, created_at: new Date().toISOString(),
    timer_started_at: null, timer_ended_at: null, timer_seconds: 0, tags: [],
    plan_started_at: null, plan_ended_at: null, parent_due_id: null,
    is_recurring: false, recurrence_source_id: null,
    ...overrides,
  };
}

export const SYNTHETIC_TODO_TITLES = ['Synthetic: review quarterly notes', 'Synthetic: stretch for ten minutes'];

/** Seed a fake signed-in session in localStorage before any page script runs. */
export async function seedFakeSession(page: Page) {
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24;
  const session = {
    access_token: fakeJwt(exp),
    refresh_token: 'fake-refresh-token',
    token_type: 'bearer',
    expires_in: 60 * 60 * 24,
    expires_at: exp,
    user: fakeUser(),
  };
  await page.addInitScript(
    ([key, value]) => {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        /* storage unavailable: test will fail loudly at the shell assertion */
      }
    },
    [`sb-${MOCK_PROJECT_REF}-auth-token`, JSON.stringify(session)] as const,
  );
}

function json(route: Route, status: number, body: unknown, headers: Record<string, string> = {}) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*', ...headers },
    body: JSON.stringify(body),
  });
}

/**
 * Install a fake signed-in session and intercept every Supabase HTTP call.
 * Anything that is neither localhost nor the mocked Supabase origin is aborted.
 */
export async function mockSignedInSupabase(page: Page): Promise<MockSupabase> {
  const state: MockSupabase = { writes: [], calls: [], blocked: [] };
  const today = localDateString();
  const seedTodos = SYNTHETIC_TODO_TITLES.map((title, i) =>
    todoRow({ id: `00000000-0000-4000-8000-0000000001${i}0`, title, sort_order: i, date: today }),
  );

  await seedFakeSession(page);

  // Registered first = lowest priority; the Supabase route below wins for its origin.
  await page.route(/^https?:\/\//, (route) => {
    const { hostname } = new URL(route.request().url());
    if (hostname === 'localhost' || hostname === '127.0.0.1') return route.fallback();
    state.blocked.push(route.request().url());
    return route.abort('blockedbyclient');
  });

  await page.route(`${MOCK_SUPABASE_ORIGIN}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();

    if (method === 'OPTIONS') {
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': '*',
          'access-control-allow-methods': '*',
        },
      });
    }

    if (url.pathname.startsWith('/auth/v1/')) {
      if (url.pathname.endsWith('/user')) return json(route, 200, fakeUser());
      if (url.pathname.endsWith('/logout')) return route.fulfill({ status: 204 });
      return json(route, 200, {});
    }

    const rest = url.pathname.match(/^\/rest\/v1\/([^/]+)$/);
    if (rest) {
      const table = rest[1];
      let body: unknown = null;
      try {
        body = request.postDataJSON();
      } catch {
        body = request.postData();
      }
      const call: RecordedCall = { method, table, url: request.url(), body };
      state.calls.push(call);

      if (method === 'GET' || method === 'HEAD') {
        if (table !== 'todos') return json(route, 200, []);
        const dateEq = url.searchParams.get('date')?.match(/^eq\.(.+)$/)?.[1];
        const wantsObject = (request.headers()['accept'] ?? '').includes('vnd.pgrst.object');
        const rows = seedTodos.filter((t) => !dateEq || t.date === dateEq);
        return json(route, 200, wantsObject ? (rows[0] ?? null) : rows);
      }

      state.writes.push(call);
      const prefer = request.headers()['prefer'] ?? '';
      const wantsRows = prefer.includes('return=representation');
      const wantsObject = (request.headers()['accept'] ?? '').includes('vnd.pgrst.object');
      if (!wantsRows) return route.fulfill({ status: method === 'POST' ? 201 : 204, headers: { 'access-control-allow-origin': '*' } });

      const inputs = Array.isArray(body) ? body : [body ?? {}];
      const rows = inputs.map((input, i) =>
        table === 'todos'
          ? todoRow({ id: `00000000-0000-4000-8000-0000000002${String(state.writes.length)}${i}`, ...(input as object) })
          : { id: `00000000-0000-4000-8000-0000000003${i}0`, user_id: MOCK_USER_ID, ...(input as object) },
      );
      return json(route, method === 'POST' ? 201 : 200, wantsObject ? rows[0] : rows);
    }

    return json(route, 200, []);
  });

  return state;
}
