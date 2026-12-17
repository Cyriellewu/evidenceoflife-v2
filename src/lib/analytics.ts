import { supabase } from '@/integrations/supabase/client';

type AnalyticsProperties = Record<string, string | number | boolean | null | undefined>;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    amplitude?: {
      init: (apiKey: string, userId?: string, options?: Record<string, unknown>) => void;
      track: (eventName: string, eventProperties?: Record<string, unknown>) => void;
      setUserId: (userId?: string) => void;
      reset?: () => void;
      add?: (plugin: unknown) => void;
      remove?: (pluginName: string) => void;
      setOptOut?: (optOut: boolean) => void;
    };
    sessionReplay?: { plugin: (options: { sampleRate: number }) => unknown };
  }
}

const GA_SCRIPT_ID = 'ga4-analytics-script';
const AMPLITUDE_SCRIPT_ID = 'amplitude-analytics-script';
const PENDING_SIGNUP_KEY = 'analytics.pending_signup';
const FIRST_TOUCH_KEY = 'analytics.first_touch';
const LAST_ACTIVE_DAY_PREFIX = 'analytics.last_active_day.';
/** An account counts as "just created" when its first sign-in is this close to creation. */
export const FRESH_ACCOUNT_WINDOW_MS = 10 * 60 * 1000;
/** Plugin name Amplitude's Session Replay plugin registers under. */
export const SESSION_REPLAY_PLUGIN_NAME = '@amplitude/plugin-session-replay-browser';

// The owner's public measurement IDs (they used to be hard-coded in
// index.html). They apply only on the owner's own production host, so a
// self-hosted copy never reports into them; anywhere else, set the VITE_* keys.
const OWNER_HOST = 'evidenceoflife-v2.vercel.app';
const OWNER_GA_MEASUREMENT_ID = 'G-79TNDG3J2Z';
const OWNER_AMPLITUDE_API_KEY = '3669e7e2394507d4697b01747a277f18';

function onOwnerHost(): boolean {
  return typeof window !== 'undefined' && window.location.hostname === OWNER_HOST;
}

export function getGaMeasurementId(): string | undefined {
  return import.meta.env.VITE_GA_MEASUREMENT_ID || (onOwnerHost() ? OWNER_GA_MEASUREMENT_ID : undefined);
}

export function getAmplitudeApiKey(): string | undefined {
  return import.meta.env.VITE_AMPLITUDE_API_KEY || (onOwnerHost() ? OWNER_AMPLITUDE_API_KEY : undefined);
}

/**
 * Public marketing pages: the only routes where third-party analytics (GA,
 * Amplitude autocapture, Session Replay) may run. The journal app, the public
 * demo and the auth pages are never recorded.
 */
const MARKETING_PATHS = new Set(['/']);

export function isMarketingPath(pathname: string): boolean {
  return MARKETING_PATHS.has(pathname);
}

function onMarketingPage(): boolean {
  return typeof window !== 'undefined' && isMarketingPath(window.location.pathname);
}

let initialized = false;
let thirdPartyLoaded = false;
/** Once replay is torn down (the visitor left the landing page) it stays off for this page load. */
let replayStopped = false;
/** Latest identity requested before the real Amplitude SDK finished loading. */
let pendingAmplitudeUserId: string | undefined;
let lastIdentifiedUserId: string | undefined;

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode / blocked storage: analytics is best-effort.
  }
}

function removeStorage(key: string) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

function injectScript(id: string, src: string) {
  if (typeof document === 'undefined' || document.getElementById(id)) return;

  const script = document.createElement('script');
  script.id = id;
  script.async = true;
  script.src = src;
  document.head.appendChild(script);
}

function ensureGtagStub() {
  if (typeof window === 'undefined') return;
  if (!window.dataLayer) window.dataLayer = [];
  if (!window.gtag) {
    window.gtag = function gtag(...args: unknown[]) {
      window.dataLayer?.push(args);
    };
  }
}

function ensureAmplitudeStub(amplitudeKey: string) {
  if (typeof window === 'undefined' || window.amplitude) return;

  const queue: Array<{ eventName: string; eventProperties?: Record<string, unknown> }> = [];

  const stub: NonNullable<Window['amplitude']> = {
    init: () => undefined,
    track: (eventName, eventProperties) => {
      queue.push({ eventName, eventProperties });
    },
    setUserId: (userId) => {
      pendingAmplitudeUserId = userId;
    },
  };
  window.amplitude = stub;

  // Amplitude's per-project unified script: the Browser SDK plus the Session
  // Replay plugin (window.sessionReplay).
  injectScript(AMPLITUDE_SCRIPT_ID, `https://cdn.amplitude.com/script/${amplitudeKey}.js`);

  const attachReadyHandler = () => {
    const amp = window.amplitude;
    // The SDK replaces our stub on window when it loads. (Comparing amp.track
    // with window.amplitude.track was always true, so init never ran.)
    if (!amp || amp === stub || typeof amp.init !== 'function' || typeof amp.track !== 'function') {
      window.setTimeout(attachReadyHandler, 150);
      return;
    }

    // Replay only ever starts while the visitor is still on the landing page.
    if (onMarketingPage() && !replayStopped && window.sessionReplay?.plugin && amp.add) {
      amp.add(window.sessionReplay.plugin({ sampleRate: 1 }));
    }
    amp.init(amplitudeKey, undefined, {
      fetchRemoteConfig: true,
      autocapture: true,
      defaultTracking: true,
    });
    // Opt-out is persisted by the SDK; re-apply what this route allows.
    amp.setOptOut?.(!onMarketingPage());

    if (pendingAmplitudeUserId) amp.setUserId(pendingAmplitudeUserId);
    queue.splice(0).forEach(item => amp.track(item.eventName, item.eventProperties));
  };

  window.setTimeout(attachReadyHandler, 150);
}

function loadThirdPartyAnalytics() {
  if (thirdPartyLoaded) return;
  const gaMeasurementId = getGaMeasurementId();
  const amplitudeKey = getAmplitudeApiKey();
  if (!gaMeasurementId && !amplitudeKey) return;
  thirdPartyLoaded = true;

  if (gaMeasurementId) {
    injectScript(GA_SCRIPT_ID, `https://www.googletagmanager.com/gtag/js?id=${gaMeasurementId}`);
    ensureGtagStub();
    window.gtag?.('js', new Date());
    window.gtag?.('config', gaMeasurementId);
  }

  if (amplitudeKey) ensureAmplitudeStub(amplitudeKey);
}

export function initAnalytics() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  // Before any backend check, so attribution is kept even if analytics keys
  // are added later, and before the router can drop query params.
  captureFirstTouch();

  try {
    syncAnalyticsRoute(window.location.pathname);
  } catch (error) {
    console.warn('analytics: init failed', error);
  }
}

/**
 * Call on every route change. On the landing page this loads GA + Amplitude
 * (with Session Replay); anywhere else it never loads them, and if they were
 * loaded earlier it stops replay, opts Amplitude out, disables GA and masks
 * all text, so nothing inside the app, the demo or auth is recorded.
 */
export function syncAnalyticsRoute(pathname: string) {
  if (typeof window === 'undefined') return;
  const marketing = isMarketingPath(pathname);
  setRouteShield(!marketing);

  try {
    if (marketing) {
      loadThirdPartyAnalytics();
    } else if (!replayStopped && thirdPartyLoaded) {
      replayStopped = true;
      window.amplitude?.remove?.(SESSION_REPLAY_PLUGIN_NAME);
    }

    if (!thirdPartyLoaded) return;
    window.amplitude?.setOptOut?.(!marketing);
    const gaMeasurementId = getGaMeasurementId();
    // Google's documented per-property kill switch.
    if (gaMeasurementId) (window as unknown as Record<string, unknown>)[`ga-disable-${gaMeasurementId}`] = !marketing;
  } catch (error) {
    console.warn('analytics: route sync failed', error);
  }
}

/** Third-party analytics may only receive data while on a marketing page. */
function thirdPartyAllowed(): boolean {
  return thirdPartyLoaded && onMarketingPage();
}

export function identifyUser(userId: string | null | undefined) {
  if (typeof window === 'undefined') return;
  initAnalytics();

  try {
    const normalizedUserId = userId || undefined;
    const signedOut = !normalizedUserId && !!lastIdentifiedUserId;
    lastIdentifiedUserId = normalizedUserId;

    if (normalizedUserId) {
      window.amplitude?.setUserId(normalizedUserId);
    } else if (signedOut) {
      // Only on an actual sign-out: resetting on every anonymous page load
      // would rotate the device id and break the landing → signup funnel.
      pendingAmplitudeUserId = undefined;
      if (window.amplitude?.reset) window.amplitude.reset();
      else window.amplitude?.setUserId(undefined);
    }

    const gaMeasurementId = getGaMeasurementId();
    if (thirdPartyLoaded && gaMeasurementId && (normalizedUserId || signedOut)) {
      window.gtag?.('config', gaMeasurementId, {
        // null (not undefined) so GA actually clears a previous user_id.
        user_id: normalizedUserId ?? null,
        send_page_view: false,
      });
    }
  } catch (error) {
    console.warn('analytics: identify failed', error);
  }
}

export function trackEvent(eventName: string, properties: AnalyticsProperties = {}) {
  if (typeof window === 'undefined') return;
  initAnalytics();

  const payload = Object.fromEntries(
    Object.entries(properties).filter(([, value]) => value !== undefined)
  );

  // Analytics is best-effort and is called from click handlers: it must never
  // throw into the UI.
  try {
    // Third parties only hear about the landing page; in-app events go to
    // the first-party store below.
    if (thirdPartyAllowed()) {
      if (getGaMeasurementId()) window.gtag?.('event', eventName, payload);
      if (getAmplitudeApiKey()) window.amplitude?.track(eventName, payload);
    }
  } catch (error) {
    console.warn('analytics: failed to track', eventName, error);
  }

  queueAppEvent(eventName, payload);
}

// ---- First-party event store (public.app_events) ---------------------------
// Insert-only and fire-and-forget: no .select() (no read-back egress), never
// awaited by callers, never throws. Rows are batched (10 events or 5 s) and
// flushed when the page is hidden. Callers already pass scrubbed, enum-like
// props; we only cap size here.

const APP_EVENTS_FLUSH_MS = 5000;
const APP_EVENTS_MAX_BATCH = 10;
const APP_EVENTS_MAX_QUEUE = 50;
const APP_EVENTS_MAX_PROP_KEYS = 20;
const APP_EVENTS_MAX_STRING = 200;
const APP_EVENTS_MAX_PROPS_JSON = 1500; // table check is 2048 bytes of jsonb
const SESSION_ID_KEY = 'analytics.session_id';

type AppEventRow = {
  event: string;
  props: Record<string, string | number | boolean | null>;
  path: string | null;
  session_id: string | null;
};

let appEventQueue: AppEventRow[] = [];
let appEventTimer: number | undefined;
let appEventListenersInstalled = false;
let memorySessionId: string | undefined;

function appEventsEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  if (import.meta.env.MODE === 'test') return false;
  const url = import.meta.env.VITE_SUPABASE_URL;
  if (!url || /example\.supabase\.co/.test(url)) return false;
  // The public demo signs everyone in as one shared user and has no backend
  // worth writing to.
  const path = window.location.pathname;
  if (path === '/demo-app' || path.startsWith('/demo-app/')) return false;
  return true;
}

function randomSessionId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

function getSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem(SESSION_ID_KEY);
    if (existing) return existing;
    const id = randomSessionId();
    window.sessionStorage.setItem(SESSION_ID_KEY, id);
    return id;
  } catch {
    memorySessionId ??= randomSessionId();
    return memorySessionId;
  }
}

function capProps(payload: Record<string, unknown>): AppEventRow['props'] {
  const out: AppEventRow['props'] = {};
  for (const [key, value] of Object.entries(payload).slice(0, APP_EVENTS_MAX_PROP_KEYS)) {
    if (typeof value === 'string') out[key.slice(0, 64)] = value.slice(0, APP_EVENTS_MAX_STRING);
    else if (typeof value === 'number' || typeof value === 'boolean' || value === null) {
      out[key.slice(0, 64)] = value as number | boolean | null;
    }
  }
  return JSON.stringify(out).length > APP_EVENTS_MAX_PROPS_JSON ? {} : out;
}

export function flushAppEvents() {
  if (appEventTimer !== undefined) {
    window.clearTimeout(appEventTimer);
    appEventTimer = undefined;
  }
  if (appEventQueue.length === 0) return;
  const rows = appEventQueue;
  appEventQueue = [];
  try {
    // user_id is omitted on purpose: the column default is auth.uid(), which
    // is exactly what the RLS policies require.
    void Promise.resolve(supabase.from('app_events' as never).insert(rows as never)).then(
      () => undefined,
      () => undefined,
    );
  } catch {
    // best-effort
  }
}

// Mirrors the app_events table checks: one bad row would reject the whole batch.
const APP_EVENT_NAME = /^[a-z][a-z0-9_]{0,63}$/;
// Only known routes are stored; anything else (e.g. a typed 404 URL) is 'other'.
const APP_EVENT_PATHS = new Set(['/', '/app', '/auth', '/auth/callback']);

function queueAppEvent(eventName: string, payload: Record<string, unknown>) {
  try {
    if (!appEventsEnabled()) return;
    if (!APP_EVENT_NAME.test(eventName)) return;
    if (appEventQueue.length >= APP_EVENTS_MAX_QUEUE) return;
    appEventQueue.push({
      event: eventName,
      props: capProps(payload),
      path: APP_EVENT_PATHS.has(window.location.pathname) ? window.location.pathname : 'other',
      session_id: getSessionId(),
    });
    if (!appEventListenersInstalled) {
      appEventListenersInstalled = true;
      window.addEventListener('pagehide', flushAppEvents);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') flushAppEvents();
      });
    }
    if (appEventQueue.length >= APP_EVENTS_MAX_BATCH) flushAppEvents();
    else if (appEventTimer === undefined) appEventTimer = window.setTimeout(flushAppEvents, APP_EVENTS_FLUSH_MS);
  } catch {
    // never throw into the UI
  }
}

export function markPendingSignup(method: 'email' | 'google') {
  if (typeof window === 'undefined') return;
  writeStorage(PENDING_SIGNUP_KEY, method);
}

export function consumePendingSignup(): 'email' | 'google' | null {
  if (typeof window === 'undefined') return null;
  const method = readStorage(PENDING_SIGNUP_KEY);
  if (method === 'email' || method === 'google') {
    removeStorage(PENDING_SIGNUP_KEY);
    return method;
  }
  return null;
}

/**
 * True when the account was created within FRESH_ACCOUNT_WINDOW_MS of this
 * sign-in. Compares two server timestamps, so client clock skew can't affect
 * it. Guards account_created against firing on ordinary (Google) logins or a
 * stale pending-signup flag.
 */
export function isFreshAccount(createdAt?: string | null, lastSignInAt?: string | null): boolean {
  if (!createdAt || !lastSignInAt) return false;
  const created = Date.parse(createdAt);
  const signedIn = Date.parse(lastSignInAt);
  if (!Number.isFinite(created) || !Number.isFinite(signedIn)) return false;
  return Math.abs(signedIn - created) <= FRESH_ACCOUNT_WINDOW_MS;
}

const SAFE_ATTRIBUTION_VALUE = /[^\w.-]/g;

function cleanAttributionValue(value: string | null): string | undefined {
  if (!value) return undefined;
  const cleaned = value.replace(SAFE_ATTRIBUTION_VALUE, '').slice(0, 100);
  return cleaned || undefined;
}

type FirstTouch = {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  ref?: string;
  landing_path?: string;
  referrer_host?: string;
};

/**
 * Records where a visitor first came from, once per browser. Stores only
 * sanitized UTM/ref values, the landing pathname (never search or hash, which
 * can carry auth tokens) and the referrer's host when it is another site.
 */
export function captureFirstTouch() {
  if (typeof window === 'undefined' || readStorage(FIRST_TOUCH_KEY)) return;

  const params = new URLSearchParams(window.location.search);
  let referrerHost: string | undefined;
  try {
    const ref = document.referrer ? new URL(document.referrer) : null;
    if (ref && ref.host && ref.host !== window.location.host) referrerHost = ref.host.slice(0, 100);
  } catch {
    referrerHost = undefined;
  }

  const touch: FirstTouch = {
    utm_source: cleanAttributionValue(params.get('utm_source')),
    utm_medium: cleanAttributionValue(params.get('utm_medium')),
    utm_campaign: cleanAttributionValue(params.get('utm_campaign')),
    ref: cleanAttributionValue(params.get('ref')),
    landing_path: window.location.pathname.slice(0, 100),
    referrer_host: referrerHost,
  };
  writeStorage(FIRST_TOUCH_KEY, JSON.stringify(touch));
}

/** First-touch attribution as `first_*` event properties ({} when unknown). */
export function getAttribution(): AnalyticsProperties {
  if (typeof window === 'undefined') return {};
  const raw = readStorage(FIRST_TOUCH_KEY);
  if (!raw) return {};
  try {
    const touch = JSON.parse(raw) as FirstTouch;
    return Object.fromEntries(
      Object.entries(touch)
        .filter(([, value]) => typeof value === 'string' && value.length > 0)
        .map(([key, value]) => [`first_${key}`, value]),
    );
  } catch {
    return {};
  }
}

function localDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Fires day_returned when a signed-in user opens the app on a new local day.
 * Per device; SQL over created_at stays the source of truth for retention.
 */
export function trackDayReturned(userId: string, now: Date = new Date()) {
  if (typeof window === 'undefined' || !userId) return;
  const key = `${LAST_ACTIVE_DAY_PREFIX}${userId}`;
  const today = localDayKey(now);
  const previous = readStorage(key);
  if (previous && previous !== today) {
    const prevMs = Date.parse(`${previous}T00:00:00`);
    const todayMs = Date.parse(`${today}T00:00:00`);
    const daysSinceLast = Number.isFinite(prevMs) ? Math.round((todayMs - prevMs) / 86_400_000) : null;
    trackEvent('day_returned', { days_since_last: daysSinceLast });
  }
  if (previous !== today) writeStorage(key, today);
}

export function hasTrackedFirstAction(userId: string, actionName: string) {
  if (typeof window === 'undefined') return false;
  return readStorage(`analytics.first_action.${userId}.${actionName}`) === 'true';
}

export function markFirstActionTracked(userId: string, actionName: string) {
  if (typeof window === 'undefined') return;
  writeStorage(`analytics.first_action.${userId}.${actionName}`, 'true');
}

/** Send `eventName` at most once per user on this device (keyed by `onceKey`). */
export function trackOncePerUser(
  userId: string,
  onceKey: string,
  eventName: string,
  properties: AnalyticsProperties = {},
) {
  if (hasTrackedFirstAction(userId, onceKey)) return;
  markFirstActionTracked(userId, onceKey);
  trackEvent(eventName, properties);
}

// Belt and braces for anything a third-party SDK might still observe off the
// landing page: `amp-block` on <body> makes Session Replay record a blank
// placeholder (the class is built into the SDK, so remote config can't undo
// it), and `data-amp-mask` on <html> makes autocapture send "*****" instead of
// clicked element text (task titles, notes). Applied to <body>/<html> rather
// than the app root so portalled dialogs and sheets are covered too. On while
// a real account is signed in, and on every route that is not a marketing page.
export const REPLAY_BLOCK_CLASS = 'amp-block';
export const AUTOCAPTURE_MASK_ATTRIBUTE = 'data-amp-mask';

let userShield = false;
let routeShield = false;

function applyShield() {
  if (typeof document === 'undefined') return;
  const enabled = userShield || routeShield;
  document.body?.classList.toggle(REPLAY_BLOCK_CLASS, enabled);
  if (enabled) document.documentElement.setAttribute(AUTOCAPTURE_MASK_ATTRIBUTE, '');
  else document.documentElement.removeAttribute(AUTOCAPTURE_MASK_ATTRIBUTE);
}

function setRouteShield(enabled: boolean) {
  routeShield = enabled;
  applyShield();
}

export function setAnalyticsPrivacyShield(enabled: boolean) {
  userShield = enabled;
  applyShield();
}
